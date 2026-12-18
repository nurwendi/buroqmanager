import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import db from '@/lib/db';
import bcrypt from 'bcryptjs';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { generateActivationCode, ACTIVATION_CODE_TTL_MS, LEGACY_DEFAULT_PASSWORD, isUnactivatedPassword } from '@/lib/activation-code';
import { tenantOwnerId } from '@/lib/permissions';

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) {
            return unauthorizedResponse();
        }

        // Only authorized staff/admin can reset customer portal password
        const allowedRoles = ['superadmin', 'admin', 'manager', 'editor', 'staff', 'agent', 'technician'];
        if (!allowedRoles.includes(user.role)) {
            return NextResponse.json({ error: 'Akses ditolak: role Anda tidak memiliki izin untuk mereset password pelanggan' }, { status: 403 });
        }

        const body = await request.json();
        const { customerId, username, newPassword, resetToDefault } = body;

        if (!customerId && !username) {
            return NextResponse.json({ error: 'ID Pelanggan atau Username wajib disertakan' }, { status: 400 });
        }

        // Multi-tenant isolation: check ownership
        const effectiveOwnerId = tenantOwnerId(user);

        const customer = await db.customer.findFirst({
            where: {
                OR: [
                    ...(customerId ? [{ customerId: customerId }, { id: customerId }] : []),
                    ...(username ? [{ username: username }] : [])
                ],
                ...(user.role !== 'superadmin' && effectiveOwnerId ? { ownerId: effectiveOwnerId } : {})
            }
        });

        if (!customer) {
            return NextResponse.json({ error: 'Pelanggan tidak ditemukan atau tidak berada di bawah wewenang Anda' }, { status: 404 });
        }

        // Additional tenant check for staff/agent/technician if restricted to assigned customers
        if (['agent', 'technician'].includes(user.role) && !user.isTechnician && !user.isAgent) {
            if (customer.agentId !== user.id && customer.technicianId !== user.id) {
                return NextResponse.json({ error: 'Akses ditolak: Anda hanya dapat mereset pelanggan yang ditugaskan kepada Anda' }, { status: 403 });
            }
        }

        let targetPassword = LEGACY_DEFAULT_PASSWORD;
        if (resetToDefault) {
            targetPassword = LEGACY_DEFAULT_PASSWORD; // penanda "belum diaktivasi"; login wajib pakai kode aktivasi
        } else if (newPassword) {
            if (newPassword.length < 4) {
                return NextResponse.json({ error: 'Password baru minimal 4 karakter' }, { status: 400 });
            }
            targetPassword = newPassword.trim();
        } else {
            return NextResponse.json({ error: 'Password baru wajib diisi atau pilih reset ke default' }, { status: 400 });
        }

        const hashedPassword = await bcrypt.hash(targetPassword, 10);

        // Reset ke default = akun kembali ke status "belum diaktivasi" + kode aktivasi baru untuk pelanggan
        const activationCode = resetToDefault ? generateActivationCode() : null;
        const activationCodeExpiresAt = resetToDefault ? new Date(Date.now() + ACTIVATION_CODE_TTL_MS) : null;
        // Pelanggan yang sudah pernah aktif = lupa password -> 'reset' (tanpa approval).
        // Pelanggan yang belum pernah aktif tetap 'activation' (wajib approval petugas).
        const wasActivated = resetToDefault ? !(await isUnactivatedPassword(customer.password)) : false;
        const activationCodePurpose = resetToDefault ? (wasActivated ? 'reset' : 'activation') : null;

        await db.customer.update({
            where: { id: customer.id },
            data: {
                password: hashedPassword,
                activationCode,
                activationCodeExpiresAt,
                activationCodePurpose
            }
        });

        // Also if customer has a matching User record, keep it synchronized if applicable
        await db.user.updateMany({
            where: { username: customer.username, role: 'customer' },
            data: { passwordHash: hashedPassword }
        }).catch(() => { });

        // Audit log
        try {
            await db.log.create({
                data: {
                    message: `[RESET_CUSTOMER_PASSWORD] Password akun pelanggan ${customer.customerId} (${customer.username}) direset oleh ${user.username} (${user.role}). Password baru: ${resetToDefault ? 'reset + kode aktivasi baru' : 'custom'}.`,
                    ownerId: customer.ownerId || effectiveOwnerId
                }
            }).catch(() => { });
        } catch (_) { }

        const expiryText = activationCodeExpiresAt
            ? activationCodeExpiresAt.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
            : '';

        return NextResponse.json({
            success: true,
            message: resetToDefault
                ? `Kode aktivasi untuk ${customer.name || customer.username}:\n\nID Pelanggan: ${customer.customerId}\nKode Aktivasi: ${activationCode}\n\nBerikan kepada pelanggan. Login di aplikasi pelanggan dengan ID Pelanggan + kode ini sebagai password, lalu buat password baru${wasActivated ? ' (langsung aktif tanpa approval)' : ' (perlu approval petugas)'}. Berlaku sampai ${expiryText}.`
                : `Password akun pelanggan ${customer.name || customer.username} berhasil diganti`,
            customerId: customer.customerId,
            username: customer.username,
            name: customer.name || customer.username,
            phone: customer.phone || null,
            expiresText: expiryText || null,
            isDefault: resetToDefault,
            activationCode,
            activationCodeExpiresAt,
            activationCodePurpose
        });

    } catch (error) {
        console.error('[API] Error reset customer password:', error);
        return serverError(error, 'Gagal mereset password pelanggan');
    }
}
