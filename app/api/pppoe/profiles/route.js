import { NextResponse } from 'next/server';
import { getMikrotikClient, getSharedRouterCache, setSharedRouterCache, clearSharedRouterCache } from '@/lib/mikrotik';
import { getUserFromRequest } from '@/lib/api-auth';
import { getConfig, resolveAuthorizedRouterId } from '@/lib/config';
import { profilePriceFromComment } from '@/lib/price';

const PROFILE_CACHE_TTL_MS = 120000;
const PROFILE_WRITE_ROLES = ['superadmin', 'admin', 'manager'];

async function getClientAndConnForUser(request, requireWrite = false) {
    const user = await getUserFromRequest(request);
    if (!user) {
        throw new Error('Unauthorized');
    }
    if (user.role === 'customer') {
        throw new Error('Forbidden');
    }
    if (requireWrite && !PROFILE_WRITE_ROLES.includes(user.role)) {
        throw new Error('Forbidden');
    }

    const { searchParams } = new URL(request.url);
    const routerIdQuery = searchParams.get('routerId');

    const config = await getConfig();
    try {
        const connectionId = resolveAuthorizedRouterId(user, routerIdQuery, config);
        return { connectionId, user };
    } catch (err) {
        if (err.message === 'FORBIDDEN_ROUTER') {
            throw new Error('Forbidden');
        }
        throw err;
    }
}

export async function GET(request) {
    try {
        const { connectionId } = await getClientAndConnForUser(request, false);
        if (!connectionId) return NextResponse.json([]);

        const nowMs = Date.now();
        const cacheKey = `profiles_${connectionId}`;
        const cached = getSharedRouterCache(cacheKey);
        if (cached?.profiles && (nowMs - (cached.timestamp || 0) < PROFILE_CACHE_TTL_MS)) {
            return NextResponse.json(cached.profiles);
        }

        const client = await getMikrotikClient(connectionId);
        const profiles = await client.write('/ppp/profile/print');

        const profilesWithPrice = profiles
            .filter(p => !['default', 'default-encryption', 'default-encription'].includes(p.name))
            .map(p => {
                // Harga = "price:" di komentar; format lama (angka saja) ikut ditampilkan sebagai cadangan
                const n = profilePriceFromComment(p.comment);
                const price = n ? String(n) : '';
                return { ...p, price, priceFromLegacyComment: Boolean(n && !/price\s*:/i.test(p.comment || '')) };
            });

        setSharedRouterCache(cacheKey, {
            timestamp: nowMs,
            profiles: profilesWithPrice
        });

        return NextResponse.json(profilesWithPrice);
    } catch (error) {
        if (error.message === 'Unauthorized') {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }
        if (error.message === 'Forbidden') {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }
        return NextResponse.json({ error: 'Gagal memuat profil PPPoE' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const body = await request.json();
        const { connectionId } = await getClientAndConnForUser(request, true);

        if (!connectionId) {
            return NextResponse.json({ error: "Belum ada router. Tambahkan router terlebih dahulu." }, { status: 400 });
        }

        const client = await getMikrotikClient(connectionId);
        const { name, localAddress, remoteAddress, rateLimit, price } = body;

        if (!name) {
            return NextResponse.json({ error: "Nama wajib diisi." }, { status: 400 });
        }

        const addParams = [`=name=${name}`];
        if (localAddress) addParams.push(`=local-address=${localAddress}`);
        if (remoteAddress) addParams.push(`=remote-address=${remoteAddress}`);
        if (rateLimit) addParams.push(`=rate-limit=${rateLimit}`);
        if (price) addParams.push(`=comment=price:${price}`);

        const result = await client.write('/ppp/profile/add', addParams);
        clearSharedRouterCache();

        return NextResponse.json(result);
    } catch (error) {
        if (error.message === 'Unauthorized') {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }
        if (error.message === 'Forbidden') {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }
        return NextResponse.json({ error: 'Gagal membuat profil PPPoE' }, { status: 500 });
    }
}

export async function DELETE(request) {
    try {
        const { searchParams } = new URL(request.url);
        const name = searchParams.get('name');
        const id = searchParams.get('id');

        const { connectionId } = await getClientAndConnForUser(request, true);
        if (!connectionId) {
            return NextResponse.json({ error: "Belum ada router yang terhubung." }, { status: 400 });
        }

        const client = await getMikrotikClient(connectionId);

        if (!id && !name) {
            return NextResponse.json({ error: "ID atau nama wajib diisi." }, { status: 400 });
        }

        let targetId = id;
        if (!targetId && name) {
            const profiles = await client.write('/ppp/profile/print', [`?name=${name}`]);
            if (profiles.length > 0) targetId = profiles[0]['.id'];
        }

        if (!targetId) {
            return NextResponse.json({ error: "Profil tidak ditemukan." }, { status: 404 });
        }

        await client.write('/ppp/profile/remove', [`=.id=${targetId}`]);
        clearSharedRouterCache();

        return NextResponse.json({ success: true });
    } catch (error) {
        if (error.message === 'Unauthorized') {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }
        if (error.message === 'Forbidden') {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }
        return NextResponse.json({ error: 'Gagal menghapus profil PPPoE' }, { status: 500 });
    }
}

export async function PATCH(request) {
    try {
        const body = await request.json();
        const { connectionId } = await getClientAndConnForUser(request, true);

        if (!connectionId) {
            return NextResponse.json({ error: "Belum ada router yang terhubung." }, { status: 400 });
        }

        const client = await getMikrotikClient(connectionId);
        const { id, name, localAddress, remoteAddress, rateLimit, price } = body;

        if (!id) {
            return NextResponse.json({ error: "ID wajib diisi untuk mengubah data." }, { status: 400 });
        }

        const updateParams = [`=.id=${id}`];
        if (name) updateParams.push(`=name=${name}`);
        if (localAddress) updateParams.push(`=local-address=${localAddress}`);
        if (remoteAddress) updateParams.push(`=remote-address=${remoteAddress}`);
        if (rateLimit) updateParams.push(`=rate-limit=${rateLimit}`);
        if (price) updateParams.push(`=comment=price:${price}`);

        await client.write('/ppp/profile/set', updateParams);
        clearSharedRouterCache();

        return NextResponse.json({ success: true });
    } catch (error) {
        if (error.message === 'Unauthorized') {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }
        if (error.message === 'Forbidden') {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }
        return NextResponse.json({ error: 'Gagal memperbarui profil PPPoE' }, { status: 500 });
    }
}
