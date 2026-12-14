import { NextResponse } from 'next/server';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { getSharedRouterCache } from '@/lib/mikrotik';
import { getConfig } from '@/lib/config';
import { serverError } from '@/lib/http-errors';
import { isManagement, ownerScopeId } from '@/lib/permissions';
import db from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Cek selisih: akun PPPoE yang ada di router tetapi tidak terdaftar di billing, dan sebaliknya.
 * Hanya membaca cache router (diisi penjadwal), jadi tidak membebani router.
 */
export async function GET(request) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();
    if (!isManagement(user)) {
        return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
    }

    try {
        const ownerId = ownerScopeId(user);
        const config = await getConfig();
        const conns = (config.connections || []).filter((c) => user.role === 'superadmin' || c.ownerId === ownerId);

        const routerAccounts = new Map(); // nama kecil -> { name, profile, router, disabled }
        const routersWithoutData = [];
        for (const conn of conns) {
            const cache = getSharedRouterCache(conn.id);
            if (!Array.isArray(cache?.secrets)) { routersWithoutData.push(conn.name || conn.host); continue; }
            for (const s of cache.secrets) {
                const key = String(s?.name || '').toLowerCase();
                if (!key || routerAccounts.has(key)) continue;
                routerAccounts.set(key, { name: s.name, profile: s.profile || '-', router: conn.name || conn.host, disabled: s.disabled === 'true' || s.disabled === true });
            }
        }

        const customers = await db.customer.findMany({
            where: user.role === 'superadmin' ? {} : { ownerId },
            select: { id: true, username: true, name: true, customerId: true },
        });
        const billingNames = new Set(customers.map((c) => String(c.username || '').toLowerCase()));

        const routerOnly = [...routerAccounts.entries()].filter(([k]) => !billingNames.has(k)).map(([, v]) => v);
        const billingOnly = routersWithoutData.length === conns.length && conns.length > 0
            ? [] // tidak ada data router sama sekali: jangan laporkan semua pelanggan sebagai "hilang"
            : customers.filter((c) => !routerAccounts.has(String(c.username || '').toLowerCase()));

        return NextResponse.json({
            routerTotal: routerAccounts.size,
            billingTotal: customers.length,
            matched: customers.length - billingOnly.length,
            routerOnly: routerOnly.sort((a, b) => a.name.localeCompare(b.name)),
            billingOnly: billingOnly.map((c) => ({ username: c.username, name: c.name, customerId: c.customerId })),
            routersWithoutData,
        });
    } catch (error) {
        return serverError(error);
    }
}
