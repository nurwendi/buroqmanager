import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { queueWifiUpdate, getDevice } from '@/lib/genieacs';
import { getUserFromRequest } from '@/lib/api-auth';
import db from '@/lib/db';
import { tenantOwnerId } from '@/lib/permissions';

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);

        if (!user || !['superadmin', 'admin', 'manager', 'staff', 'technician', 'customer'].includes(user.role)) {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }

        const body = await request.json();
        const { deviceId, ssid, password } = body;

        if (typeof deviceId !== 'string' || !deviceId.trim() || deviceId.length > 200) {
            return NextResponse.json({ error: 'Device ID tidak valid' }, { status: 400 });
        }
        if (ssid && (typeof ssid !== 'string' || ssid.trim().length > 32 || /[\x00-\x1f]/.test(ssid))) {
            return NextResponse.json({ error: 'SSID maksimal 32 karakter tanpa karakter kontrol' }, { status: 400 });
        }
        if (password && (typeof password !== 'string' || password.length < 8 || password.length > 63 || /[\x00-\x1f]/.test(password))) {
            return NextResponse.json({ error: 'Password WiFi harus 8-63 karakter' }, { status: 400 });
        }

        if (!ssid && !password) {
            return NextResponse.json({ error: 'SSID atau Password baru wajib diisi' }, { status: 400 });
        }

        const parsedDevice = await getDevice(deviceId);
        if (!parsedDevice) {
            return NextResponse.json({ error: 'Perangkat ONT tidak ditemukan di Buroq ACS' }, { status: 404 });
        }

        // Verifikasi kepemilikan perangkat (Multitenant & Pelanggan)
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

            if (!customer) {
                return NextResponse.json({ error: 'Data pelanggan tidak ditemukan' }, { status: 404 });
            }

            const cleanRouterUser = (parsedDevice.pppoe_user || '').split('@')[0].trim().toLowerCase();
            const cleanDbUser = (customer.username || '').split('@')[0].trim().toLowerCase();

            if (!cleanRouterUser || cleanRouterUser !== cleanDbUser) {
                console.warn(`[Buroq ACS] Security Alert: Customer ${user.username} tried to modify device ${deviceId} belonging to ${parsedDevice.pppoe_user}`);
                return NextResponse.json({ error: 'Akses ditolak: Perangkat ini bukan milik akun Anda.' }, { status: 403 });
            }
        } else if (user.role !== 'superadmin') {
            const ownerId = tenantOwnerId(user);
            const deviceUser = (parsedDevice.pppoe_user || '').split('@')[0].trim();
            const customer = await db.customer.findFirst({
                where: {
                    username: { equals: deviceUser, mode: 'insensitive' },
                    ownerId
                },
                select: { id: true }
            });
            if (!customer) {
                return NextResponse.json({ error: 'Akses ditolak: Perangkat tidak terdaftar pada jaringan Anda.' }, { status: 403 });
            }
        }

        await queueWifiUpdate(parsedDevice.id, { ssid, password });

        return NextResponse.json({
            success: true,
            message: 'Konfigurasi Wi-Fi berhasil dikirim ke Buroq ACS.'
        });
    } catch (error) {
        console.error('[Buroq ACS] Set WiFi Error:', error);
        return serverError(error);
    }
}
