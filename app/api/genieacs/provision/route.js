import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getUserFromRequest } from '@/lib/api-auth';
import { triggerConnectionRequest } from '@/lib/genieacs';
import db from '@/lib/db';
import { tenantOwnerId } from '@/lib/permissions';

const ALLOWED_ROLES = ['superadmin', 'admin'];

/**
 * POST /api/genieacs/provision
 * Melakukan auto-provisioning PPPoE & VLAN ke ONT yang belum dikonfigurasi
 */
export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || !ALLOWED_ROLES.includes(user.role)) {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }

        const body = await request.json();
        const { deviceId, pppoeUsername, pppoePassword, vlanId = '100', serviceType = 'INTERNET' } = body;

        if (!deviceId || !pppoeUsername || !pppoePassword) {
            return NextResponse.json({ error: 'Device ID, PPPoE Username, dan Password wajib diisi' }, { status: 400 });
        }

        const vlanNum = parseInt(vlanId, 10);
        if (isNaN(vlanNum) || vlanNum < 1 || vlanNum > 4094) {
            return NextResponse.json({ error: 'VLAN ID harus antara 1 - 4094' }, { status: 400 });
        }

        const device = await db.acsDevice.findFirst({
            where: {
                OR: [{ id: deviceId }, { serialNumber: deviceId }]
            }
        });

        if (!device) {
            return NextResponse.json({ error: 'Perangkat tidak ditemukan.' }, { status: 404 });
        }

        if (user.role !== 'superadmin') {
            const ownerId = tenantOwnerId(user);
            const deviceUser = (device.pppoeUsername || '').split('@')[0].trim();
            if (deviceUser) {
                const customer = await db.customer.findFirst({
                    where: {
                        username: { equals: deviceUser, mode: 'insensitive' },
                        ownerId
                    },
                    select: { id: true }
                });
                if (!customer) {
                    return NextResponse.json({ error: 'Perangkat ini bukan milik akun Anda.' }, { status: 403 });
                }
            }
        }

        // Hapus task provisioning pending lama
        await db.acsTask.deleteMany({
            where: {
                deviceId: device.id,
                type: 'provision',
                status: 'pending'
            }
        });

        const task = await db.acsTask.create({
            data: {
                deviceId: device.id,
                type: 'provision',
                payload: JSON.stringify({
                    pppoeUsername,
                    pppoePassword,
                    vlanId,
                    serviceType
                }),
                status: 'pending'
            }
        });

        triggerConnectionRequest(device).catch(() => {});

        return NextResponse.json({
            success: true,
            taskId: task.id,
            message: `Tugas Auto-Provisioning PPPoE (${pppoeUsername}) telah dimasukkan ke antrean ONT.`
        });
    } catch (error) {
        console.error('[API_ACS_PROVISION_POST]', error);
        return serverError(error);
    }
}
