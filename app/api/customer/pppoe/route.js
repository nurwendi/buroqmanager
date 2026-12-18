import { NextResponse } from 'next/server';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { getMikrotikClient } from '@/lib/mikrotik';
import db from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * GET /api/customer/pppoe — username & password PPPoE milik pelanggan yang sedang login
 * (untuk dipasang di modem). Hanya untuk akun pelanggan, hanya datanya sendiri.
 * Password diambil langsung dari router (secret PPPoE), tidak disimpan di database.
 */
export async function GET(request) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();
    if (user.role !== 'customer') {
        return NextResponse.json({ error: 'Hanya untuk akun pelanggan.' }, { status: 403 });
    }
    try {
        const customer = await db.customer.findUnique({
            where: { id: user.id },
            select: { username: true, ownerId: true, profile: { select: { name: true } } },
        });
        if (!customer) return NextResponse.json({ error: 'Data pelanggan tidak ditemukan.' }, { status: 404 });

        const { getConfig } = await import('@/lib/config');
        const config = await getConfig();
        const conns = (config.connections || []).filter((c) => c.ownerId === customer.ownerId);
        const candidates = conns.length ? conns : (config.connections || []).filter((c) => c.id === config.activeConnectionId);

        let password = null;
        for (const conn of candidates) {
            try {
                const client = await getMikrotikClient(conn.id);
                const rows = await client.write('/ppp/secret/print', [`?name=${customer.username}`]);
                const row = Array.isArray(rows) ? rows[0] : null;
                if (row && row.password !== undefined) { password = row.password; break; }
            } catch {
                // router lain mungkin bisa dihubungi
            }
        }

        return NextResponse.json({
            username: customer.username,
            password,
            profile: customer.profile?.name || null,
            available: password !== null,
        });
    } catch (error) {
        console.error('[customer/pppoe] error:', error);
        return NextResponse.json({ error: 'Gagal mengambil data PPPoE.' }, { status: 500 });
    }
}
