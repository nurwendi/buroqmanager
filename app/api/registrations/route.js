import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getMikrotikClient } from '@/lib/mikrotik';
import db from '@/lib/db';
import { getUserFromRequest } from '@/lib/api-auth';
import { generateCustomerId } from '@/lib/customer-utils';
import { generateActivationCode, ACTIVATION_CODE_TTL_MS } from '@/lib/activation-code';
import { isTechnicianRole, tenantOwnerId } from '@/lib/permissions';
import { approveRegister } from '@/lib/registrations/approve-register';
import { approveEdit } from '@/lib/registrations/approve-edit';
import { approveActivation } from '@/lib/registrations/approve-activation';
import { approveDelete } from '@/lib/registrations/approve-delete';

export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        if (user.role === 'customer') return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });

        let where = { status: 'pending' };

        // Filter by Owner
        if (user.role !== 'superadmin') {
            const ownerId = tenantOwnerId(user);
            if (ownerId) where.ownerId = ownerId;
            else if (user.role !== 'admin') where.ownerId = 'nothing';

            // Restrict Staff/Agent to only their own registrations
            // Technicians can also see activation requests assigned to them or unassigned in their tenant
            if (isTechnicianRole(user) && !user.isTechnician) {
                where.agentId = user.id;
            } else if (user.role === 'technician' || user.isTechnician) {
                where.OR = [
                    { agentId: user.id },
                    { technicianId: user.id },
                    { type: 'activation' }
                ];
            }
        }

        // ?count=1 -> hanya jumlah (dipakai dashboard; tidak perlu memuat seluruh data)
        if (new URL(request.url).searchParams.get('count') === '1') {
            const count = await db.registration.count({ where });
            return NextResponse.json({ count });
        }

        const pending = await db.registration.findMany({
            where: where
        });

        return NextResponse.json(pending);
    } catch (error) {
        return serverError(error);
    }
}

