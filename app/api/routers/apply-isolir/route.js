import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getMikrotikClient } from '@/lib/mikrotik';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { getConfig, getUserConnectionId } from '@/lib/config';

// --- Helper IPv4 untuk memastikan pool, gateway, dan CIDR firewall saling cocok ---
function ipToInt(ip) {
    const parts = String(ip).trim().split('.');
    if (parts.length !== 4) return null;
    let n = 0;
    for (const p of parts) {
        const v = Number(p);
        if (!/^\d{1,3}$/.test(p) || v > 255) return null;
        n = n * 256 + v;
    }
    return n;
}
function parseCidr(cidr) {
    const [ip, bitsStr] = String(cidr).split('/');
    const bits = Number(bitsStr);
    const base = ipToInt(ip);
    if (base === null || !Number.isInteger(bits) || bits < 8 || bits > 30) return null;
    const size = 2 ** (32 - bits);
    const start = Math.floor(base / size) * size;
    return { start, end: start + size - 1 };
}
function inCidr(ip, net) {
    const n = ipToInt(ip);
    return n !== null && n >= net.start && n <= net.end;
}

// Tambah rule lalu taruh di urutan paling atas chain (sebelum rule lain yang sudah ada),
// supaya tidak kalah oleh rule accept/dst-nat lama di router.
async function addOnTop(client, menu, chain, anchorId, params) {
    const args = [`=chain=${chain}`, ...params];
    if (anchorId) args.push(`=place-before=${anchorId}`);
    await client.write(`/ip/firewall/${menu}/add`, args);
}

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
            poolRange = '10.100.0.2-10.100.1.254',
            gatewayIp = '10.100.0.1',
            networkCidr = '10.100.0.0/23',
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

        // Pool & gateway harus berada di dalam Network CIDR, kalau tidak firewall tidak akan mengenali pelanggan isolir
        const net = parseCidr(networkCidr);
        if (!net) {
            return NextResponse.json({ error: 'Network CIDR tidak valid (contoh: 10.100.0.0/23)' }, { status: 400 });
        }
        const poolIps = String(poolRange).split(/[,-]/).map(x => x.trim()).filter(Boolean);
        const outside = [gatewayIp, ...poolIps].filter(ip => !inCidr(ip, net));
        if (outside.length > 0) {
            return NextResponse.json({
                error: `IP berikut berada di luar Network CIDR ${networkCidr}: ${outside.join(', ')}. Perbesar CIDR (misal /23) atau sesuaikan pool/gateway.`
            }, { status: 400 });
        }

        const [poolStart, poolEnd] = String(poolRange).split('-').map(x => ipToInt(x));
        const gw = ipToInt(gatewayIp);
        if (poolStart !== null && poolEnd !== null && gw >= poolStart && gw <= poolEnd) {
            return NextResponse.json({ error: `Gateway ${gatewayIp} tidak boleh berada di dalam rentang pool ${poolRange}.` }, { status: 400 });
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

                // 4. NAT: redirect HTTP pelanggan isolir ke halaman isolir, DITARUH PALING ATAS chain dstnat
                const natsNow = await client.write('/ip/firewall/nat/print');
                const firstDstnat = natsNow.find(n => n.chain === 'dstnat');
                await addOnTop(client, 'nat', 'dstnat', firstDstnat?.['.id'], [
                    '=protocol=tcp',
                    '=dst-port=80',
                    `=src-address=${networkCidr}`,
                    `=dst-address=!${billingIp}`,
                    '=action=dst-nat',
                    `=to-addresses=${billingIp}`,
                    `=to-ports=${isolirPort}`,
                    `=comment=Buroq Autoisolir - Redirect HTTP to Isolir (Port ${isolirPort})`
                ]);

                // 5. Filter forward, semua DITARUH PALING ATAS dengan urutan A..E
                //    (sebelumnya ditambahkan di bawah sehingga kalah oleh rule "accept established/semua" yang sudah ada)
                const filtersNow = await client.write('/ip/firewall/filter/print');
                const anchor = filtersNow.find(f => f.chain === 'forward' && !f.dynamic)?.['.id'];
                const rules = [
                    ['=protocol=udp', '=dst-port=53', '=action=accept', `=comment=Buroq Autoisolir - Allow DNS ID-${poolName}`],
                    ['=protocol=tcp', '=dst-port=53', '=action=accept', `=comment=Buroq Autoisolir - Allow DNS TCP ID-${poolName}`],
                    [`=dst-address=${billingIp}`, '=action=accept', '=comment=Buroq Autoisolir - Allow to Billing'],
                    ['=protocol=tcp', '=dst-port=443', '=action=reject', '=reject-with=icmp-network-unreachable', '=comment=Buroq Autoisolir - Reject HTTPS Isolir'],
                    ['=action=drop', '=comment=Buroq Autoisolir - Drop All Other Traffic Isolir'],
                ];
                for (const r of rules) {
                    await addOnTop(client, 'filter', 'forward', anchor, [`=src-address=${networkCidr}`, ...r]);
                }

                // 6. Putus sesi pelanggan yang sedang memakai profil isolir agar login ulang
                //    dan mendapat IP baru dari pool isolir
                let kicked = 0;
                try {
                    const secrets = await client.write('/ppp/secret/print', ['=.proplist=name,profile']);
                    const isolated = new Set(secrets.filter(x => /^(drop|isolir)$/i.test(x.profile || '')).map(x => x.name));
                    const active = await client.write('/ppp/active/print', ['=.proplist=.id,name,address']);
                    for (const a of active) {
                        if (isolated.has(a.name) && !inCidr(a.address, net)) {
                            await client.write('/ppp/active/remove', [`=.id=${a['.id']}`]);
                            kicked++;
                        }
                    }
                } catch (e) {
                    console.warn(`apply-isolir: gagal memutus sesi isolir di ${conn.name}:`, e.message);
                }

                results.push({ router: conn.name, status: 'success', kicked });
            } catch (err) {
                console.error(`Failed to apply isolir script on ${conn.name}:`, err.message);
                results.push({ router: conn.name, status: 'error', error: err.message });
            }
        }

        const successCount = results.filter(r => r.status === 'success').length;
        return NextResponse.json({
            success: successCount > 0,
            message: `Konfigurasi Auto-Isolir berhasil diterapkan ke ${successCount} dari ${targetConnections.length} router.` +
                (results.some(r => r.kicked) ? ` ${results.reduce((a, r) => a + (r.kicked || 0), 0)} sesi pelanggan isolir diputus agar login ulang.` : '') +
                (results.some(r => r.status === 'error') ? ` Gagal: ${results.filter(r => r.status === 'error').map(r => `${r.router} (${r.error})`).join(', ')}` : ''),
            results
        });

    } catch (error) {
        console.error('Apply Isolir API Error:', error);
        return serverError(error);
    }
}
