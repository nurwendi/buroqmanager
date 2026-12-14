import { getUserFromRequest } from '@/lib/api-auth';
import { getUnreadCount } from '@/lib/notifications-db';
import { getSharedRouterCache } from '@/lib/mikrotik';
import { getConfig } from '@/lib/config';
import { ownerScopeId } from '@/lib/permissions';
import db from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const TICK_MS = 3000;
const MAX_LIFETIME_MS = 10 * 60 * 1000; // browser otomatis menyambung ulang

/**
 * Saluran pembaruan langsung (Server-Sent Events) untuk web.
 * Mengirim event kecil saat ada perubahan, lalu halaman memuat ulang bagian yang berubah saja:
 *   notifications {count}  -> jumlah notifikasi belum dibaca berubah
 *   chat {at}              -> ada pesan chat baru di ruang yang diikuti
 *   status {at}            -> data router (online/offline) diperbarui penjadwal
 */
export async function GET(request) {
    const user = await getUserFromRequest(request);
    if (!user) return new Response('Unauthorized', { status: 401 });

    const encoder = new TextEncoder();
    let timer = null;
    let closed = false;

    const stream = new ReadableStream({
        async start(controller) {
            const send = (event, data) => {
                if (closed) return;
                try {
                    controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
                } catch {
                    closed = true;
                }
            };
            const last = {};
            const started = Date.now();
            const config = await getConfig().catch(() => ({ connections: [] }));
            const scope = ownerScopeId(user);
            const connIds = (config.connections || []).filter((c) => user.role === 'superadmin' || c.ownerId === scope).map((c) => c.id);

            const tick = async () => {
                if (closed) return;
                if (Date.now() - started > MAX_LIFETIME_MS) {
                    closed = true;
                    try { controller.close(); } catch { /* sudah tertutup */ }
                    return;
                }
                try {
                    const count = user.role === 'customer' ? await getUnreadCount(null, user.id) : await getUnreadCount(user.id, null);
                    if (count !== last.notifications) { last.notifications = count; send('notifications', { count }); }

                    if (user.role !== 'customer') {
                        const latest = await db.chatMessage.findFirst({
                            where: { room: { members: { some: { userId: user.id } } } },
                            orderBy: { createdAt: 'desc' },
                            select: { createdAt: true },
                        });
                        const at = latest?.createdAt ? new Date(latest.createdAt).getTime() : 0;
                        if (last.chat !== undefined && at !== last.chat) send('chat', { at });
                        last.chat = at;

                        const statusAt = connIds.reduce((m, id) => Math.max(m, getSharedRouterCache(id)?.activeTimestamp || 0), 0);
                        if (last.status !== undefined && statusAt !== last.status) send('status', { at: statusAt });
                        last.status = statusAt;
                    }
                } catch {
                    // abaikan satu putaran yang gagal
                }
                send('ping', { t: Date.now() });
                timer = setTimeout(tick, TICK_MS);
            };
            send('ready', { ok: true });
            tick();
        },
        cancel() {
            closed = true;
            if (timer) clearTimeout(timer);
        },
    });

    request.signal?.addEventListener?.('abort', () => {
        closed = true;
        if (timer) clearTimeout(timer);
    });

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no', // nginx: jangan tahan stream
        },
    });
}