export async function POST(request) {
    try {
        const body = await request.json();
        const { username, action, updatedData, type, targetUsername, newValues, agentId, identityNumber } = body;

        // Auth check
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        if (user.role === 'customer') return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });

        // --- SUBMIT REQUEST (Register, Edit, Delete) ---
        if (type) {
            if (type === 'register') {
                // Check if user exists in User/Customer tables or pending registration
                // Note: 'username' in body is the requested new username

                const existingUser = await db.user.findUnique({ where: { username } });
                if (existingUser) {
                    return NextResponse.json({ error: "Username sudah dipakai." }, { status: 400 });
                }

                const existingReg = await db.registration.findFirst({
                    where: { username: username, status: 'pending' }
                });
                if (existingReg) {
                    return NextResponse.json({ error: "Pendaftaran untuk username ini sudah menunggu persetujuan." }, { status: 400 });
                }

                // Infer Owner from Agent
                let ownerId = null;
                if (agentId) {
                    const agent = await db.user.findUnique({ where: { id: agentId } });
                    if (agent) {
                        ownerId = tenantOwnerId(agent);
                    }
                }

                await db.registration.create({
                    data: {
                        type: 'register',
                        status: 'pending',
                        username: username, // Requested username
                        name: body.name,
                        address: body.address,
                        phone: body.phone,
                        identityNumber: body.identityNumber,
                        agentId: agentId,
                        ownerId: ownerId, // Save Owner
                        password: body.password,
                        profile: body.profile,
                        service: body.service,
                        comment: body.comment,
                        coordinates: body.coordinates,
                        technicianId: body.technicianId,
                        routerIds: body.routerIds ? JSON.stringify(body.routerIds) : null
                    }
                });

                // Send Notification to Admin/Owner
                try {
                    const { sendNotification } = await import('@/lib/notifications-db');
                    await sendNotification({
                        title: 'Pendaftaran Baru',
                        message: `Pelanggan ${body.name || username} telah didaftarkan oleh ${user.fullName || user.username} dan memerlukan verifikasi.`,
                        type: 'alert',
                        ownerId: ownerId,
                        extraData: { screen: 'PendingRegistrations', registration: String(username) }, // ketuk -> langsung ke formulir persetujuan
                        recipients: [{ userId: ownerId }] // Notify the Admin
                    });
                } catch (notifError) {
                    console.error('Failed to send registration notification:', notifError);
                }

                return NextResponse.json({ success: true, message: "Registration submitted for approval" });

            } else if (type === 'edit' || type === 'delete') {
                if (!targetUsername) {
                    return NextResponse.json({ error: "Username tujuan wajib diisi." }, { status: 400 });
                }

                // Resolve Owner ID
                let ownerId = null;
                if (agentId) {
                    const agent = await db.user.findUnique({ where: { id: agentId } });
                    if (agent) {
                        ownerId = tenantOwnerId(agent);
                    }
                }

                await db.registration.create({
                    data: {
                        type: type,
                        status: 'pending',
                        username: `req_${Date.now()}_${targetUsername}`, // Unique ID for this request
                        targetUsername: targetUsername,
                        agentId: agentId,
                        ownerId: ownerId, // Save Owner
                        newValues: newValues ? JSON.stringify(newValues) : null,
                        name: body.name || targetUsername // For display
                    }
                });

                // Send Notification to Admin/Owner
                try {
                    const { sendNotification } = await import('@/lib/notifications-db');
                    await sendNotification({
                        title: type === 'edit' ? 'Permintaan Edit' : 'Permintaan Hapus',
                        message: `Permintaan ${type === 'edit' ? 'perubahan data' : 'penghapusan'} untuk pelanggan ${body.name || targetUsername} telah diajukan oleh ${user.fullName || user.username} dan memerlukan verifikasi.`,
                        type: 'alert',
                        ownerId: ownerId,
                        extraData: { screen: 'PendingRegistrations', registration: String(targetUsername) }, // ketuk -> langsung ke formulir persetujuan
                        recipients: [{ userId: ownerId }] // Notify the Admin
                    });
                } catch (notifError) {
                    console.error(`Failed to send ${type} notification:`, notifError);
                }

                return NextResponse.json({ success: true, message: `${type === 'edit' ? 'Edit' : 'Delete'} request submitted for approval` });
            }
        }

        // --- APPROVE / REJECT ---
        // 'username' here matches the 'username' field in Registration model (which is the Key)
        if (!username || !action) {
            return NextResponse.json({ error: "ID permintaan dan aksi wajib diisi." }, { status: 400 });
        }

        const registration = await db.registration.findFirst({
            where: {
                username: username,
                status: 'pending',
                ...(user.role !== 'superadmin' ? { ownerId: tenantOwnerId(user) } : {})
            }
        });

        if (!registration) {
            return NextResponse.json({ error: "Permintaan tidak ditemukan atau sudah diproses." }, { status: 404 });
        }

        const isAdminOrEditor = ['admin', 'superadmin', 'manager', 'editor'].includes(user.role);
        const isAssignedStaffApprovingActivation =
            registration.type === 'activation' &&
            (
                registration.technicianId === user.id ||
                registration.agentId === user.id ||
                ((user.role === 'technician' || user.isTechnician || user.isAgent || user.role === 'staff') && !registration.technicianId && !registration.agentId)
            );

        if (!isAdminOrEditor && !isAssignedStaffApprovingActivation) {
            return NextResponse.json({ error: "Anda tidak memiliki izin untuk mengonfirmasi permintaan ini" }, { status: 403 });
        }

        if (action === 'reject') {
            await db.registration.update({
                where: { id: registration.id },
                data: { status: 'rejected' }
            });
            // Delete to keep clean
            await db.registration.delete({ where: { id: registration.id } });

            // Notify Agent
            if (registration.agentId) {
                try {
                    const { sendNotification } = await import('@/lib/notifications-db');
                    await sendNotification({
                        title: 'Permintaan Ditolak',
                        message: `Permintaan ${registration.type} untuk ${registration.name || registration.username} telah ditolak.`,
                        type: 'error',
                        ownerId: registration.ownerId,
                        recipients: [{ userId: registration.agentId }]
                    });
                } catch (notifError) {
                    console.error('Failed to send rejection notification:', notifError);
                }
            }

            return NextResponse.json({ success: true, message: "Request rejected" });
        }

        if (action === 'approve') {
            const requestType = registration.type;

            const ctx = { registration, user, body, username, updatedData, type, targetUsername, newValues, agentId, identityNumber };
            if (requestType === 'register') return await approveRegister(ctx);
            if (requestType === 'edit') return await approveEdit(ctx);
            if (requestType === 'activation') return await approveActivation(ctx);
            if (requestType === 'delete') return await approveDelete(ctx);
        }
    } catch (error) {
        console.error('Registration action error:', error);
        return serverError(error);
    }
}
