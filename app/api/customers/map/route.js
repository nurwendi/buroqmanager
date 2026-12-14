import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { getMikrotikClient, getSharedRouterCache, setSharedRouterCache } from '@/lib/mikrotik';
import { getConfig } from '@/lib/config';
import db from '@/lib/db';
import { tenantOwnerId } from '@/lib/permissions';

const SECRET_CACHE_TTL_MS = 300000;
const ACTIVE_CACHE_TTL_MS = 20000;

export const dynamic = 'force-dynamic';

export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) {
            return unauthorizedResponse();
        }
        if (user.role === 'customer') {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        let where = {};
        if (user.role === 'admin') {
            where.ownerId = user.id;
        } else if (user.role === 'superadmin') {
            // No filter
        } else if (['agent', 'partner', 'technician', 'staff', 'editor'].includes(user.role)) {
            where.OR = [
                { agentId: user.id },
                { technicianId: user.id }
            ];
            if (user.ownerId) {
                where.ownerId = user.ownerId;
            }
        } else {
            if (user.ownerId) where.ownerId = user.ownerId;
        }

        where.coordinates = {
            not: null,
            contains: ','
        };

        const [withCoords, config, acsDevices] = await Promise.all([
            db.customer.findMany({
                where,
                select: {
                    id: true,
                    username: true,
                    customerId: true,
                    name: true,
                    phone: true,
                    address: true,
                    coordinates: true,
                    ownerId: true,
                    profile: {
                        select: {
                            name: true
                        }
                    },
                    agent: {
                        select: {
                            fullName: true,
                            username: true
                        }
                    },
                    technician: {
                        select: {
                            fullName: true,
                            username: true
                        }
                    }
                }
            }),
            getConfig(),
            db.acsDevice.findMany().catch(() => [])
        ]);

        // Resolve target routers for this user
        let connections = config.connections || [];
        if (user.role !== 'superadmin') {
            const ownerId = tenantOwnerId(user);
            connections = ownerId ? connections.filter(c => c.ownerId === ownerId) : [];
        }

        // Gather all MikroTik secrets + active sessions across routers (using shared cache & host:port deduplication)
        const hostPortPromises = new Map();
        const fetchRouterState = (conn) => {
            const hpKey = `${conn.host}:${conn.port || 8728}`;
            if (hostPortPromises.has(hpKey)) return hostPortPromises.get(hpKey);

            const p = (async () => {
                const nowMs = Date.now();
                const cached = getSharedRouterCache(conn.id);
                let secrets = cached?.secrets;
                let active = cached?.active;

                const needSecrets = !secrets || (nowMs - (cached?.timestamp || 0) > SECRET_CACHE_TTL_MS);
                const needActive = !active || (nowMs - (cached?.activeTimestamp || cached?.timestamp || 0) > ACTIVE_CACHE_TTL_MS);

                if (secrets && active) {
                    if (needSecrets || needActive) {
                        (async () => {
                            try {
                                const client = await getMikrotikClient(conn.id);
                                const [newSecrets, newActive] = await Promise.race([
                                    Promise.all([
                                        needSecrets
                                            ? client.write('/ppp/secret/print', ['.proplist=.id,name,profile,service,comment,disabled,remote-address,last-logged-out'])
                                            : Promise.resolve(secrets),
                                        needActive
                                            ? client.write('/ppp/active/print', ['.proplist=.id,name,service,caller-id,address,uptime'])
                                            : Promise.resolve(active)
                                    ]),
                                    new Promise((_, rej) => setTimeout(() => rej(new Error('Timeout')), 3500))
                                ]);
                                setSharedRouterCache(conn.id, {
                                    timestamp: needSecrets ? Date.now() : (cached?.timestamp || Date.now()),
                                    activeTimestamp: Date.now(),
                                    secrets: newSecrets,
                                    active: newActive
                                });
                            } catch {}
                        })();
                    }
                    return { conn, secrets: secrets || [], active: active || [] };
                }

                if (needSecrets || needActive) {
                    const client = await getMikrotikClient(conn.id);
                    const tasks = [
                        needSecrets
                            ? client.write('/ppp/secret/print', ['.proplist=.id,name,profile,service,comment,disabled,remote-address,last-logged-out'])
                            : Promise.resolve(secrets),
                        needActive
                            ? client.write('/ppp/active/print', ['.proplist=.id,name,service,caller-id,address,uptime'])
                            : Promise.resolve(active)
                    ];
                    [secrets, active] = await Promise.race([
                        Promise.all(tasks),
                        new Promise((_, rej) => setTimeout(() => rej(new Error('Timeout')), 3500))
                    ]);
                    setSharedRouterCache(conn.id, {
                        timestamp: needSecrets ? nowMs : (cached?.timestamp || nowMs),
                        activeTimestamp: nowMs,
                        secrets,
                        active
                    });
                }
                return { conn, secrets: secrets || [], active: active || [] };
            })().catch(() => {
                const stale = getSharedRouterCache(conn.id);
                return { conn, secrets: stale?.secrets || [], active: stale?.active || [] };
            });

            hostPortPromises.set(hpKey, p);
            return p;
        };

        const routerResults = await Promise.all(connections.map(conn => fetchRouterState(conn)));

        // Map username (lowercase) -> secret & active info
        const secretMap = new Map();
        const activeMap = new Map();

        for (const { conn, secrets, active } of routerResults) {
            for (const s of secrets) {
                if (!s.name) continue;
                const key = s.name.toLowerCase();
                if (!secretMap.has(key) || conn.ownerId) {
                    secretMap.set(key, {
                        ...s,
                        routerName: conn.name || conn.host
                    });
                }
            }
            for (const a of active) {
                if (!a.name) continue;
                const key = a.name.toLowerCase();
                activeMap.set(key, {
                    ...a,
                    routerName: conn.name || conn.host
                });
            }
        }

        // Map ACS devices by pppoeUsername (lowercase) and IP address
        const acsByUser = new Map();
        const acsByIp = new Map();
        for (const d of acsDevices) {
            if (d.pppoeUsername) {
                acsByUser.set(d.pppoeUsername.toLowerCase(), d);
            }
            if (d.ipAddress) {
                acsByIp.set(d.ipAddress.trim(), d);
            }
        }

        // Build enriched map customer list (only include customers that actually exist or are valid)
        const enriched = [];
        for (const c of withCoords) {
            if (!c.coordinates || !c.coordinates.includes(',')) continue;
            const uKey = (c.username || '').toLowerCase();
            const secret = secretMap.get(uKey);
            const active = activeMap.get(uKey);

            // Check if customer still exists in MikroTik secrets (if connections are configured)
            const existsInMikrotik = connections.length === 0 ? true : Boolean(secret || active);
            if (!existsInMikrotik) continue;

            const isOnline = Boolean(active);
            const profileName = secret?.profile || c.profile?.name || '-';
            const isDisabled = secret?.disabled === 'true' || secret?.disabled === true;
            const isIsolir = isDisabled ||
                profileName.toLowerCase().includes('isolir') ||
                (secret?.comment && secret.comment.toLowerCase().includes('isolir'));

            let statusColor = 'emerald';
            let statusText = 'Online';

            if (isIsolir) {
                statusColor = 'orange';
                statusText = isDisabled ? 'Nonaktif / Isolir' : 'Isolir';
            } else if (!isOnline) {
                statusColor = 'rose';
                statusText = 'Offline';
            }

            const ipAddress = active?.address || secret?.['remote-address'] || null;
            const acs = acsByUser.get(uKey) || (ipAddress ? acsByIp.get(ipAddress) : null);

            enriched.push({
                id: c.id,
                username: c.username,
                customerId: c.customerId || '-',
                name: c.name || c.username,
                phone: c.phone || '-',
                address: c.address || '-',
                coordinates: c.coordinates,
                profileName,
                routerName: active?.routerName || secret?.routerName || '-',
                isOnline,
                isIsolir,
                statusColor,
                statusText,
                ipAddress: ipAddress || '-',
                uptime: active?.uptime || '-',
                callerId: active?.['caller-id'] || '-',
                lastLoggedOut: secret?.['last-logged-out'] || '-',
                rx_power: acs?.rxPower || '-',
                ssid: acs?.ssid || '-',
                temperature: acs?.temperature || '-',
                ontModel: acs ? `${acs.manufacturer || ''} ${acs.model || ''}`.trim() : '-',
                staffName: c.technician?.fullName || c.agent?.fullName || c.technician?.username || c.agent?.username || '-'
            });
        }

        return NextResponse.json(enriched);
    } catch (error) {
        console.error('[API_CUSTOMERS_MAP_GET]', error);
        return serverError(error);
    }
}
