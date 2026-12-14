import { NextResponse } from 'next/server';
import { getMikrotikClient, clearSharedRouterCache } from '@/lib/mikrotik';
import { getUserFromRequest } from '@/lib/api-auth';
import { getConfig } from '@/lib/config';
import { createWebhookSignature } from '@/lib/security';
import db from '@/lib/db';
import { tenantOwnerId } from '@/lib/permissions';

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (!['superadmin', 'admin', 'manager'].includes(user.role)) {
            return NextResponse.json({ error: 'Forbidden: Hanya Admin/Manager yang dapat memasang script notifikasi router' }, { status: 403 });
        }

        let ownerUsername = user.username;
        if (user.role !== 'admin' && user.role !== 'superadmin' && user.ownerId) {
            const owner = await db.user.findUnique({ where: { id: user.ownerId }, select: { username: true } });
            if (owner?.username) ownerUsername = owner.username;
        }

        const config = await getConfig();
        const tenantId = tenantOwnerId(user);
        const targetConns = (config.connections || []).filter(c =>
            user.role === 'superadmin' ? true : (c.ownerId === tenantId)
        );
        if (targetConns.length === 0) {
            return NextResponse.json({ error: 'Router tidak ditemukan untuk akun Anda' }, { status: 404 });
        }

        const sig = createWebhookSignature(ownerUsername);
        const notifyUrl = `https://bbs.buroqnet.id/api/webhooks/ppp-notify?owner=${encodeURIComponent(ownerUsername)}&sig=${encodeURIComponent(sig)}`;

        const onUpScript = `:local nama "$user";
:local ips [/ppp active get [find where name=$nama] address];
:local up [/ppp active get [find where name=$nama] uptime];
:local caller [/ppp active get [find where name=$nama] caller-id];
:local service [/ppp active get [find where name=$nama] service];
:local fup [/ppp secret get [find where name=$nama] profile];
:local last [/ppp secret get [find where name=$nama] last-logged-out];
:local active [/ppp active print count];
:local secret [/ppp secret print count];
:local off ($secret - $active);
:local msg "ROUTER TERHUBUNG\\nUser: $nama\\nIP Client: $ips\\nCaller ID: $caller\\nService: $service\\nUptime: $up\\nPaket: $fup\\nLast Logout: $last\\nTotal PPPoE Active: $active Client\\nTotal PPPoE Off: $off Client";
/tool fetch url="${notifyUrl}" http-method=post http-data=$msg keep-result=no;`;

        const onDownScript = `:local nama "$user";
:local ips "$remote-address";
:local caller "$caller-id";
:if ($caller = "") do={ :do { :set caller [/ppp secret get [find where name=$nama] last-caller-id] } on-error={ :set caller "N/A" } };
:local fup "";
:do { :set fup [/ppp secret get [find where name=$nama] profile] } on-error={ :set fup "N/A" };
:local last "";
:do { :set last [/ppp secret get [find where name=$nama] last-logged-out] } on-error={ :set last "N/A" };
:local active [/ppp active print count];
:local secret [/ppp secret print count];
:local off ($secret - $active);
:local msg "ROUTER TERPUTUS\\nUser: $nama\\nIP Client: $ips\\nCaller ID: $caller\\nService: pppoe\\nPaket: $fup\\nLast Logout: $last\\nTotal PPPoE Active: $active Client\\nTotal PPPoE Off: $off Client";
/tool fetch url="${notifyUrl}" http-method=post http-data=$msg keep-result=no;`;

        let updated = 0;
        let routersUpdated = 0;
        for (const conn of targetConns) {
            try {
                const client = await getMikrotikClient(conn.id);
                const profiles = await client.write('/ppp/profile/print');
                for (const p of profiles) {
                    if (!p['.id'] || ['default', 'default-encryption', 'billing.default'].includes(p.name)) {
                        continue;
                    }
                    await client.write('/ppp/profile/set', [
                        `=.id=${p['.id']}`,
                        `=on-up=${onUpScript}`,
                        `=on-down=${onDownScript}`,
                    ]);
                    updated++;
                }
                clearSharedRouterCache();
                routersUpdated++;
            } catch (e) {
                console.error(`[apply-notify] Failed on router ${conn.name || conn.id}:`, e.message);
            }
        }

        return NextResponse.json({ ok: true, updated, routersUpdated, owner: ownerUsername });
    } catch (error) {
        console.error('[apply-notify] Error:', error);
        return NextResponse.json({ error: 'Gagal menerapkan script' }, { status: 500 });
    }
}
