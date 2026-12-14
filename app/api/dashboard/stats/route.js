import { NextResponse } from 'next/server';
import { summarizePppoeStatus } from '@/lib/customer-status';
import { getMikrotikClient, getSharedRouterCache, setSharedRouterCache } from '@/lib/mikrotik';
import { getUserFromRequest } from '@/lib/api-auth';
import db from '@/lib/db';
import os from 'os';

const SECRET_CACHE_TTL_MS = 300000; // 5 minutes for secrets & identity
const ACTIVE_CACHE_TTL_MS = 25000;  // 25 seconds for active sessions & router resources
const HW_CACHE_TTL_MS = 15000;      // 15 seconds for active router interfaces/health
const revalidatingDashRouters = new Set();

async function refreshDashboardRouter(conn, cached, needIdentity, needResource, needSecrets, needActive) {
    const nowMs = Date.now();
    const client = await getMikrotikClient(conn.id);
    const tasks = [
        needIdentity
            ? client.write('/system/identity/print').then(r => r[0]?.name || 'Unknown')
            : Promise.resolve(cached?.identity || 'Unknown'),
        needResource
            ? client.write('/system/resource/print').then(r => r[0] || {})
            : Promise.resolve(cached?.resource || {}),
        needSecrets
            ? client.write('/ppp/secret/print', ['.proplist=.id,name,password,profile,service,comment,disabled,remote-address,last-logged-out'])
            : Promise.resolve(cached?.secrets || []),
        needActive
            ? client.write('/ppp/active/print', ['.proplist=.id,name,service,caller-id,address,uptime'])
            : Promise.resolve(cached?.active || [])
    ];

    const [identity, resInfo, allSecrets, activeConnections] = await Promise.race([
        Promise.all(tasks),
        new Promise((_, rej) => setTimeout(() => rej(new Error('Router Query Timeout')), 3500))
    ]);

    setSharedRouterCache(conn.id, {
        identity,
        identityTimestamp: needIdentity ? nowMs : (cached?.identityTimestamp || nowMs),
        resource: resInfo,
        resourceTimestamp: needResource ? nowMs : (cached?.resourceTimestamp || nowMs),
        secrets: allSecrets,
        timestamp: needSecrets ? nowMs : (cached?.timestamp || nowMs),
        active: activeConnections,
        activeTimestamp: needActive ? nowMs : (cached?.activeTimestamp || nowMs)
    });

    return {
        online: true,
        identity: identity || 'Unknown',
        resource: resInfo || {},
        secrets: allSecrets || [],
        active: activeConnections || []
    };
}

let lastCpuSnapshot = os.cpus();
let lastCpuCalc = { serverCpuLoad: 0, serverCpus: lastCpuSnapshot.map(() => 0), timestamp: Date.now() };

function getServerCpuMetrics() {
    const now = Date.now();
    const currentCpus = os.cpus();
    if (now - lastCpuCalc.timestamp < 250 && lastCpuCalc.serverCpus.length === currentCpus.length) {
        return lastCpuCalc;
    }

    let totalIdle = 0, totalTick = 0;
    const serverCpus = [];
    for (let i = 0; i < currentCpus.length; i++) {
        const cpu1 = lastCpuSnapshot[i] || currentCpus[i];
        const cpu2 = currentCpus[i];

        const idle = cpu2.times.idle - cpu1.times.idle;
        let tick = 0;
        for (const type in cpu1.times) {
            tick += cpu2.times[type] - cpu1.times[type];
        }

        const coreLoad = tick > 0 ? Math.round(((tick - idle) / tick) * 100) : (lastCpuCalc.serverCpus[i] || 0);
        serverCpus.push(coreLoad);

        totalIdle += idle;
        totalTick += tick;
    }

    const serverCpuLoad = totalTick > 0
        ? Math.round(((totalTick - totalIdle) / totalTick) * 100)
        : lastCpuCalc.serverCpuLoad;

    lastCpuSnapshot = currentCpus;
    lastCpuCalc = { serverCpuLoad, serverCpus, timestamp: now };
    return lastCpuCalc;
}

// Hasil status pelanggan disimpan sebentar per akun, agar dashboard, widget, halaman PPPoE &
// daftar pelanggan yang dibuka bersamaan memakai SATU hasil hitung yang sama.
const STATUS_TTL_MS = 5000;
const statusCache = new Map(); // userId -> { at, body }

