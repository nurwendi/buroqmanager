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

        const connectionsByOwner = new Map();
        for (const conn of allConnections) {
            if (!conn.ownerId) continue;
            if (user && user.role === 'admin' && conn.ownerId !== user.id) continue;
            if (!connectionsByOwner.has(conn.ownerId)) {
                connectionsByOwner.set(conn.ownerId, []);
            }
            connectionsByOwner.get(conn.ownerId).push(conn);
        }

        const bcrypt = (await import('bcryptjs')).default;
        const defaultPasswordHash = await bcrypt.hash('buroq', 10);

        let totalCreated = 0;
        let totalUpdated = 0;
        const syncedOwners = [];
        const skippedOwners = [];

        for (const [ownerId, conns] of connectionsByOwner.entries()) {
            const mikrotikSecrets = new Map(); // lowerUsername -> originalName

            for (const conn of conns) {
                try {
                    const client = await getMikrotikClient(conn.id);
                    const secrets = await Promise.race([
                        client.write('/ppp/secret/print', ['.proplist=name']),
                        new Promise((_, rej) => setTimeout(() => rej(new Error('Router query timeout')), 6000)),
                    ]);

                    if (Array.isArray(secrets)) {
                        for (const s of secrets) {
                            const rawName = String(s?.name || '').trim();
                            if (rawName && !mikrotikSecrets.has(rawName.toLowerCase())) {
                                mikrotikSecrets.set(rawName.toLowerCase(), rawName);
                            }
                        }
                    }
                } catch (err) {
                    skippedOwners.push({
                        ownerId,
                        router: conn.name || conn.host,
                        reason: err.message,
                    });
                }
            }

            if (mikrotikSecrets.size === 0) continue;

            const customers = await db.customer.findMany({
                where: { ownerId },
                select: { id: true, username: true, customerId: true },
            });

            const customerMap = new Map();
            let maxId = 10000;
            for (const c of customers) {
                customerMap.set(String(c.username || '').trim().toLowerCase(), c);
                if (/^\d+$/.test(String(c.customerId || ''))) {
                    const numPart = parseInt(c.customerId, 10);
                    if (!isNaN(numPart) && numPart > maxId) {
                        maxId = numPart;
                    }
                }
            }

            const toCreate = [];
            const toUpdate = [];

            for (const [lowerName, originalName] of mikrotikSecrets.entries()) {
                const existing = customerMap.get(lowerName);
                if (!existing) {
                    maxId++;
                    toCreate.push({
                        username: originalName,
                        name: originalName,
                        customerId: String(maxId),
                        password: defaultPasswordHash,
                        technicianId: null,
                        ownerId,
                    });
                } else if (!/^\d+$/.test(String(existing.customerId || ''))) {
                    // ID pelanggan wajib angka: kosong atau bukan angka (mis. terisi username) dibuatkan ulang
                    maxId++;
                    toUpdate.push({ id: existing.id, customerId: String(maxId) });
                }
            }

            if (!dryRun) {
                const CHUNK_SIZE = 1000;
                for (let i = 0; i < toCreate.length; i += CHUNK_SIZE) {
                    await db.customer.createMany({
                        data: toCreate.slice(i, i + CHUNK_SIZE),
                        skipDuplicates: true,
                    });
                }

                for (let i = 0; i < toUpdate.length; i += 50) {
                    const chunk = toUpdate.slice(i, i + 50);
                    await Promise.all(
                        chunk.map((item) =>
                            db.customer.update({
                                where: { id: item.id },
                                data: { customerId: item.customerId },
                            })
                        )
                    );
                }
            }

            totalCreated += toCreate.length;
            totalUpdated += toUpdate.length;
            syncedOwners.push({
                ownerId,
                created: toCreate.length,
                updated: toUpdate.length,
            });
        }

        return NextResponse.json({
            success: true,
            dryRun,
            totalCreated,
            totalUpdated,
            syncedOwners,
            skippedOwners,
        });
    } catch (error) {
        console.error('[CRON sync-mikrotik-customers] Error:', error);
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
}
