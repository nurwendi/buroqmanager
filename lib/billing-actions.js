import { getMikrotikClient } from '@/lib/mikrotik';
import { getConfig } from '@/lib/config';
import { isIsolationProfile } from '@/lib/auto-drop';

/**
 * Restores a user's connection by re-enabling their PPPoE secret and reverting their profile from DROP/ISOLIR to the original one.
 * @param {string} username - The PPPoE username to restore.
 * @param {string|null} [ownerId=null] - Optional tenant owner ID to resolve the correct MikroTik router connection.
 * @param {string|null} [explicitRouterId=null] - Optional specific router ID.
 */
export async function restoreUserConnection(username, ownerId = null, explicitRouterId = null) {
    try {
        const db = (await import('@/lib/db')).default;
        const customer = await db.customer.findFirst({
            where: {
                username,
                ...(ownerId ? { ownerId } : {})
            },
            include: { profile: true }
        });

        const resolvedOwnerId = ownerId || customer?.ownerId || null;
        const config = await getConfig();

        // Build candidate router connections to check
        let candidateConnections = [];
        if (explicitRouterId) {
            const explicitConn = (config.connections || []).find(c => c.id === explicitRouterId);
            if (explicitConn) candidateConnections.push(explicitConn);
        }
        if (resolvedOwnerId && Array.isArray(config.connections)) {
            const ownerConns = config.connections.filter(c => c.ownerId === resolvedOwnerId && c.id !== explicitRouterId);
            candidateConnections.push(...ownerConns);
        }
        if (candidateConnections.length === 0 && config.activeConnectionId) {
            const active = (config.connections || []).find(c => c.id === config.activeConnectionId);
            if (active) candidateConnections.push(active);
        }
        if (candidateConnections.length === 0 && config.connections?.length > 0) {
            candidateConnections.push(config.connections[0]);
        }

        let matchedClient = null;
        let matchedSecret = null;

        for (const conn of candidateConnections) {
            try {
                const client = await getMikrotikClient(conn.id);
                const secrets = await client.write('/ppp/secret/print', [
                    `?name=${username}`
                ]);
                if (secrets && secrets.length > 0) {
                    matchedClient = client;
                    matchedSecret = secrets[0];
                    break;
                }
            } catch (e) {
                console.warn(`Router ${conn.name} lookup skipped during restore:`, e.message);
            }
        }

        if (!matchedClient || !matchedSecret) {
            console.warn(`User ${username} not found in any Mikrotik router during restore.`);
            return { success: false, error: 'User tidak ditemukan.' };
        }

        const secret = matchedSecret;
        const client = matchedClient;
        const isDisabled = secret.disabled === 'true' || secret.disabled === true;

        // 2. Resolve original profile (prioritize DB lookup, fallback to OLD:... comment)
        let profileToRestore = secret.profile && !isIsolationProfile(secret.profile) ? secret.profile : 'default';
        let currentComment = secret.comment || '';
        const oldMatch = currentComment.match(/OLD:([^\s]+)/);

        if (customer && customer.profile) {
            profileToRestore = customer.profile.name;
        } else if (oldMatch) {
            profileToRestore = oldMatch[1];
        } else if (!isIsolationProfile(secret.profile) && !isDisabled) {
            return { success: true, message: 'Pelanggan tidak sedang diisolir atau dinonaktifkan.' };
        }

        // 3. Strip OLD:... from comment if present
        const cleanedComment = oldMatch
            ? currentComment.replace(/\s*OLD:[^\s]+/g, '').trim()
            : currentComment;

        // 4. Update the secret (restore profile, re-enable if disabled, and clean comment)
        const setParams = [
            `=.id=${secret['.id']}`,
            `=profile=${profileToRestore}`,
            '=disabled=no'
        ];
        if (cleanedComment !== currentComment) {
            setParams.push(`=comment=${cleanedComment}`);
        }

        await client.write('/ppp/secret/set', setParams);

        // 5. Kick active connections to apply the new profile immediately
        const activeConnections = await client.write('/ppp/active/print', [
            `?name=${username}`
        ]);

        if (activeConnections && activeConnections.length > 0) {
            for (const conn of activeConnections) {
                await client.write('/ppp/active/remove', [
                    `=.id=${conn['.id']}`
                ]);
            }
        }

        console.log(`Successfully restored user ${username} to profile ${profileToRestore}`);

        // Notify User
        try {
            const { sendTargetedNotificationByUsername } = await import('./notifications-db');
            await sendTargetedNotificationByUsername({
                username,
                ownerId: resolvedOwnerId,
                title: 'Koneksi Pulih',
                message: 'Admin telah mengaktifkan kembali koneksi internet Anda. Silakan restart router jika diperlukan.',
                type: 'system'
            });
        } catch (notifyError) {
            console.error('Failed to send restoration notification:', notifyError.message);
        }

        return { success: true, profile: profileToRestore };

    } catch (error) {
        console.error(`Failed to restore user ${username}:`, error);
        return { success: false, error: error.message };
    }
}

// Status tagihan yang TIDAK dihitung sebagai tunggakan
const SETTLED_OR_CLOSED_STATUSES = ['completed', 'paid', 'merged', 'cancelled', 'postponed'];

/** Jumlah tagihan pelanggan yang masih belum lunas (semua periode). */
export async function countOutstandingInvoices(username, ownerId = null) {
    const db = (await import('@/lib/db')).default;
    return db.payment.count({
        where: {
            username,
            ...(ownerId ? { ownerId } : {}),
            status: { notIn: SETTLED_OR_CLOSED_STATUSES }
        }
    });
}

/**
 * Buka isolir HANYA jika seluruh tagihan pelanggan sudah lunas.
 * @returns {{ restored: boolean, outstanding: number }}
 */
export async function restoreIfFullyPaid(username, ownerId = null) {
    const outstanding = await countOutstandingInvoices(username, ownerId);
    if (outstanding > 0) {
        console.log(`[Billing] Isolir ${username} tetap aktif: masih ada ${outstanding} tagihan belum lunas.`);
        return { restored: false, outstanding };
    }
    await restoreUserConnection(username, ownerId);
    return { restored: true, outstanding: 0 };
}