export async function GET(request) {
    try {
        const currentUser = await getUserFromRequest(request);
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // ?only=status -> hanya Total/Online/Offline (ringan; dipakai halaman PPPoE, daftar pelanggan & widget)
        const onlyStatus = new URL(request.url).searchParams.get('only') === 'status';
        if (onlyStatus) {
            const hit = statusCache.get(currentUser.id);
            if (hit && Date.now() - hit.at < STATUS_TTL_MS) return NextResponse.json(hit.body);
        }

        const { getConfig, getUserConnectionId } = await import('@/lib/config');
        const config = await getConfig();
        const connectionId = getUserConnectionId(currentUser, config);

        let effectiveConnectionId = connectionId;
        if (!effectiveConnectionId && currentUser.ownerId) {
            const ownerConn = config.connections?.find(c => c.ownerId === currentUser.ownerId);
            if (ownerConn) effectiveConnectionId = ownerConn.id;
        }

        if (!effectiveConnectionId && currentUser.role === 'superadmin' && config.connections?.length > 0) {
            effectiveConnectionId = config.connections[0].id;
        }

        const { serverCpuLoad, serverCpus } = getServerCpuMetrics();
        const serverMemoryTotal = os.totalmem();
        const serverMemoryFree = os.freemem();
        const serverMemoryUsed = serverMemoryTotal - serverMemoryFree;

        const allConnections = config.connections || [];
        let targetConnections = [];

        if (currentUser.role === 'superadmin') {
            targetConnections = allConnections;
        } else {
            const ownerId = currentUser.role === 'admin' ? currentUser.id : currentUser.ownerId;
            targetConnections = allConnections.filter(c => c.ownerId === ownerId);
        }

        // Deduplicate by host:port so duplicate router entries don't query the same MikroTik twice
        const hostPortDataPromises = new Map();

        const getRouterCombinedData = (conn) => {
            const hpKey = `${conn.host}:${conn.port || 8728}`;
            if (hostPortDataPromises.has(hpKey)) {
                return hostPortDataPromises.get(hpKey);
            }

            const p = (async () => {
                const nowMs = Date.now();
                const cached = getSharedRouterCache(conn.id);

                let identity = cached?.identity;
                let resInfo = cached?.resource;
                let allSecrets = cached?.secrets;
                let activeConnections = cached?.active;

                const needIdentity = !identity || (nowMs - (cached?.identityTimestamp || 0) > SECRET_CACHE_TTL_MS);
                const needResource = !resInfo || (nowMs - (cached?.resourceTimestamp || 0) > ACTIVE_CACHE_TTL_MS);
                const needSecrets = !Array.isArray(allSecrets) || allSecrets.length === 0 || (nowMs - (cached?.timestamp || 0) > SECRET_CACHE_TTL_MS);
                const needActive = !Array.isArray(activeConnections) || (nowMs - (cached?.activeTimestamp || cached?.timestamp || 0) > ACTIVE_CACHE_TTL_MS);

                if (identity && resInfo && Array.isArray(allSecrets) && allSecrets.length > 0 && Array.isArray(activeConnections)) {
                    if ((needIdentity || needResource || needSecrets || needActive) && !revalidatingDashRouters.has(hpKey)) {
                        revalidatingDashRouters.add(hpKey);
                        refreshDashboardRouter(conn, cached, needIdentity, needResource, needSecrets, needActive)
                            .catch(() => {})
                            .finally(() => revalidatingDashRouters.delete(hpKey));
                    }
                    return {
                        online: true,
                        identity: identity || 'Unknown',
                        resource: resInfo || {},
                        secrets: allSecrets || [],
                        active: activeConnections || []
                    };
                }

                return await refreshDashboardRouter(conn, cached, true, true, true, true);
            })().catch((err) => {
                const stale = getSharedRouterCache(conn.id);
                if (stale?.secrets) {
                    return {
                        online: true,
                        identity: stale.identity || conn.name || 'Unknown',
                        resource: stale.resource || {},
                        secrets: stale.secrets || [],
                        active: stale.active || []
                    };
                }
                return {
                    online: false,
                    error: err.message
                };
            });

            hostPortDataPromises.set(hpKey, p);
            return p;
        };

        const combinedResults = await Promise.all(targetConnections.map(async (conn) => {
            const data = await getRouterCombinedData(conn);
            return { conn, data };
        }));

        const routerStats = combinedResults.map(({ conn, data }) => {
            if (!data.online) {
                return {
                    id: conn.id,
                    name: conn.name,
                    host: conn.host,
                    ownerId: conn.ownerId,
                    status: 'offline'
                };
            }
            const res = data.resource || {};
            return {
                id: conn.id,
                name: conn.name,
                host: conn.host,
                ownerId: conn.ownerId,
                identity: data.identity,
                status: 'online',
                cpuLoad: parseInt(res['cpu-load'] || 0),
                memoryUsed: parseInt(res['total-memory'] || 0) - parseInt(res['free-memory'] || 0),
                memoryTotal: parseInt(res['total-memory'] || 0)
            };
        });

        if (!effectiveConnectionId) {
            return NextResponse.json({
                pppoeActive: 0,
                pppoeOffline: 0,
                cpuLoad: 0,
                memoryUsed: 0,
                memoryTotal: 0,
                uptime: 'N/A',
                temperature: null,
                voltage: null,
                interfaces: [],
                adminCount: 0,
                totalCustomers: 0,
                systemUserCount: 0,
                serverCpuLoad,
                serverCpus,
                serverMemoryUsed,
                serverMemoryTotal,
                routers: routerStats
            });
        }

        let myActiveCount = 0;
        let pppoeOffline = 0;
        let cpuLoad = 0;
        let memoryUsed = 0;
        let memoryTotal = 0;
        let temperature = null;
        let voltage = null;
        let interfaceStats = [];
        let adminCount = 0;
        let totalCustomers = 0;
        let systemUserCount = 0;

        let allowedUsernames = null;
        if (currentUser.role !== 'superadmin') {
            let filterWhere = {};
            if (currentUser.role === 'admin' || currentUser.role === 'manager') {
                filterWhere = { ownerId: currentUser.id };
                if (currentUser.role === 'manager' && currentUser.ownerId) {
                    filterWhere = { ownerId: currentUser.ownerId };
                }
            } else if (['agent', 'partner', 'technician', 'staff', 'editor'].includes(currentUser.role)) {
                filterWhere = {
                    OR: [{ agentId: currentUser.id }, { technicianId: currentUser.id }]
                };
                if (currentUser.ownerId) {
                    filterWhere = { AND: [{ ownerId: currentUser.ownerId }, filterWhere] };
                }
            } else {
                filterWhere = { ownerId: 'impossible_id' };
            }

            allowedUsernames = new Set();
            if (Object.keys(filterWhere).length > 0 || (filterWhere.AND && filterWhere.AND.length > 0)) {
                const dbCustomers = await db.customer.findMany({
                    where: filterWhere,
                    select: { username: true }
                });
                dbCustomers.forEach(c => allowedUsernames.add(c.username));
            }
        }

        // Satu rumus untuk semua layar (lihat lib/customer-status.js).
        // Admin/manager: semua akun PPPoE di router miliknya (sama dengan halaman PPPoE).
        // Teknisi/staf: hanya pelanggan yang ditanganinya.
        const scopeNames = (currentUser.role === 'superadmin' || currentUser.role === 'admin' || currentUser.role === 'manager')
            ? null
            : new Set([...(allowedUsernames || [])].map((n) => String(n).toLowerCase()));
        const pppoeStatus = summarizePppoeStatus(combinedResults, scopeNames);
        myActiveCount = pppoeStatus.online;
        pppoeOffline = pppoeStatus.offline;

        const buildStatusBody = async () => {
            if (pppoeStatus.reachableRouters > 0) {
                return { totalCustomers: pppoeStatus.total, pppoeActive: pppoeStatus.online, pppoeOffline: pppoeStatus.offline, routersReachable: true, updatedAt: new Date().toISOString() };
            }
            const dbTotal = currentUser.role === 'superadmin' ? await db.customer.count() : (allowedUsernames ? allowedUsernames.size : 0);
            return { totalCustomers: dbTotal, pppoeActive: 0, pppoeOffline: dbTotal, routersReachable: false, updatedAt: new Date().toISOString() };
        };
        if (onlyStatus) {
            const body = await buildStatusBody();
            statusCache.set(currentUser.id, { at: Date.now(), body });
            return NextResponse.json(body);
        }

        // --- Hardware stats for effective router (cached for 10s across cluster) ---
        try {
            const nowMs = Date.now();
            const hwCacheKey = `hw_${effectiveConnectionId}`;
            const cachedHw = getSharedRouterCache(hwCacheKey);

            if (cachedHw && (nowMs - (cachedHw.timestamp || 0) < HW_CACHE_TTL_MS)) {
                cpuLoad = cachedHw.cpuLoad || 0;
                memoryUsed = cachedHw.memoryUsed || 0;
                memoryTotal = cachedHw.memoryTotal || 0;
                temperature = cachedHw.temperature ?? null;
                voltage = cachedHw.voltage ?? null;
                interfaceStats = cachedHw.interfaceStats || [];
            } else {
                const client = await getMikrotikClient(effectiveConnectionId);
                const [resources, ifaces] = await Promise.all([
                    client.write('/system/resource/print'),
                    client.write('/interface/print', ['=stats'])
                ]);
                const resource = resources[0] || {};
                cpuLoad = parseInt(resource['cpu-load'] || 0);
                memoryUsed = parseInt(resource['total-memory'] || 0) - parseInt(resource['free-memory'] || 0);
                memoryTotal = parseInt(resource['total-memory'] || 0);

                try {
                    const health = await client.write('/system/health/print');
                    const tempItem = health.find(h => h.name === 'temperature' || h.name === 'cpu-temperature' || h.name === 'board-temperature');
                    const voltageItem = health.find(h => h.name === 'voltage' || h.name === 'monitor-voltage');
                    if (tempItem) temperature = parseInt(tempItem.value);
                    if (voltageItem) voltage = parseFloat(voltageItem.value);
                } catch (e) {}

                interfaceStats = ifaces
                    .filter(iface => {
                        const name = iface.name || '';
                        return !name.startsWith('pppoe-out') && !name.startsWith('<pppoe-');
                    })
                    .map(iface => ({
                        name: iface.name,
                        type: iface.type,
                        running: iface.running === 'true',
                        txRate: parseInt(iface['tx-bits-per-second'] || 0),
                        rxRate: parseInt(iface['rx-bits-per-second'] || 0)
                    }));

                setSharedRouterCache(hwCacheKey, {
                    timestamp: nowMs,
                    cpuLoad,
                    memoryUsed,
                    memoryTotal,
                    temperature,
                    voltage,
                    interfaceStats
                });
            }
        } catch (routerErr) {
            console.error('Active router connection failed:', routerErr.message);
        }

        if (currentUser.role === 'superadmin') {
            const [ac, tc, sc] = await Promise.all([
                db.user.count({ where: { role: 'admin' } }),
                db.customer.count(),
                db.user.count({ where: { role: { notIn: ['superadmin', 'admin', 'customer'] } } })
            ]);
            adminCount = ac;
            totalCustomers = tc;
            systemUserCount = sc;
        } else if (['agent', 'partner', 'technician', 'staff', 'editor'].includes(currentUser.role)) {
            totalCustomers = allowedUsernames ? allowedUsernames.size : 0;
            if (currentUser.ownerId) {
                systemUserCount = await db.user.count({ where: { ownerId: currentUser.ownerId } });
            }
        } else {
            const ownerId = currentUser.role === 'manager' ? currentUser.ownerId : currentUser.id;
            if (ownerId) {
                [systemUserCount, totalCustomers] = await Promise.all([
                    db.user.count({ where: { ownerId: ownerId } }),
                    db.customer.count({ where: { ownerId: ownerId } })
                ]);
            }
        }

        // Total = Online + Offline (akun PPPoE di router). Jika tidak ada router terjangkau, pakai jumlah di database.
        const registeredCustomers = totalCustomers; // jumlah pelanggan terdaftar di database
        if (pppoeStatus.reachableRouters > 0) totalCustomers = pppoeStatus.total;
        else { myActiveCount = 0; pppoeOffline = totalCustomers; }
        statusCache.set(currentUser.id, {
            at: Date.now(),
            body: { totalCustomers, pppoeActive: myActiveCount, pppoeOffline, routersReachable: pppoeStatus.reachableRouters > 0, updatedAt: new Date().toISOString() },
        });
        if (statusCache.size > 2000) statusCache.clear();

        return NextResponse.json({
            pppoeActive: myActiveCount,
            pppoeOffline: pppoeOffline,
            pppoeTotal: pppoeStatus.total,
            registeredCustomers,
            cpuLoad,
            memoryUsed,
            memoryTotal,
            temperature,
            voltage,
            interfaces: interfaceStats,
            adminCount,
            totalCustomers,
            systemUserCount,
            serverCpuLoad,
            serverCpus,
            serverMemoryUsed,
            serverMemoryTotal,
            routers: routerStats
        });
    } catch (error) {
        console.error('Dashboard stats error:', error);
        return NextResponse.json({
            error: error.message,
            pppoeActive: 0,
            pppoeOffline: 0,
            cpuLoad: 0,
            serverCpus: [],
            memoryUsed: 0,
            memoryTotal: 0,
            temperature: null,
            interfaces: [],
            systemUserCount: 0,
            routers: []
        }, { status: 500 });
    }
}
