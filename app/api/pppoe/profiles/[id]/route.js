import { NextResponse } from 'next/server';
import { getMikrotikClient, clearSharedRouterCache } from '@/lib/mikrotik';
import { getUserFromRequest } from '@/lib/api-auth';
import { getConfig, resolveAuthorizedRouterId } from '@/lib/config';

const ALLOWED_PROFILE_ROLES = ['superadmin', 'admin', 'manager'];

export async function PUT(request, { params }) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        if (!ALLOWED_PROFILE_ROLES.includes(user.role)) {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }

        const config = await getConfig();
        const connectionId = resolveAuthorizedRouterId(user, null, config);
        if (!connectionId && user.role !== 'superadmin') {
            return NextResponse.json({ error: 'Belum ada router yang terhubung ke akun Anda.' }, { status: 400 });
        }

        const client = await getMikrotikClient(connectionId);
        const { id } = await params;

        if (!id) {
            return NextResponse.json({ error: "ID profil wajib diisi." }, { status: 400 });
        }

        const body = await request.json();
        const { localAddress, remoteAddress, rateLimit, price } = body;

        if (id === '*0' || id === '*FFFFFFFE') {
            return NextResponse.json({
                error: "Profil bawaan (default, default-encryption) tidak bisa diubah."
            }, { status: 400 });
        }

        const updateParams = [`=.id=${id}`];
        if (localAddress !== undefined && localAddress !== '') updateParams.push(`=local-address=${localAddress}`);
        if (remoteAddress !== undefined && remoteAddress !== '') updateParams.push(`=remote-address=${remoteAddress}`);
        if (rateLimit !== undefined && rateLimit !== '') updateParams.push(`=rate-limit=${rateLimit}`);
        if (price !== undefined) updateParams.push(`=comment=price:${price}`);

        await client.write('/ppp/profile/set', updateParams);
        clearSharedRouterCache();

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Profile update error:', error);
        return NextResponse.json({ error: 'Gagal memperbarui profil PPPoE' }, { status: 500 });
    }
}

export async function DELETE(request, { params }) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        if (!ALLOWED_PROFILE_ROLES.includes(user.role)) {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }

        const config = await getConfig();
        const connectionId = resolveAuthorizedRouterId(user, null, config);
        if (!connectionId && user.role !== 'superadmin') {
            return NextResponse.json({ error: 'Belum ada router yang terhubung ke akun Anda.' }, { status: 400 });
        }

        const client = await getMikrotikClient(connectionId);
        const { id } = await params;

        if (!id) {
            return NextResponse.json({ error: "ID profil wajib diisi." }, { status: 400 });
        }

        if (id === '*0' || id === '*FFFFFFFE') {
            return NextResponse.json({
                error: "Profil bawaan (default, default-encryption) tidak bisa dihapus."
            }, { status: 400 });
        }

        await client.write('/ppp/profile/remove', [`=.id=${id}`]);
        clearSharedRouterCache();

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Profile delete error:', error);
        return NextResponse.json({ error: 'Gagal menghapus profil PPPoE' }, { status: 500 });
    }
}
