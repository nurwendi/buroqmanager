import { NextResponse } from 'next/server';
import { getMikrotikClient, getSharedRouterCache, setSharedRouterCache } from '@/lib/mikrotik';
import { getUserFromRequest } from '@/lib/api-auth';
import { getConfig } from '@/lib/config';

const ACTIVE_CACHE_TTL_MS = 25000; // 25 seconds fresh cache across PM2 cluster workers
const revalidatingActiveRouters = new Set();

async function refreshRouterActive(conn) {
    const nowMs = Date.now();
    const client = await getMikrotikClient(conn.id);
    const activeConnections = await Promise.race([
        client.write('/ppp/active/print', [
            '.proplist=.id,name,service,caller-id,address,uptime,encoding,session-id'
        ]),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Mikrotik Connection Timeout')), 3200))
    ]);

    setSharedRouterCache(conn.id, {
        active: activeConnections,
        activeTimestamp: nowMs,
        activeEnriched: activeConnections,
        activeEnrichedTimestamp: nowMs
    });

    return activeConnections;
}

export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const config = await getConfig();

        // 1. Resolve Connections to Scan
        let targetOwnerId = user.ownerId;
        if (user.role === 'admin') targetOwnerId = user.id;

        const targetConnections = (config.connections || []).filter(c => c.ownerId === targetOwnerId);

        let connectionsToScan = [];
        if (user.role === 'superadmin') {
            connectionsToScan = config.connections || [];
        } else if (targetConnections.length > 0) {
            connectionsToScan = targetConnections;
        }

        if (connectionsToScan.length === 0 && user.role !== 'superadmin') {
            return NextResponse.json([]);
        }

        // 2. Determine Authorized Usernames
        let allowedUsernames = null;
        if (user.role !== 'superadmin') {
            const db = (await import('@/lib/db')).default;
            let filterWhere = {};

            if (user.role === 'admin' || user.role === 'manager') {
                filterWhere = { ownerId: targetOwnerId };
            } else if (['agent', 'partner', 'technician', 'staff', 'editor'].includes(user.role)) {
                if (user.role === 'technician') {
                    filterWhere = { technicianId: user.id, ownerId: user.ownerId };
                } else {
                    filterWhere = { agentId: user.id, ownerId: user.ownerId };
                }
            } else {
                filterWhere = { ownerId: 'impossible_id' };
            }

            const myCustomers = await db.customer.findMany({
                where: filterWhere,
                select: { username: true }
            });
            allowedUsernames = new Set(myCustomers.map(c => c.username.toLowerCase()));
        }

        // 3. Scan All Routers in Parallel (with host:port deduplication & shared cache)
        const hostPortPromises = new Map();

        const scanRouterActive = (conn) => {
            const hpKey = `${conn.host}:${conn.port || 8728}`;
            if (hostPortPromises.has(hpKey)) {
                return hostPortPromises.get(hpKey);
            }

            const p = (async () => {
                const nowMs = Date.now();
                const cached = getSharedRouterCache(conn.id);
                const cachedList = cached?.activeEnriched || cached?.active;
                const cachedTime = cached?.activeEnrichedTimestamp || cached?.activeTimestamp || 0;

                if (cachedList) {
                    if (nowMs - cachedTime >= ACTIVE_CACHE_TTL_MS && !revalidatingActiveRouters.has(hpKey)) {
                        revalidatingActiveRouters.add(hpKey);
                        refreshRouterActive(conn)
                            .catch(() => {})
                            .finally(() => revalidatingActiveRouters.delete(hpKey));
                    }
                    return cachedList;
                }

                return await refreshRouterActive(conn);
            })();

            hostPortPromises.set(hpKey, p);
            return p;
        };

        const results = await Promise.all(connectionsToScan.map(async (conn) => {
            try {
                const enrichedList = await scanRouterActive(conn);
                return enrichedList.reduce((acc, pppConn) => {
                    if (allowedUsernames !== null && pppConn.name && !allowedUsernames.has(pppConn.name.toLowerCase())) {
                        return acc;
                    }
                    acc.push({
                        ...pppConn,
                        routerId: conn.id,
                        routerName: conn.name
                    });
                    return acc;
                }, []);
            } catch (err) {
                console.error(`Router ${conn.id} scan failed:`, err.message);
                const stale = getSharedRouterCache(conn.id);
                const fallbackList = stale?.activeEnriched || stale?.active || [];
                return fallbackList.reduce((acc, pppConn) => {
                    if (allowedUsernames !== null && pppConn.name && !allowedUsernames.has(pppConn.name.toLowerCase())) {
                        return acc;
                    }
                    acc.push({
                        ...pppConn,
                        routerId: conn.id,
                        routerName: conn.name
                    });
                    return acc;
                }, []);
            }
        }));

        const allActiveConnections = results.flat();
        return NextResponse.json(allActiveConnections);
    } catch (error) {
        console.error('Error fetching active connections:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
