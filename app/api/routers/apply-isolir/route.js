import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getMikrotikClient } from '@/lib/mikrotik';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { getConfig, getUserConnectionId } from '@/lib/config';

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
            return unauthorizedResponse();
        }

        const body = await request.json();
        const {
            routerId = null,
            applyAll = false,
            poolName = 'DROPPOOL',
            poolRange = '10.100.1.2-10.100.1.254',
            gatewayIp = '10.100.1.1',
            networkCidr = '10.100.1.0/24',
            billingIp = '103.150.33.243',
            isolirPort = '1500'
        } = body;

        // Validate parameters before sending to RouterOS
        if (!/^[a-zA-Z0-9_-]{1,64}$/.test(String(poolName))) {
            return NextResponse.json({ error: 'Nama pool tidak valid' }, { status: 400 });
        }
        if (!/^[0-9./,-]{7,64}$/.test(String(poolRange))) {
            return NextResponse.json({ error: 'Rentang IP pool tidak valid' }, { status: 400 });
        }
        if (!/^[0-9.]{7,15}$/.test(String(gatewayIp)) || !/^[0-9.]{7,15}$/.test(String(billingIp))) {
            return NextResponse.json({ error: 'Alamat IP Gateway / Billing tidak valid' }, { status: 400 });
        }
        if (!/^[0-9./]{9,18}$/.test(String(networkCidr))) {
            return NextResponse.json({ error: 'Format Network CIDR tidak valid' }, { status: 400 });
        }
        const portNum = parseInt(isolirPort, 10);
        if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
            return NextResponse.json({ error: 'Port Isolir tidak valid' }, { status: 400 });
        }

        const config = await getConfig();
        let targetConnections = [];

        if (applyAll) {
            if (user.role === 'admin') {
                targetConnections = (config.connections || []).filter(c => c.ownerId === user.id);
            } else {
                targetConnections = config.connections || [];
            }
        } else if (routerId) {
            const found = (config.connections || []).find(
                c => c.id === routerId && (user.role === 'superadmin' || c.ownerId === user.id)
            );
            if (found) targetConnections = [found];
        } else {
            const defaultConnId = getUserConnectionId(user, config);
            const found = (config.connections || []).find(c => c.id === defaultConnId);
            if (found) targetConnections = [found];
        }

        if (targetConnections.length === 0) {
            return NextResponse.json({ error: 'Tidak ada router target yang ditemukan.' }, { status: 400 });
        }

        const results = [];

        for (const conn of targetConnections) {
            try {
                const client = await getMikrotikClient(conn.id);

                // 1. Check / Add IP Pool
                const pools = await client.write('/ip/pool/print');
                const existingPool = pools.find(p => p.name === poolName);
                if (existingPool) {
                    await client.write('/ip/pool/set', [
                        `=.id=${existingPool['.id']}`,
                        `=ranges=${poolRange}`
                    ]);
                } else {
                    await client.write('/ip/pool/add', [
                        `=name=${poolName}`,
                        `=ranges=${poolRange}`,
                        '=comment=Buroq Autoisolir Pool'
                    ]);
                }

                // 2. Check / Add PPP Profile DROP
                const profiles = await client.write('/ppp/profile/print');
                const existingProfile = profiles.find(p => p.name === 'DROP');
                if (existingProfile) {
                    await client.write('/ppp/profile/set', [
                        `=.id=${existingProfile['.id']}`,
                        `=local-address=${gatewayIp}`,
                        `=remote-address=${poolName}`,
                        '=dns-server=8.8.8.8,8.8.4.4'
                    ]);
                } else {
                    await client.write('/ppp/profile/add', [
                        '=name=DROP',
                        `=local-address=${gatewayIp}`,
                        `=remote-address=${poolName}`,
                        '=dns-server=8.8.8.8,8.8.4.4',
                        '=comment=Buroq Autoisolir Profile'
                    ]);
                }

                // 3. Remove old "Buroq Autoisolir" Firewall Filter & NAT rules to avoid duplicates
                const oldFilters = await client.write('/ip/firewall/filter/print');
                for (const f of oldFilters) {
                    if (f.comment && f.comment.includes('Buroq Autoisolir')) {
                        await client.write('/ip/firewall/filter/remove', [`=.id=${f['.id']}`]);
                    }
                }

                const oldNats = await client.write('/ip/firewall/nat/print');
                for (const n of oldNats) {
                    if (n.comment && n.comment.includes('Buroq Autoisolir')) {
                        await client.write('/ip/firewall/nat/remove', [`=.id=${n['.id']}`]);
                    }
                }

                // 4. Add fresh Firewall NAT rule (Redirect HTTP port 80 from isolated network to billingIp:1500)
                await client.write('/ip/firewall/nat/add', [
                    '=chain=dstnat',
                    '=protocol=tcp',
                    '=dst-port=80',
                    `=src-address=${networkCidr}`,
                    '=action=dst-nat',
                    `=to-addresses=${billingIp}`,
                    `=to-ports=${isolirPort}`,
                    `=comment=Buroq Autoisolir - Redirect HTTP to Isolir (Port ${isolirPort})`
                ]);

                // 5. Add fresh Firewall Filter rules
                // Rule A: Allow DNS UDP 53
                await client.write('/ip/firewall/filter/add', [
                    '=chain=forward',
                    '=protocol=udp',
                    '=dst-port=53',
                    `=src-address=${networkCidr}`,
                    '=action=accept',
                    `=comment=Buroq Autoisolir - Allow DNS ID-${poolName}`
                ]);

                // Rule B: Allow DNS TCP 53
                await client.write('/ip/firewall/filter/add', [
                    '=chain=forward',
                    '=protocol=tcp',
                    '=dst-port=53',
                    `=src-address=${networkCidr}`,
                    '=action=accept',
                    `=comment=Buroq Autoisolir - Allow DNS TCP ID-${poolName}`
                ]);

                // Rule C: Allow traffic to Billing Server IP
                await client.write('/ip/firewall/filter/add', [
                    '=chain=forward',
                    `=src-address=${networkCidr}`,
                    `=dst-address=${billingIp}`,
                    '=action=accept',
                    '=comment=Buroq Autoisolir - Allow to Billing'
                ]);

                // Rule D: Reject HTTPS 443 so captive portal / browser triggers HTTP fallback faster
                await client.write('/ip/firewall/filter/add', [
                    '=chain=forward',
                    '=protocol=tcp',
                    '=dst-port=443',
                    `=src-address=${networkCidr}`,
                    '=action=reject',
                    '=reject-with=icmp-network-unreachable',
                    '=comment=Buroq Autoisolir - Reject HTTPS Isolir'
                ]);

                // Rule E: Drop all other traffic from isolated subnet
                await client.write('/ip/firewall/filter/add', [
                    '=chain=forward',
                    `=src-address=${networkCidr}`,
                    '=action=drop',
                    '=comment=Buroq Autoisolir - Drop All Other Traffic Isolir'
                ]);

                results.push({ router: conn.name, status: 'success' });
            } catch (err) {
                console.error(`Failed to apply isolir script on ${conn.name}:`, err.message);
                results.push({ router: conn.name, status: 'error', error: err.message });
            }
        }

        const successCount = results.filter(r => r.status === 'success').length;
        return NextResponse.json({
            success: successCount > 0,
            message: `Konfigurasi Auto-Isolir berhasil diterapkan ke ${successCount} dari ${targetConnections.length} router.`,
            results
        });

    } catch (error) {
        console.error('Apply Isolir API Error:', error);
        return serverError(error);
    }
}
