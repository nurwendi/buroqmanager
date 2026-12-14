import { NextResponse } from 'next/server';
import { getUserFromRequest } from '@/lib/api-auth';
import { triggerConnectionRequest } from '@/lib/genieacs';
import db from '@/lib/db';

const ALLOWED_ROLES = ['superadmin', 'admin', 'manager', 'technician'];

/**
 * POST /api/genieacs/diagnostics
 * Menjalankan tes ping dari ONT (IPPingDiagnostics) ke target host (Gateway / DNS)
 */
export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || !ALLOWED_ROLES.includes(user.role)) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const { deviceId, host = '8.8.8.8', numberOfRepetitions = 4 } = body;

        if (!deviceId) {
            return NextResponse.json({ error: 'Device ID is required' }, { status: 400 });
        }

        const cleanHost = String(host).trim();
        if (!/^[a-zA-Z0-9.-]{1,253}$/.test(cleanHost)) {
            return NextResponse.json({ error: 'Host target tidak valid' }, { status: 400 });
        }
        const cleanReps = Math.min(Math.max(parseInt(numberOfRepetitions, 10) || 4, 1), 20);

        const device = await db.acsDevice.findFirst({
            where: {
                OR: [{ id: deviceId }, { serialNumber: deviceId }]
            }
        });

        if (!device) {
            return NextResponse.json({ error: 'Device not found' }, { status: 404 });
        }

        if (user.role !== 'superadmin') {
            const ownerId = user.role === 'admin' ? user.id : user.ownerId;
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
                    return NextResponse.json({ error: 'Forbidden: Device does not belong to your tenant' }, { status: 403 });
                }
            }
        }

        // Hapus task diagnosa pending sebelumnya agar tidak menumpuk
        await db.acsTask.deleteMany({
            where: {
                deviceId: device.id,
                type: 'diagnostics',
                status: 'pending'
            }
        });

        const isTr181 = device.dataModel === 'TR-181';
        const prefix = isTr181 ? 'Device.IP.Diagnostics.IPPing.' : 'InternetGatewayDevice.IPPingDiagnostics.';

        const paramList = [
            [`${prefix}Host`, cleanHost, 'xsd:string'],
            [`${prefix}NumberOfRepetitions`, String(cleanReps), 'xsd:unsignedInt'],
            [`${prefix}DiagnosticsState`, 'Requested', 'xsd:string']
        ];

        const task = await db.acsTask.create({
            data: {
                deviceId: device.id,
                type: 'diagnostics',
                payload: JSON.stringify({
                    host: cleanHost,
                    numberOfRepetitions: cleanReps,
                    parameters: paramList
                }),
                status: 'pending'
            }
        });

        triggerConnectionRequest(device).catch(() => {});

        return NextResponse.json({
            success: true,
            taskId: task.id,
            message: `Tugas tes ping ke ${host} telah dikirim ke antrean ONT.`
        });
    } catch (error) {
        console.error('[API_ACS_DIAGNOSTICS_POST]', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

/**
 * GET /api/genieacs/diagnostics?deviceId=...
 * Mengambil hasil diagnostik terakhir dari perangkat
 */
export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || !ALLOWED_ROLES.includes(user.role)) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const deviceId = searchParams.get('deviceId');

        if (!deviceId) {
            return NextResponse.json({ error: 'Device ID required' }, { status: 400 });
        }

        const device = await db.acsDevice.findFirst({
            where: {
                OR: [{ id: deviceId }, { serialNumber: deviceId }]
            },
            include: {
                tasks: {
                    where: { type: 'diagnostics' },
                    orderBy: { createdAt: 'desc' },
                    take: 5
                }
            }
        });

        if (!device) return NextResponse.json({ error: 'Device not found' }, { status: 404 });

        let lastResult = null;
        if (device.rawParameters) {
            try {
                const parsed = JSON.parse(device.rawParameters);
                const isTr181 = device.dataModel === 'TR-181';
                const prefix = isTr181 ? 'Device.IP.Diagnostics.IPPing.' : 'InternetGatewayDevice.IPPingDiagnostics.';

                const state = parsed[`${prefix}DiagnosticsState`];
                if (state) {
                    lastResult = {
                        state,
                        successCount: parsed[`${prefix}SuccessCount`] || '0',
                        failureCount: parsed[`${prefix}FailureCount`] || '0',
                        averageResponseTime: parsed[`${prefix}AverageResponseTime`] || '0',
                        minimumResponseTime: parsed[`${prefix}MinimumResponseTime`] || '0',
                        maximumResponseTime: parsed[`${prefix}MaximumResponseTime`] || '0'
                    };
                }
            } catch {}
        }

        return NextResponse.json({
            device: {
                id: device.id,
                serialNumber: device.serialNumber,
                pppoeUsername: device.pppoeUsername,
                rxPower: device.rxPower
            },
            lastResult,
            recentTasks: device.tasks
        });
    } catch (error) {
        console.error('[API_ACS_DIAGNOSTICS_GET]', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
