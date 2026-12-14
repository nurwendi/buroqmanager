import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getMikrotikClient } from '@/lib/mikrotik';
import db from '@/lib/db';
import { getUserFromRequest } from '@/lib/api-auth';
import { generateCustomerId } from '@/lib/customer-utils';
import { generateActivationCode, ACTIVATION_CODE_TTL_MS } from '@/lib/activation-code';
import { tenantOwnerId } from '@/lib/permissions';

/** Menyetujui penghapusan pelanggan: bersihkan router & database. Dipindah dari app/api/registrations/route.js (perilaku sama). */
export async function approveDelete({ registration, user, body, username, updatedData, type, newValues, agentId, identityNumber }) {
    const targetUsername = registration.targetUsername;

    // Resolve Connection
    let connectionId = null;
    try {
        const { getConfig, getUserConnectionId } = await import('@/lib/config');
        const config = await getConfig();
        const mockUser = { role: 'agent', ownerId: registration.ownerId };
        connectionId = getUserConnectionId(mockUser, config);
    } catch (e) {
        console.error('Failed to resolve connection for delete:', e);
    }

    // --- 1. MIKROTIK REMOVAL ---
    const mikrotikCleanup = (async () => {
        try {
            const client = await getMikrotikClient(connectionId);
            const secrets = await client.write('/ppp/secret/print', [`?name=${targetUsername}`]);
            if (secrets.length > 0) {
                await client.write('/ppp/secret/remove', [`=.id=${secrets[0]['.id']}`]);
                console.log(`[RegApprove] Removed Mikrotik secret: ${targetUsername}`);
            }

            // Kick active session
            const actives = await client.write('/ppp/active/print', [`?name=${targetUsername}`]);
            for (const active of actives) {
                await client.write('/ppp/active/remove', [`=.id=${active['.id']}`]);
            }
        } catch (err) {
            console.error("[RegApprove] Mikrotik error:", err.message);
        }
    })();

    // Race: if Mikrotik takes > 4s we skip it and proceed to DB deletion immediately
    await Promise.race([
        mikrotikCleanup,
        new Promise(resolve => setTimeout(resolve, 4000))
    ]);

    // --- 2. DATABASE DELETION ---
    try {
        // Find customer with more permissive criteria (allow ownerId to be null/orphan)
        const customer = await db.customer.findFirst({
            where: { 
                username: targetUsername,
                OR: [
                    { ownerId: registration.ownerId },
                    { ownerId: null }
                ]
            }
        });

        await db.$transaction(async (tx) => {
            // A. Cleanup Notifications for the Customer record
            if (customer) {
                await tx.notificationRecipient.deleteMany({
                    where: { customerId: customer.id }
                });
            }

            // B. Cleanup Notifications for the User record (if exists)
            const assocUser = await tx.user.findFirst({ where: { username: targetUsername, role: 'customer' } });
            if (assocUser) {
                await tx.notificationRecipient.deleteMany({
                    where: { userId: assocUser.id }
                });
            }

            // C. Radius Cleanup
            await tx.radCheck.deleteMany({ where: { username: targetUsername } });
            await tx.radReply.deleteMany({ where: { username: targetUsername } });
            await tx.radUserGroup.deleteMany({ where: { username: targetUsername } });

            // D. User record cleanup
            await tx.user.deleteMany({ where: { username: targetUsername, role: 'customer' } });

            // E. Customer record cleanup
            if (customer) {
                await tx.customer.delete({ where: { id: customer.id } });
            } else {
                // Fallback deleteMany if findFirst didn't catch it but it exists
                await tx.customer.deleteMany({
                    where: {
                        username: targetUsername,
                        OR: [
                            { ownerId: registration.ownerId },
                            { ownerId: null }
                        ]
                    }
                });
            }

            // F. Delete the registration request
            await tx.registration.delete({ where: { id: registration.id } });
        });

        globalThis._routerCache?.clear();
        console.log(`[RegApprove] Successfully deleted customer: ${targetUsername}`);
        return NextResponse.json({ success: true, message: "Permintaan hapus disetujui dan data pelanggan telah dibersihkan" });
    } catch (dbErr) {
        console.error('[RegApprove] DB Error:', dbErr);
        return NextResponse.json({ error: `Gagal memproses penghapusan di database: ${dbErr.message}` }, { status: 500 });
    }
}
