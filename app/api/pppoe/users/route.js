import { NextResponse } from 'next/server';
import { getMikrotikClient, getSharedRouterCache, clearSharedRouterCache } from '@/lib/mikrotik';
import { getUserFromRequest } from '@/lib/api-auth';
import db from '@/lib/db';
import { getConfig, resolveAuthorizedRouterId } from '@/lib/config';
import { tenantOwnerId } from '@/lib/permissions';
import { refreshRouter } from '@/lib/router-poller';

const SECRET_CACHE_TTL_MS = 300000; // 5 minutes cache for PPPoE secrets across all PM2 workers
const ACTIVE_CACHE_TTL_MS = 25000;  // 25 seconds cache for active sessions
const revalidatingUserRouters = new Set();

const ALLOWED_STAFF_ROLES = ['superadmin', 'admin', 'manager', 'editor', 'staff', 'agent', 'partner', 'technician'];
const CAN_SEE_PPPOE_SECRET_ROLES = ['superadmin', 'admin', 'manager', 'technician'];

export const dynamic = 'force-dynamic';

// Pengambilan data router dipusatkan di lib/router-poller.js (dipakai juga dashboard & penjadwal)
async function refreshRouterUsersAndActive(conn, cached, needSecrets, needActive) {
    const data = await refreshRouter(conn, cached, false, false, needSecrets, needActive);
    return { routerUsers: data.secrets, activeConnections: data.active };
}

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const page = Math.max(1, parseInt(searchParams.get('page')) || 1);
        const limitParam = searchParams.get('limit');
        const limit = (limitParam === 'All' || !limitParam) ? null : Math.max(1, parseInt(limitParam) || 50);
        const search = (searchParams.get('search') || '').toLowerCase();
        const status = searchParams.get('status') || 'all';
        const forceRefresh = searchParams.get('refresh') === 'true';

        const user = await getUserFromRequest(request);
        if (!user) {
            return NextResponse.json({ error: "Sesi Anda berakhir. Silakan login kembali." }, { status: 401 });
        }
        if (!ALLOWED_STAFF_ROLES.includes(user.role)) {
            return NextResponse.json({ error: "Anda tidak punya izin untuk melakukan ini." }, { status: 403 });
        }

        const config = await getConfig();
        const canSeeSecret = CAN_SEE_PPPOE_SECRET_ROLES.includes(user.role);

        let connections = config.connections || [];

        if (user.role !== 'superadmin') {
            const ownerId = tenantOwnerId(user);
            if (ownerId) {
                connections = connections.filter(c => c.ownerId === ownerId);
            } else {
                connections = [];
            }
        }

        let allUsers = [];

        const ownerIds = [...new Set(connections.map(c => c.ownerId).filter(id => id))];
        const owners = await db.user.findMany({
            where: { id: { in: ownerIds } },
            select: { id: true, username: true, fullName: true }
        });

        const ownerMap = {};
        owners.forEach(o => {
            ownerMap[o.id] = o.username || o.fullName || 'Unknown';
        });

        const hostPortPromises = new Map();

        const fetchRouterData = (conn) => {
            const hpKey = `${conn.host}:${conn.port || 8728}`;
            if (!forceRefresh && hostPortPromises.has(hpKey)) {
                return hostPortPromises.get(hpKey);
            }

            const p = (async () => {
                const nowMs = Date.now();
                const cached = !forceRefresh ? getSharedRouterCache(conn.id) : null;
                const routerUsers = cached?.secrets;
                const activeConnections = cached?.active;

                const needSecrets = !Array.isArray(routerUsers) || routerUsers.length === 0 || (nowMs - (cached?.timestamp || 0) > SECRET_CACHE_TTL_MS);
                const needActive = !Array.isArray(activeConnections) || (nowMs - (cached?.activeTimestamp || cached?.timestamp || 0) > ACTIVE_CACHE_TTL_MS);

                if (!forceRefresh && Array.isArray(routerUsers) && routerUsers.length > 0 && Array.isArray(activeConnections)) {
                    if ((needSecrets || needActive) && !revalidatingUserRouters.has(hpKey)) {
                        revalidatingUserRouters.add(hpKey);
                        refreshRouterUsersAndActive(conn, cached, needSecrets, needActive)
                            .catch(() => {})
                            .finally(() => revalidatingUserRouters.delete(hpKey));
                    }
                    return { routerUsers, activeConnections };
                }

                return await refreshRouterUsersAndActive(conn, cached, true, true);
            })();

            hostPortPromises.set(hpKey, p);
            return p;
        };

        const promises = connections.map(async (conn) => {
            try {
                const { routerUsers, activeConnections } = await fetchRouterData(conn);

                const activeMap = {};
                if (Array.isArray(activeConnections)) {
                    for (let i = 0; i < activeConnections.length; i++) {
                        const a = activeConnections[i];
                        if (a.name) activeMap[a.name] = a;
                    }
                }

                return routerUsers.map(u => {
                    const act = activeMap[u.name];
                    return {
                        '.id': u['.id'],
                        name: u.name,
                        password: canSeeSecret ? u.password : (u.password ? '******' : ''),
                        profile: u.profile,
                        service: u.service,
                        comment: u.comment,
                        disabled: u.disabled,
                        'remote-address': u['remote-address'],
                        'last-logged-out': u['last-logged-out'],
                        _sourceRouterId: conn.id,
                        _sourceRouterName: conn.name || conn.host,
                        _ownerId: conn.ownerId,
                        _ownerName: ownerMap[conn.ownerId] || conn.ownerId || '-',
                        id: `${conn.id}_${u['.id']}`,
                        _rawUsername: u.name,
                        _active: !!act,
                        _activeData: act ? {
                            '.id': act['.id'],
                            name: act.name,
                            address: act.address,
                            uptime: act.uptime,
                            'caller-id': act['caller-id'],
                            service: act.service
                        } : null
                    };
                });
            } catch (err) {
                console.error(`Failed to fetch users from router ${conn.name || conn.id}:`, err.message);
                const stale = getSharedRouterCache(conn.id);
                if (stale?.secrets) {
                    const activeMap = {};
                    (stale.active || []).forEach(a => { if (a.name) activeMap[a.name] = a; });
                    return stale.secrets.map(u => ({
                        '.id': u['.id'],
                        name: u.name,
                        password: canSeeSecret ? u.password : (u.password ? '******' : ''),
                        profile: u.profile,
                        service: u.service,
                        comment: u.comment,
                        disabled: u.disabled,
                        _sourceRouterId: conn.id,
                        _sourceRouterName: conn.name || conn.host,
                        _ownerId: conn.ownerId,
                        _ownerName: ownerMap[conn.ownerId] || conn.ownerId || '-',
                        id: `${conn.id}_${u['.id']}`,
                        _rawUsername: u.name,
                        _active: !!activeMap[u.name],
                        _activeData: activeMap[u.name] || null
                    }));
                }

                return [{
                    '.id': `error_${conn.id}`,
                    name: `⚠️ GAGAL KONEKSI: ${conn.name || conn.id}`,
                    service: 'any',
                    profile: 'error',
                    comment: 'Router Offline / API Error',
                    disabled: "true",
                    _sourceRouterId: conn.id,
                    _sourceRouterName: conn.name || conn.id,
                    _ownerId: conn.ownerId,
                    _ownerName: ownerMap[conn.ownerId] || conn.ownerId || '-',
                    id: `${conn.id}_error`,
                    _rawUsername: `⚠️ GAGAL KONEKSI: ${conn.name || conn.id}`,
                    _active: false,
                    _activeData: null,
                    _isError: true
                }];
            }
        });

        const results = await Promise.all(promises);
        for (const users of results) {
            for (let i = 0; i < users.length; i++) {
                allUsers.push(users[i]);
            }
        }

        if (user.role !== 'superadmin' && user.role !== 'admin' && user.role !== 'manager') {
            try {
                let allowedUsernames = new Set();
                let filterWhere = {
                    OR: [
                        { agentId: user.id },
                        { technicianId: user.id }
                    ]
                };
                if (user.ownerId) {
                    filterWhere = {
                        AND: [
                            { ownerId: user.ownerId },
                            filterWhere
                        ]
                    };
                } else {
                    allUsers = [];
                    filterWhere = null;
                }

                if (filterWhere) {
                    const customers = await db.customer.findMany({
                        where: filterWhere,
                        select: { username: true }
                    });
                    customers.forEach(c => allowedUsernames.add(c.username));
                    allUsers = allUsers.filter(u => allowedUsernames.has(u.name));
                }
            } catch (e) {
                console.error('Error filtering users:', e);
                allUsers = [];
            }
        }

        if (search) {
            allUsers = allUsers.filter(u =>
                (u.name && u.name.toLowerCase().includes(search)) ||
                (u.comment && u.comment.toLowerCase().includes(search))
            );
        }

        if (status === 'online') {
            allUsers = allUsers.filter(u => u._active);
        } else if (status === 'offline') {
            allUsers = allUsers.filter(u => !u._active && !u._isError);
        } else if (status === 'isolir') {
            allUsers = allUsers.filter(u =>
                (u.profile && u.profile.toLowerCase().includes('isolir')) ||
                (u.comment && u.comment.toLowerCase().includes('isolir'))
            );
        }

        const totalUsers = allUsers.length;

        let paginatedUsers = allUsers;
        if (limit) {
            const startIndex = (page - 1) * limit;
            paginatedUsers = allUsers.slice(startIndex, startIndex + limit);
        }

        const { getAllMonthlyUsage } = await import('@/lib/usage-tracker');
        const allUsageData = await getAllMonthlyUsage();
        const currentMonth = new Date().toISOString().slice(0, 7);

        let usageMapLowerCase = null;
        const getLowerCaseUsage = (lowerName) => {
            if (!usageMapLowerCase) {
                usageMapLowerCase = {};
                const keys = Object.keys(allUsageData);
                for (let i = 0; i < keys.length; i++) {
                    const k = keys[i];
                    usageMapLowerCase[k.toLowerCase()] = allUsageData[k];
                }
            }
            return usageMapLowerCase[lowerName];
        };

        // Tagihan belum lunas per akun (status tagihan di daftar pelanggan)
        const unpaidByName = new Map();
        try {
            const names = paginatedUsers.map(u => u.name).filter(Boolean);
            if (names.length > 0) {
                const scopeOwner = user.role === 'superadmin' ? null : tenantOwnerId(user);
                const grouped = await db.payment.groupBy({
                    by: ['username'],
                    where: {
                        username: { in: names },
                        status: { in: ['pending', 'unpaid', 'failed', 'challenge', 'postponed'] },
                        ...(scopeOwner ? { ownerId: scopeOwner } : {}),
                    },
                    _count: { _all: true },
                    _sum: { amount: true },
                });
                for (const g of grouped) unpaidByName.set(g.username, { unpaidCount: g._count._all, unpaidAmount: Number(g._sum.amount || 0) });
            }
        } catch (e) {
            console.warn('[pppoe/users] unpaid summary failed:', e.message);
        }

        const usersWithUsage = paginatedUsers.map(u => {
            const userData = allUsageData[u.name] || (u.name ? getLowerCaseUsage(u.name.toLowerCase()) : null);
            let usage = { rx: 0, tx: 0 };

            if (userData && userData.month === currentMonth) {
                usage = {
                    rx: userData.accumulated_rx + userData.last_session_rx,
                    tx: userData.accumulated_tx + userData.last_session_tx
                };
            }
            const unpaid = unpaidByName.get(u.name) || { unpaidCount: 0, unpaidAmount: 0 };
            return { ...u, usage, ...unpaid };
        });

        return NextResponse.json({
            users: usersWithUsage,
            total: totalUsers,
            page,
            totalPages: limit ? Math.ceil(totalUsers / limit) : 1
        });
    } catch (error) {
        return NextResponse.json({ error: 'Gagal memuat akun PPPoE.' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: "Sesi Anda berakhir. Silakan login kembali." }, { status: 401 });

        if (!ALLOWED_STAFF_ROLES.includes(user.role)) {
            return NextResponse.json({ error: "Anda tidak punya izin untuk melakukan ini." }, { status: 403 });
        }

        const body = await request.json();
        const { name, password, profile, service = "pppoe", routerIds, comment, coordinates, technicianId, agentId } = body;

        if (!name || !password) {
            return NextResponse.json({ error: "Nama dan password wajib diisi." }, { status: 400 });
        }

        const userRole = user.role;
        const userId = user.id || '';
        const prefix = user.prefix || '';

        let finalUsername = name;
        if (userRole === 'partner' && prefix) {
            finalUsername = `${prefix}${name}`;
        }

        if (['partner', 'staff', 'agent', 'technician'].includes(userRole)) {
            const existingReg = await db.registration.findFirst({
                where: {
                    username: finalUsername,
                    status: 'pending'
                }
            });

            if (existingReg) {
                return NextResponse.json({ error: "Username sudah terdaftar atau sedang menunggu persetujuan." }, { status: 400 });
            }

            await db.registration.create({
                data: {
                    type: 'register',
                    status: 'pending',
                    username: finalUsername,
                    name: body.customerName,
                    address: body.customerAddress,
                    phone: body.customerPhone,
                    agentId: agentId || userId,
                    password: password,
                    profile: profile,
                    service: service,
                    comment: comment,
                    coordinates: coordinates,
                    technicianId: technicianId || (userRole === 'technician' ? userId : null),
                    routerIds: JSON.stringify(routerIds),
                    ownerId: user.ownerId
                }
            });

            try {
                const { sendNotification } = await import('@/lib/notifications-db');
                const ownerId = user.ownerId;
                if (ownerId) {
                    await sendNotification({
                        title: 'Pendaftaran Baru',
                        message: `Pelanggan ${body.customerName || finalUsername} telah didaftarkan oleh ${user.fullName || user.username} dan memerlukan verifikasi.`,
                        type: 'alert',
                        ownerId: ownerId,
                        extraData: { screen: 'PendingRegistrations', registration: String(finalUsername) }, // ketuk -> langsung ke formulir persetujuan
                        recipients: [{ userId: ownerId }]
                    });
                }
            } catch (notifError) {
                console.error('Failed to send registration notification:', notifError);
            }

            return NextResponse.json({
                success: true,
                message: "Registration submitted for approval. Please wait for admin confirmation."
            });
        }

        // Hanya superadmin, admin, manager, editor yang dapat langsung membuat akun di MikroTik
        if (!['superadmin', 'admin', 'manager', 'editor'].includes(userRole)) {
            return NextResponse.json({ error: "Anda tidak punya izin untuk melakukan ini." }, { status: 403 });
        }

        const config = await getConfig();
        let targetRouterIds = [];

        try {
            if (routerIds && Array.isArray(routerIds) && routerIds.length > 0) {
                for (const rId of routerIds) {
                    const authorizedId = resolveAuthorizedRouterId(user, rId, config);
                    if (authorizedId) targetRouterIds.push(authorizedId);
                }
            } else {
                const defaultRouterId = resolveAuthorizedRouterId(user, null, config);
                if (defaultRouterId) targetRouterIds.push(defaultRouterId);
            }
        } catch (authErr) {
            if (authErr.message === 'FORBIDDEN_ROUTER') {
                return NextResponse.json({ error: "Anda tidak memiliki akses ke router tersebut" }, { status: 403 });
            }
            throw authErr;
        }

        if (targetRouterIds.length === 0) {
            if (userRole === 'superadmin') {
                targetRouterIds = [null];
            } else {
                return NextResponse.json({ error: "Router belum dikonfigurasi untuk akun Anda" }, { status: 400 });
            }
        }

        const results = [];
        const errors = [];

        for (const routerId of targetRouterIds) {
            try {
                const client = await getMikrotikClient(routerId);
                const command = [
                    `=name=${name}`,
                    `=password=${password}`,
                ];

                if (profile) command.push(`=profile=${profile}`);
                if (service && service !== 'any') command.push(`=service=${service}`);
                if (comment) command.push(`=comment=${comment}`);

                try {
                    await client.write('/ppp/secret/add', command);
                    results.push({ routerId, success: true });
                } catch (addError) {
                    if (addError.errno === 'UNKNOWNREPLY' || addError.message?.includes('!empty')) {
                        results.push({ routerId, success: true });
                    } else {
                        throw addError;
                    }
                }
            } catch (err) {
                console.error(`Failed to add user to router ${routerId}:`, err);
                errors.push({ routerId, error: 'Gagal menambahkan ke router' });
            }
        }

        if (errors.length > 0 && results.length === 0) {
            return NextResponse.json({ error: "Gagal menambahkan akun ke router mana pun.", details: errors }, { status: 500 });
        }

        clearSharedRouterCache();

        return NextResponse.json({
            success: true,
            results,
            errors: errors.length > 0 ? errors : undefined
        });
    } catch (error) {
        return NextResponse.json({ error: 'Gagal memproses penambahan user PPPoE' }, { status: 500 });
    }
}
