import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getMikrotikClient } from '@/lib/mikrotik';
import db from '@/lib/db';
import { getUserFromRequest } from '@/lib/api-auth';
import { generateCustomerId } from '@/lib/customer-utils';
import { generateActivationCode, ACTIVATION_CODE_TTL_MS } from '@/lib/activation-code';
import { tenantOwnerId } from '@/lib/permissions';

/** Menyetujui permintaan ubah data pelanggan (billing + router). Dipindah dari app/api/registrations/route.js (perilaku sama). */
export async function approveEdit({ registration, user, body, username, updatedData, type, agentId, identityNumber }) {
    const targetUsername = registration.targetUsername;
    let newValues = registration.newValues ? JSON.parse(registration.newValues) : {};

    if (updatedData) {
        newValues = { ...newValues, ...updatedData };
    }

    // Resolve Connection
    let connectionId = null;
    try {
        const { getConfig, getUserConnectionId } = await import('@/lib/config');
        const config = await getConfig();
        const mockUser = { role: 'agent', ownerId: registration.ownerId };
        connectionId = getUserConnectionId(mockUser, config);
    } catch (e) {
        console.error('Failed to resolve connection for edit:', e);
    }

    // Update Mikrotik ONLY if PPPoE credentials (username, password, profile) changed
    try {
        const client = await getMikrotikClient(connectionId);
        const users = await client.write('/ppp/secret/print', [`?name=${targetUsername}`, '.proplist=.id,name,profile']);
        if (users.length > 0) {
            const existingSecret = users[0];
            const userId = existingSecret['.id'];

            const hasUsernameChange = Boolean(newValues.username && newValues.username !== targetUsername);
            const hasPasswordChange = Boolean(newValues.password && newValues.password !== '');
            const hasProfileChange = Boolean(newValues.profile && newValues.profile !== existingSecret.profile);

            if (hasUsernameChange || hasPasswordChange || hasProfileChange) {
                const updateParams = [`=.id=${userId}`];
                if (hasUsernameChange) updateParams.push(`=name=${newValues.username}`);
                if (hasPasswordChange) updateParams.push(`=password=${newValues.password}`);
                if (hasProfileChange) updateParams.push(`=profile=${newValues.profile}`);

                await client.write('/ppp/secret/set', updateParams);

                // Disconnect active session only when PPPoE credentials changed
                const activeConnections = await client.write('/ppp/active/print', [`?name=${targetUsername}`, '.proplist=.id,name']);
                for (const conn of activeConnections) {
                    if (conn['.id']) {
                        await client.write('/ppp/active/remove', [`=.id=${conn['.id']}`]);
                    }
                }
            }
        }
    } catch (err) {
        return NextResponse.json({ error: "Gagal memperbarui MikroTik: " + err.message }, { status: 500 });
    }

    // Update DB (Customer & User)
    const finalUsername = newValues.username || targetUsername;

    if (newValues.username && newValues.username !== targetUsername) {
        // Check if new exists
        const exists = await db.customer.findUnique({
            where: {
                username_ownerId: {
                    username: newValues.username,
                    ownerId: registration.ownerId
                }
            }
        });

        if (exists) return NextResponse.json({ error: "New username already exists" }, { status: 400 });

        // Update User username (if exists)
        await db.user.updateMany({
            where: { username: targetUsername },
            data: { username: newValues.username }
        });

        // Customer table - update
        // Must find using composite key
        const oldCust = await db.customer.findUnique({
            where: {
                username_ownerId: {
                    username: targetUsername,
                    ownerId: registration.ownerId
                }
            }
        });

        if (oldCust) {
            await db.customer.update({
                where: {
                    username_ownerId: {
                        username: targetUsername,
                        ownerId: registration.ownerId
                    }
                },
                data: {
                    username: newValues.username, // Actual Rename
                    name: newValues.name || undefined,
                    address: newValues.address || undefined,
                    phone: newValues.phone || undefined,
                    agentId: newValues.agentId || undefined,
                    technicianId: newValues.technicianId || undefined,
                    coordinates: newValues.coordinates || undefined,
                    comment: newValues.comment || undefined
                }
            });
        }
    } else {
        // Update existing
        await db.customer.update({
            where: {
                username_ownerId: {
                    username: targetUsername,
                    ownerId: registration.ownerId
                }
            },
            data: {
                name: newValues.name,
                address: newValues.address,
                phone: newValues.phone,
                agentId: newValues.agentId,
                technicianId: newValues.technicianId,
                coordinates: newValues.coordinates,
                comment: newValues.comment
            }
        });
    }

    await db.registration.delete({ where: { id: registration.id } });
    globalThis._routerCache?.clear();
    return NextResponse.json({ success: true, message: "Edit request approved and executed" });

}
