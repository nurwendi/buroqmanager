import { NextResponse } from 'next/server';
import { getLogs } from '@/lib/logs-db';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import db from '@/lib/db';
import { tenantOwnerId } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) {
            return unauthorizedResponse();
        }

        let ownerId = null;
        if (user.role === 'admin') ownerId = user.id;
        else if (user.role !== 'superadmin') ownerId = user.ownerId;

        // Customer hanya boleh membaca log milik username PPPoE-nya sendiri (bukan log sistem username: null)
        if (user.role === 'customer') {
            const customer = await db.customer.findFirst({
                where: {
                    OR: [
                        ...(user.id ? [{ id: user.id }] : []),
                        { customerId: user.username },
                        { username: user.username }
                    ]
                },
                select: { username: true, ownerId: true }
            });
            if (!customer) return NextResponse.json([]);

            const pppoeUser = customer.username;
            const custOwnerId = customer.ownerId || ownerId;

            const userLogs = await db.log.findMany({
                where: {
                    ...(custOwnerId ? { ownerId: custOwnerId } : {}),
                    OR: [
                        { username: pppoeUser },
                        { message: { startsWith: `${pppoeUser} :` } }
                    ]
                },
                orderBy: { createdAt: 'desc' },
                take: 50
            });

            return NextResponse.json(userLogs.map(log => ({
                id: log.id,
                timestamp: log.createdAt.toISOString(),
                message: log.message,
                username: log.username,
                status: log.status
            })));
        }

        const { getConfig, getUserConnectionId } = await import('@/lib/config');
        const config = await getConfig();
        const connectionId = getUserConnectionId(user, config);

        let logs = await getLogs(ownerId);

        if (logs.length === 0 && connectionId) {
            const { syncLogs } = await import('@/lib/logs-db');
            await syncLogs(ownerId, connectionId);
            logs = await getLogs(ownerId);
        }

        return NextResponse.json(logs);
    } catch (error) {
        console.error('Error fetching logs:', error);
        return NextResponse.json({ error: 'Terjadi kesalahan di server. Coba lagi beberapa saat.' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || user.role === 'customer') {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }

        const body = await request.json();
        const { message, username, status } = body;

        if (!message) {
            return NextResponse.json({ error: 'Pesan wajib diisi.' }, { status: 400 });
        }

        const ownerId = tenantOwnerId(user);

        const { addLog } = await import('@/lib/logs-db');
        await addLog(String(message).slice(0, 1000), {
            username: username ? String(username).slice(0, 120) : null,
            ownerId: ownerId,
            status: status || 'info'
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Log Entry Error:', error);
        return NextResponse.json({ error: 'Terjadi kesalahan di server. Coba lagi beberapa saat.' }, { status: 500 });
    }
}
