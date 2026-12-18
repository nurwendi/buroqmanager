import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getMikrotikClient } from '@/lib/mikrotik';
import db from '@/lib/db';
import { getUserFromRequest } from '@/lib/api-auth';
import { generateCustomerId } from '@/lib/customer-utils';
import { generateActivationCode, ACTIVATION_CODE_TTL_MS } from '@/lib/activation-code';
import { tenantOwnerId } from '@/lib/permissions';

/** Menyetujui pendaftaran pelanggan baru: buat akun PPPoE di router + data pelanggan. Dipindah dari app/api/registrations/route.js (perilaku sama). */
export async function approveRegister({ registration, user, body, username, updatedData, type, targetUsername, newValues, agentId, identityNumber }) {
    const finalData = {
        name: registration.name,
        address: registration.address,
        phone: registration.phone,
        agentId: registration.agentId,
        username: registration.username,
        password: registration.password,
        profile: registration.profile,
        service: registration.service,
        comment: registration.comment,
        coordinates: registration.coordinates,
        technicianId: registration.technicianId,
        routerIds: registration.routerIds ? JSON.parse(registration.routerIds) : []
    };

    // Merge with overrides from Admin if any
    if (updatedData) {
        // Preserve routerIds from registration unless admin explicitly changed them
        const savedRouterIds = finalData.routerIds;
        Object.assign(finalData, updatedData);
        // Restore routerIds if updatedData didn't supply a valid one
        if (!updatedData.routerIds || (Array.isArray(updatedData.routerIds) && updatedData.routerIds.length === 0)) {
            finalData.routerIds = savedRouterIds;
        }
        // If username changed in Admin update
        if (updatedData.username && updatedData.username !== registration.username) {
            // Check collision
            const exists = await db.customer.findFirst({ where: { username: updatedData.username, ownerId: registration.ownerId }, select: { id: true } });
            if (exists) return NextResponse.json({ error: `Username "${updatedData.username}" sudah dipakai pelanggan lain.` }, { status: 409 });
            finalData.username = updatedData.username;
        }
    }

    // Create User + Customer Transactionally
    if (!finalData.password) {
        return NextResponse.json({ error: "Password is required" }, { status: 400 });
    }
    const bcrypt = (await import('bcryptjs')).default;
    // Default customer portal password is 'buroq' (must be changed on first login)
    const defaultCustomerPasswordHash = await bcrypt.hash('buroq', 10);
    // Kode aktivasi sekali pakai yang diberikan teknisi ke pelanggan (pengganti "buroq")
    const newActivationCode = generateActivationCode();

    // Cek bentrok username di pelanggan milik pemilik yang sama (penyebab error "Unique constraint ... username, ownerId")
    const existing = await db.customer.findFirst({
        where: { username: finalData.username, ownerId: registration.ownerId },
        select: { id: true, name: true, phone: true, customerId: true, activationCodePurpose: true },
    });
    // Sisa persetujuan sebelumnya yang gagal di tengah jalan (data pelanggan sama, belum diaktivasi) -> lanjutkan, jangan buat baru
    const sameApplicant = existing && existing.activationCodePurpose === 'activation' && (
        (existing.phone && finalData.phone && existing.phone === finalData.phone) ||
        (existing.name && finalData.name && existing.name.trim().toLowerCase() === String(finalData.name).trim().toLowerCase())
    );
    if (existing && !sameApplicant) {
        return NextResponse.json({
            error: `Username "${finalData.username}" sudah dipakai pelanggan lain (${existing.name || existing.customerId}). Ganti username di data pendaftaran lalu setujui lagi.`,
        }, { status: 409 });
    }

    let newCustomer;
    try {
        newCustomer = sameApplicant ? await db.customer.update({
            where: { id: existing.id },
            data: {
                activationCode: newActivationCode,
                activationCodeExpiresAt: new Date(Date.now() + ACTIVATION_CODE_TTL_MS),
                activationCodePurpose: 'activation',
                name: finalData.name || existing.name || '',
                phone: finalData.phone || existing.phone || '',
                address: finalData.address || '',
                agentId: finalData.agentId,
                technicianId: finalData.technicianId,
                coordinates: finalData.coordinates,
                comment: finalData.comment,
            },
        }) : await db.$transaction(async (tx) => {
            const generatedId = await generateCustomerId(registration.ownerId, tx);
            const c = await tx.customer.create({
                data: {
                    username: finalData.username,
                    customerId: generatedId,
                    password: defaultCustomerPasswordHash, // penanda "belum diaktivasi"
                    activationCode: newActivationCode,
                    activationCodeExpiresAt: new Date(Date.now() + ACTIVATION_CODE_TTL_MS),
                    activationCodePurpose: 'activation',
                    name: finalData.name || '',
                    phone: finalData.phone || '',
                    identityNumber: finalData.identityNumber || null,
                    address: finalData.address || '',
                    agentId: finalData.agentId,
                    technicianId: finalData.technicianId,
                    coordinates: finalData.coordinates,
                    comment: finalData.comment,
                    ownerId: registration.ownerId
                }
            });
            return c;
        });
    } catch (dbError) {
        console.error('[RegApprove] DB Transaction Failed:', dbError);
        if (dbError?.code === 'P2002') {
            return NextResponse.json({ error: `Username "${finalData.username}" sudah dipakai. Ganti username di data pendaftaran lalu setujui lagi.` }, { status: 409 });
        }
        return NextResponse.json({ error: 'Gagal menyimpan data pelanggan. Coba lagi.' }, { status: 500 });
    }

    // Create in Mikrotik
    let targetRouterIds = (finalData.routerIds && Array.isArray(finalData.routerIds) && finalData.routerIds.length > 0) ? finalData.routerIds : [];

    // If no specific router selected, try to find the Owner's default connection
    if (targetRouterIds.length === 0) {
        console.log('[RegApprove] No router selected. Attempting to resolve default for Owner:', registration.ownerId);
        try {
            // Import config helpers
            const configModule = await import('@/lib/config');
            const getConfig = configModule.getConfig;
            const getUserConnectionId = configModule.getUserConnectionId;

            const config = await getConfig();
            console.log('[RegApprove] Config loaded. Connections:', config.connections?.length);

            // resolve owner connection
            const mockUserForConfig = { role: 'agent', ownerId: registration.ownerId };
            const defaultConnId = getUserConnectionId(mockUserForConfig, config);

            console.log(`[RegApprove] Resolved Connection ID: ${defaultConnId}`);

            if (defaultConnId) {
                targetRouterIds.push(defaultConnId);
            } else {
                console.warn('[RegApprove] Could not resolve default router. Using fallback NULL.');
                targetRouterIds.push(null);
            }
        } catch (e) {
            console.error('[RegApprove] Failed to resolve default router connection:', e);
            targetRouterIds.push(null);
        }
    } else {
        console.log('[RegApprove] Using selected routers:', targetRouterIds);
    }

    const errors = [];
    let successCount = 0;

    for (const routerId of targetRouterIds) {
        try {
            const client = await getMikrotikClient(routerId);
            const command = [
                `=name=${finalData.username}`,
                `=password=${finalData.password}`,
                `=profile=${finalData.profile || ''}`,
                `=service=${finalData.service || 'pppoe'}`,
            ];
            if (finalData.comment) command.push(`=comment=${finalData.comment}`);
            await client.write('/ppp/secret/add', command);
            successCount++;
        } catch (err) {
            if (/already have|sudah ada|exists/i.test(err?.message || '')) { successCount++; continue; }
            console.error(`Failed to add user to router ${routerId}:`, err);
            errors.push({ routerId, error: err.message });
        }
    }

    if (successCount === 0 && targetRouterIds.length > 0) {
        // No longer rolling back User since it's not created
        if (!sameApplicant) try {
            await db.customer.delete({ where: { id: newCustomer.id } });
        } catch (e) { console.error('Rollback customer failed', e); }

        const errorDetails = errors.map(e => `${e.routerId}: ${e.error}`).join(', ');
        return NextResponse.json({
            error: `Failed to create user in any router. Details: ${errorDetails}`,
            details: errors
        }, { status: 500 });
    }

    await db.registration.update({ where: { id: registration.id }, data: { status: 'approved' } });
    await db.registration.delete({ where: { id: registration.id } });
    globalThis._routerCache?.clear();

    // Notify Agent & Customer
    try {
        const { sendNotification } = await import('@/lib/notifications-db');
        // Notify Agent
        await sendNotification({
            title: 'Pendaftaran Disetujui',
            message: `Pendaftaran untuk ${finalData.name} telah disetujui. Akun ${finalData.username} telah aktif. Berikan ke pelanggan: ID Pelanggan ${newCustomer.customerId}, Kode Aktivasi ${newActivationCode} (berlaku 7 hari).`,
            type: 'success',
            ownerId: registration.ownerId,
            recipients: [{ userId: registration.agentId }]
        });
        // Notify Customer (New account)
        await sendNotification({
            title: 'Selamat Datang!',
            message: `Pendaftaran Anda telah disetujui. Gunakan ID Pelanggan ${newCustomer.customerId} untuk masuk ke aplikasi.`,
            type: 'success',
            ownerId: registration.ownerId,
            recipients: [{ customerId: newCustomer.id }]
        });
    } catch (notifError) {
        console.error('Failed to send approval notification:', notifError);
    }

    return NextResponse.json({
        success: true,
        message: `Pendaftaran disetujui. Berikan ke pelanggan: ID Pelanggan ${newCustomer.customerId}, Kode Aktivasi ${newActivationCode} (berlaku 7 hari).`,
        customerId: newCustomer.customerId,
        activationCode: newActivationCode,
        name: finalData.name || finalData.username,
        phone: finalData.phone || null,
        expiresText: '7 hari'
    });

}
