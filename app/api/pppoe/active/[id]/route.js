import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getMikrotikClient } from '@/lib/mikrotik';
import { getUserFromRequest } from '@/lib/api-auth';
import { getConfig, getUserConnectionId } from '@/lib/config';
import { tenantOwnerId } from '@/lib/permissions';

export async function DELETE(request, { params }) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        if (user.role === 'customer') {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }

        const { id } = await params;

        if (!id) {
            return NextResponse.json({ error: 'Router wajib dipilih.' }, { status: 400 });
        }

        const config = await getConfig();
        const effectiveOwnerId = tenantOwnerId(user);
        let connectionId = getUserConnectionId(user, config);
        let targetId = id;

        if (id && id.includes('_')) {
            const parts = id.split('_');
            const requestedConnId = parts[0];
            targetId = parts.slice(1).join('_');
            if (user.role === 'superadmin') {
                connectionId = requestedConnId;
            } else {
                const conn = config.connections?.find(c => c.id === requestedConnId && c.ownerId === effectiveOwnerId);
                if (!conn) {
                    return NextResponse.json({ error: 'Anda tidak punya akses ke router ini.' }, { status: 403 });
                }
                connectionId = conn.id;
            }
        }

        const client = await getMikrotikClient(connectionId);

        // Remove the active connection
        await client.write(['/ppp/active/remove', `=.id=${targetId}`]);
        globalThis._routerCache?.clear();

        return NextResponse.json({ success: true, message: 'Koneksi berhasil diputus.' });
    } catch (error) {
        console.error('Error disconnecting user:', error);
        return serverError(error);
    }
}
