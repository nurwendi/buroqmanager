import { NextResponse } from 'next/server';
import { getMikrotikClient } from '@/lib/mikrotik';
import { restoreUserConnection } from '@/lib/billing-actions';
import { isIsolationProfile, resolveRouterIsolationProfile } from '@/lib/auto-drop';
import db from '@/lib/db';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

async function getUsersWithUnpaidInvoices(ownerId = null) {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const ownerFilter = ownerId ? { ownerId } : {};

    const [customers, paidInvoices] = await Promise.all([
        db.customer.findMany({
            where: ownerFilter,
            select: { username: true, name: true, ownerId: true }
        }),
        db.payment.findMany({
            where: {
                ...ownerFilter,
                month: currentMonth,
                year: currentYear,
                status: { in: ['completed', 'paid'] }
            },
            select: { username: true }
        })
    ]);

    const paidUsernames = new Set(paidInvoices.map(p => p.username));

    return customers
        .filter(c => !paidUsernames.has(c.username))
        .map(c => ({
            username: c.username,
            name: c.name,
            ownerId: c.ownerId
        }));
}

function getTargetConnectionsForUser(currentUser, config) {
    const connections = config.connections || [];
    if (currentUser.role === 'admin') {
        // Jangan pernah jatuh ke router milik tenant lain apabila admin belum mengatur router sendiri
        return connections.filter(c => c.ownerId === currentUser.id);
    }
    if (currentUser.role === 'superadmin') {
        if (config.activeConnectionId) {
            const active = connections.find(c => c.id === config.activeConnectionId);
            if (active) return [active];
        }
        return connections.length > 0 ? [connections[0]] : [];
    }
    return [];
}

export async function GET(request) {
    try {
        const currentUser = await getUserFromRequest(request);
        if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) {
            return unauthorizedResponse();
        }

        const ownerId = currentUser.role === 'admin' ? currentUser.id : null;
        const { getConfig } = await import('@/lib/config');
        const config = await getConfig();
        const targetConnections = getTargetConnectionsForUser(currentUser, config);

        const unpaidUsersList = await getUsersWithUnpaidInvoices(ownerId);
        const unpaidUserMap = new Map(unpaidUsersList.map(u => [u.username, u]));

        const droppedUsers = [];
        const usersToDrop = [];
        const seenDropped = new Set();
        const seenToDrop = new Set();

        for (const conn of targetConnections) {
            try {
                const client = await getMikrotikClient(conn.id);
                const secrets = await client.write('/ppp/secret/print');

                for (const secret of secrets) {
                    const isDropped = isIsolationProfile(secret.profile) || secret.disabled === 'true' || secret.disabled === true;

                    if (isDropped) {
                        if (seenDropped.has(secret.name)) continue;
                        seenDropped.add(secret.name);

                        let originalProfile = secret.profile && !isIsolationProfile(secret.profile) ? secret.profile : 'Unknown';
                        const match = secret.comment ? secret.comment.match(/OLD:([^\s]+)/) : null;
                        if (match) {
                            originalProfile = match[1];
                        }

                        droppedUsers.push({
                            username: secret.name,
                            originalProfile: originalProfile,
                            comment: secret.comment,
                            id: secret['.id'],
                            routerId: conn.id,
                            routerName: conn.name
                        });
                    } else {
                        const dbUser = unpaidUserMap.get(secret.name);
                        if (dbUser && !seenToDrop.has(secret.name)) {
                            seenToDrop.add(secret.name);
                            usersToDrop.push({
                                username: secret.name,
                                name: dbUser.name || secret.name,
                                currentProfile: secret.profile,
                                comment: secret.comment || '',
                                id: secret['.id'],
                                routerId: conn.id,
                                routerName: conn.name
                            });
                        }
                    }
                }
            } catch (routerErr) {
                console.error(`Router ${conn.name} error in /api/drop-users GET:`, routerErr.message);
            }
        }

        return NextResponse.json({
            usersToDrop,
            droppedUsers
        });

    } catch (error) {
        console.error('Failed to fetch drop users:', error);
        return NextResponse.json({ error: 'Gagal memuat daftar isolir' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const currentUser = await getUserFromRequest(request);
        if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) {
            return unauthorizedResponse();
        }

        const body = await request.json();
        const { action, users } = body;

        if (!users || !Array.isArray(users) || users.length === 0) {
            return NextResponse.json({ error: 'Pilih minimal satu user.' }, { status: 400 });
        }

        const { getConfig, resolveAuthorizedRouterId } = await import('@/lib/config');
        const config = await getConfig();
        const ownerId = currentUser.role === 'admin' ? currentUser.id : null;

        const results = [];
        const errors = [];

        for (const user of users) {
            try {
                // Validasi kepemilikan routerId untuk setiap item sebelum eksekusi perintah MikroTik
                const connId = resolveAuthorizedRouterId(currentUser, user.routerId || null, config);
                if (!connId && currentUser.role !== 'superadmin') {
                    throw new Error('Router tidak ditemukan atau bukan milik akun Anda');
                }

                if (action === 'drop') {
                    const client = await getMikrotikClient(connId);

                    const profiles = await client.write('/ppp/profile/print').catch(() => []);
                    const dropProfileName = resolveRouterIsolationProfile(profiles);

                    const existingComment = user.comment || '';
                    const updatedComment = (!existingComment.includes('OLD:') && user.currentProfile && !isIsolationProfile(user.currentProfile))
                        ? `${existingComment} OLD:${user.currentProfile}`.trim()
                        : existingComment;

                    const setParams = [
                        `=.id=${user.id}`,
                        `=profile=${dropProfileName}`
                    ];
                    if (updatedComment) {
                        setParams.push(`=comment=${updatedComment}`);
                    }

                    await client.write('/ppp/secret/set', setParams);

                    const activeConnections = await client.write('/ppp/active/print', [
                        `?name=${user.username}`
                    ]);

                    for (const conn of activeConnections) {
                        await client.write('/ppp/active/remove', [
                            `=.id=${conn['.id']}`
                        ]);
                    }

                    results.push(user.username);

                } else if (action === 'restore') {
                    const result = await restoreUserConnection(user.username, ownerId, connId);
                    if (result.success) {
                        results.push(user.username);
                    } else {
                        throw new Error(result.error || 'Failed to restore');
                    }
                }
            } catch (err) {
                console.error(`Error processing ${user.username}:`, err);
                errors.push({ username: user.username, error: err.message === 'FORBIDDEN_ROUTER' ? 'Akses router ditolak' : err.message });
            }
        }

        return NextResponse.json({
            success: true,
            results,
            errors
        });

    } catch (error) {
        console.error('API Error:', error);
        return NextResponse.json({ error: 'Gagal memproses aksi isolir' }, { status: 500 });
    }
}
