import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { rebootDevice, getDevice } from '@/lib/genieacs';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import db from '@/lib/db';
import { tenantOwnerId, isManagement } from '@/lib/permissions';

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) {
            return unauthorizedResponse();
        }

        const body = await request.json();
        const { deviceId } = body;

        if (!deviceId) {
            return NextResponse.json({ error: 'ID perangkat wajib diisi.' }, { status: 400 });
        }

        // Verify ownership for non-superadmin users
        if (user.role !== 'superadmin') {
            const parsedDevice = await getDevice(deviceId);
            if (!parsedDevice) {
                return NextResponse.json({ error: 'Perangkat tidak ditemukan.' }, { status: 404 });
            }
            const deviceUser = (parsedDevice.pppoe_user || '').trim();
            const unknownUser = !deviceUser || deviceUser === '-';

            if (user.role === 'customer') {
                const customer = await db.customer.findFirst({
                    where: {
                        OR: [
                            { customerId: user.username },
                            { username: user.username }
                        ]
                    },
                    select: { username: true }
                });
                const cleanRouterUser = deviceUser.split('@')[0].trim().toLowerCase();
                const cleanDbUser = (customer?.username || '').split('@')[0].trim().toLowerCase();
                if (!customer || !cleanRouterUser || cleanRouterUser !== cleanDbUser) {
                    return NextResponse.json({ error: 'Perangkat ini bukan milik Anda.' }, { status: 403 });
                }
            } else if (unknownUser) {
                // Modem belum melaporkan username PPPoE: hanya admin/manajemen yang boleh me-reboot
                if (!isManagement(user)) {
                    return NextResponse.json({ error: 'Modem belum terhubung ke akun PPPoE mana pun. Minta admin untuk me-reboot.' }, { status: 403 });
                }
            } else {
                const ownerId = tenantOwnerId(user);
                const customer = await db.customer.findFirst({
                    where: { username: { equals: deviceUser.split("@")[0].trim(), mode: "insensitive" }, ownerId },
                    select: { id: true }
                });
                if (!customer) {
                    return NextResponse.json({ error: `Modem ini terhubung ke PPPoE "${deviceUser}", yang tidak ada di data pelanggan Anda.` }, { status: 403 });
                }
            }
        }

        const r = await rebootDevice(deviceId);
        const ageMin = r.lastInform ? Math.round((Date.now() - new Date(r.lastInform).getTime()) / 60000) : null;
        const lastSeen = ageMin == null ? 'belum pernah' : ageMin < 60 ? `${ageMin} menit lalu` : ageMin < 1440 ? `${Math.round(ageMin / 60)} jam lalu` : `${Math.round(ageMin / 1440)} hari lalu`;
        const message = r.contacted
            ? 'Perintah reboot terkirim. Modem akan restart dalam beberapa detik.'
            : `Modem tidak bisa dihubungi langsung dari server (terakhir melapor ${lastSeen}). Reboot sudah diantrekan dan akan dijalankan saat modem melapor ke server berikutnya.`;
        return NextResponse.json({ success: true, contacted: r.contacted, lastInform: r.lastInform, message });

    } catch (error) {
        return serverError(error);
    }
}
