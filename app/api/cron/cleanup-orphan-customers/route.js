import { NextResponse } from 'next/server';
import { hasValidCronSecret } from '@/lib/cron-auth';
import { getUserFromRequest } from '@/lib/api-auth';
import { getConfig } from '@/lib/config';
import { getMikrotikClient } from '@/lib/mikrotik';
import db from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(request) {
    try {
        const hasValidSecret = hasValidCronSecret(request);
        const user = hasValidSecret ? null : await getUserFromRequest(request);

        if (!hasValidSecret && (!user || (user.role !== 'superadmin' && user.role !== 'admin'))) {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const dryRun = searchParams.get('dryRun') === 'true';

        const config = await getConfig();
        const allConnections = config.connections || [];

        // Group connections by ownerId
        const connectionsByOwner = new Map();
        for (const conn of allConnections) {
            if (!conn.ownerId) continue;
            if (user && user.role === 'admin' && conn.ownerId !== user.id) continue;
            if (!connectionsByOwner.has(conn.ownerId)) {
                connectionsByOwner.set(conn.ownerId, []);
            }
            connectionsByOwner.get(conn.ownerId).push(conn);
        }

        let totalDeleted = 0;
        const deletedUsers = [];
        const skippedOwners = [];
        const checkedOwners = [];

        for (const [ownerId, conns] of connectionsByOwner.entries()) {
            const mikrotikUsernames = new Set();
            let allRoutersOnline = true;
            let failReason = '';

            for (const conn of conns) {
                try {
                    const client = await getMikrotikClient(conn.id);
                    const secrets = await Promise.race([
                        client.write('/ppp/secret/print', ['.proplist=name']),
                        new Promise((_, rej) => setTimeout(() => rej(new Error('Router query timeout')), 6000)),
                    ]);

                    if (!Array.isArray(secrets)) {
                        allRoutersOnline = false;
                        failReason = `Invalid response from router ${conn.name || conn.host}`;
                        break;
                    }

                    for (const s of secrets) {
                        if (s?.name) {
                            mikrotikUsernames.add(String(s.name).trim().toLowerCase());
                        }
                    }
                } catch (err) {
                    allRoutersOnline = false;
                    failReason = `Router ${conn.name || conn.host} offline: ${err.message}`;
                    break;
                }
            }

            // Safety guard: never delete if any router of this owner is offline or returned 0 secrets
            if (!allRoutersOnline || mikrotikUsernames.size === 0) {
                skippedOwners.push({
                    ownerId,
                    reason: failReason || 'No PPPoE secrets returned from MikroTik',
                });
                continue;
            }

            const dbCustomers = await db.customer.findMany({
                where: { ownerId },
                select: { id: true, username: true, name: true },
            });

            const orphans = dbCustomers.filter(
                (c) => !mikrotikUsernames.has(String(c.username || '').trim().toLowerCase())
            );

            checkedOwners.push({
                ownerId,
                mikrotikCount: mikrotikUsernames.size,
                dbCount: dbCustomers.length,
                orphanCount: orphans.length,
            });

            if (orphans.length > 0) {
                if (!dryRun) {
                    const orphanIds = orphans.map((o) => o.id);
                    await db.customer.deleteMany({
                        where: { id: { in: orphanIds } },
                    });
                }
                totalDeleted += orphans.length;
                for (const o of orphans) {
                    deletedUsers.push({
                        id: o.id,
                        username: o.username,
                        name: o.name,
                        ownerId,
                    });
                }
            }
        }

        return NextResponse.json({
            success: true,
            dryRun,
            checkedOwners,
            skippedOwners,
            deletedCount: totalDeleted,
            deletedUsers,
        });
    } catch (error) {
        console.error('[CRON cleanup-orphan-customers] Error:', error);
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
}
