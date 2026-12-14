import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getMikrotikClient } from '@/lib/mikrotik';
import db from '@/lib/db';
import { getUserFromRequest } from '@/lib/api-auth';
import { generateCustomerId } from '@/lib/customer-utils';
import { generateActivationCode, ACTIVATION_CODE_TTL_MS } from '@/lib/activation-code';
import { tenantOwnerId } from '@/lib/permissions';

/** Menyetujui aktivasi pelanggan (kode aktivasi / pengaturan ulang akun). Dipindah dari app/api/registrations/route.js (perilaku sama). */
export async function approveActivation({ registration, user, body, username, updatedData, type, agentId, identityNumber }) {
    const targetUsername = registration.targetUsername;
    let newValues = registration.newValues ? JSON.parse(registration.newValues) : {};

    if (updatedData) {
        newValues = { ...newValues, ...updatedData };
    }

    const existingCustomer = await db.customer.findFirst({
        where: {
            username: targetUsername,
            ...(registration.ownerId ? { ownerId: registration.ownerId } : {})
        }
    });

    if (!existingCustomer) {
        return NextResponse.json({ error: "Data pelanggan tidak ditemukan" }, { status: 404 });
    }

    // Resolve single unified Staff ID (Sales & Teknisi combined)
    const unifiedStaffId =
        newValues.technicianId ||
        newValues.agentId ||
        registration.technicianId ||
        registration.agentId ||
        existingCustomer.technicianId ||
        existingCustomer.agentId ||
        (['staff', 'technician', 'agent'].includes(user.role) || user.isTechnician || user.isAgent ? user.id : null);

    if (!unifiedStaffId) {
        return NextResponse.json({
            error: "Petugas (Sales / Teknisi) penanggung jawab wajib dipilih dan tidak boleh kosong sebelum menyetujui aktivasi."
        }, { status: 400 });
    }

    let finalPasswordHash = newValues.customerPasswordHash || existingCustomer.password;
    if (updatedData?.newPassword && updatedData.newPassword.trim() !== '') {
        const bcrypt = (await import('bcryptjs')).default;
        finalPasswordHash = await bcrypt.hash(updatedData.newPassword.trim(), 10);
    }

    const updatedCustomer = await db.customer.update({
        where: { id: existingCustomer.id },
        data: {
            name: newValues.name ?? existingCustomer.name,
            email: newValues.email ?? existingCustomer.email,
            phone: newValues.phone ?? existingCustomer.phone,
            identityNumber: newValues.identityNumber !== undefined ? newValues.identityNumber : existingCustomer.identityNumber,
            address: newValues.address ?? existingCustomer.address,
            coordinates: newValues.coordinates ?? existingCustomer.coordinates,
            comment: newValues.comment ?? existingCustomer.comment,
            agentId: unifiedStaffId,
            technicianId: unifiedStaffId,
            password: finalPasswordHash,
            // Kode aktivasi sekali pakai: hangus setelah aktivasi disetujui
            activationCode: null,
            activationCodeExpiresAt: null,
            activationCodePurpose: null
        }
    });

    await db.registration.delete({ where: { id: registration.id } });

    try {
        const { sendNotification } = await import('@/lib/notifications-db');
        await sendNotification({
            title: 'Akun Anda Telah Aktif!',
            message: `Identitas akun Anda (${updatedCustomer.customerId}) telah dikonfirmasi oleh petugas. Anda kini dapat masuk menggunakan Nomor Pelanggan atau Email beserta password baru Anda.`,
            type: 'success',
            ownerId: registration.ownerId,
            recipients: [{ customerId: updatedCustomer.id }]
        });
    } catch (notifErr) {
        console.error('[RegApprove Activation] Notification error:', notifErr.message);
    }

    return NextResponse.json({
        success: true,
        message: "Aktivasi identitas pelanggan berhasil dikonfirmasi"
    });

}
