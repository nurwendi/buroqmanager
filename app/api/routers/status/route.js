import { NextResponse } from 'next/server';
import { getRouterIdentity } from '@/lib/mikrotik';
import { getUserFromRequest } from '@/lib/api-auth';
import { getConfig, resolveAuthorizedRouterId } from '@/lib/config';

export async function GET(request) {
    try {
        const currentUser = await getUserFromRequest(request);
        if (!currentUser) {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }
        if (currentUser.role === 'customer') {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }

        const { searchParams } = new URL(request.url);
        const connectionId = searchParams.get('id');

        if (!connectionId) {
            return NextResponse.json({ error: 'Router wajib dipilih.' }, { status: 400 });
        }

        const config = await getConfig();
        let authorizedId;
        try {
            authorizedId = resolveAuthorizedRouterId(currentUser, connectionId, config);
        } catch (err) {
            if (err.message === 'FORBIDDEN_ROUTER') {
                return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
            }
            throw err;
        }

        const identityPromise = getRouterIdentity(authorizedId);
        const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Identity fetch timeout')), 5000)
        );

        const identity = await Promise.race([identityPromise, timeoutPromise]);

        if (identity) {
            return NextResponse.json({
                success: true,
                identity,
                status: 'online'
            });
        } else {
            return NextResponse.json({
                success: false,
                status: 'offline'
            });
        }
    } catch (error) {
        console.error('Router status error:', error);
        return NextResponse.json({
            success: false,
            status: 'offline'
        });
    }
}
