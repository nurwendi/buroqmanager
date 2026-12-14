import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getUserFromRequest } from '@/lib/api-auth';
import { triggerConnectionRequest } from '@/lib/genieacs';
import db from '@/lib/db';
import fs from 'fs';
import path from 'path';
import { tenantOwnerId } from '@/lib/permissions';

const ALLOWED_ROLES = ['superadmin', 'admin'];
const MAX_FIRMWARE_BYTES = 64 * 1024 * 1024; // 64 MB
const ALLOWED_FIRMWARE_EXT = new Set(['.bin', '.img', '.tar', '.rms', '.web']);

/**
 * POST /api/genieacs/firmware
 * 1. Mode upload file firmware (.bin/.img) ke /opt/billing/public/uploads/firmware/
 * 2. ATAU mode kirim task cwmp:Download ke satu/banyak ONT
 */
export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || !ALLOWED_ROLES.includes(user.role)) {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }

        const contentType = request.headers.get('content-type') || '';

        // Kasus 1: Upload File Firmware Multipart
        if (contentType.includes('multipart/form-data')) {
            const formData = await request.formData();
            const file = formData.get('firmwareFile');
            const model = formData.get('model') || 'ALL';

            if (!file || typeof file === 'string') {
                return NextResponse.json({ error: 'File firmware wajib diunggah' }, { status: 400 });
            }

            const ext = path.extname(file.name || '').toLowerCase();
            if (!ALLOWED_FIRMWARE_EXT.has(ext)) {
                return NextResponse.json({ error: 'Ekstensi file firmware tidak diizinkan (.bin, .img, .tar, .rms, .web)' }, { status: 400 });
            }

            const bytes = await file.arrayBuffer();
            if (bytes.byteLength > MAX_FIRMWARE_BYTES) {
                return NextResponse.json({ error: 'Ukuran file firmware maksimal 64 MB' }, { status: 400 });
            }
            const buffer = Buffer.from(bytes);

            const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'firmware');
            await fs.promises.mkdir(uploadDir, { recursive: true });

            const sanitizedName = path.basename(file.name).replace(/[^a-zA-Z0-9._-]/g, '_');
            const destPath = path.join(uploadDir, sanitizedName);
            await fs.promises.writeFile(destPath, buffer);

            const host = request.headers.get('host') || '127.0.0.1:2000';
            const proto = request.headers.get('x-forwarded-proto') || 'http';
            const fileUrl = `${proto}://${host}/uploads/firmware/${sanitizedName}`;

            return NextResponse.json({
                success: true,
                filename: sanitizedName,
                fileSize: buffer.length,
                url: fileUrl,
                model
            });
        }

        // Kasus 2: Kirim Task Download Firmware ke ONT
        const body = await request.json();
        const { deviceId, fileUrl, fileSize, targetFileName } = body;

        if (!deviceId || !fileUrl) {
            return NextResponse.json({ error: 'Device ID dan File URL firmware wajib diisi' }, { status: 400 });
        }

        if (typeof fileUrl !== 'string' || !/^https?:\/\/[^\s"'<>]+$/i.test(fileUrl)) {
            return NextResponse.json({ error: 'URL Firmware tidak valid' }, { status: 400 });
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

        // Hapus task firmware pending sebelumnya
        await db.acsTask.deleteMany({
            where: {
                deviceId: device.id,
                type: 'firmware',
                status: 'pending'
            }
        });

        const task = await db.acsTask.create({
            data: {
                deviceId: device.id,
                type: 'firmware',
                payload: JSON.stringify({
                    fileUrl,
                    fileSize: fileSize || 0,
                    targetFileName: targetFileName || 'firmware.bin'
                }),
                status: 'pending'
            }
        });

        triggerConnectionRequest(device).catch(() => {});

        return NextResponse.json({
            success: true,
            taskId: task.id,
            message: `Tugas Upgrade Firmware telah dimasukkan ke antrean ONT (${device.serialNumber}).`
        });
    } catch (error) {
        console.error('[API_ACS_FIRMWARE_POST]', error);
        return serverError(error);
    }
}
