import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { findDevices } from '@/lib/genieacs';
import { getUserFromRequest } from '@/lib/api-auth';
import { getMikrotikClient, getSharedRouterCache } from '@/lib/mikrotik';
import { getConfig } from '@/lib/config';
import db from '@/lib/db';
import { tenantOwnerId } from '@/lib/permissions';

const MAC_LINK_CACHE_TTL_MS = 90000;
let lastMacLinkSyncMs = 0;

/**
 * Sinkronisasi cerdas di latar belakang untuk menautkan ONT yang belum mengekspos
 * WANPPPConnection.Username (pppoeUsername === '-') dengan mencocokkan IP / MAC Address
 * DHCP Lease TR-069 terhadap PPPoE Aktif di MikroTik (memanfaatkan shared cache lebih dulu).
 */
async function autoLinkUnmappedAcsDevices(connections) {
    const now = Date.now();
    if (now - lastMacLinkSyncMs < MAC_LINK_CACHE_TTL_MS) return;
    lastMacLinkSyncMs = now;

    try {
        const unmapped = await db.acsDevice.findMany({
            where: {
                OR: [
                    { pppoeUsername: '-' },
                    { pppoeUsername: '' }
                ]
            },
            select: { id: true, externalIp: true }
        });
        if (unmapped.length === 0) return;

        // 1. Fast-path: Cocokkan langsung dengan IP PPPoE aktif dari memori cache (0ms network!)
        const remaining = [];
        const cachedIpToUser = new Map();
        for (const conn of connections) {
            const cached = getSharedRouterCache(conn.id);
            if (Array.isArray(cached?.active)) {
                for (const a of cached.active) {
                    if (a.address && a.name) cachedIpToUser.set(String(a.address).trim(), a.name);
                }
            }
        }

        for (const dev of unmapped) {
            const matchedUser = dev.externalIp ? cachedIpToUser.get(dev.externalIp) : null;
            if (matchedUser) {
                await db.acsDevice.update({
                    where: { id: dev.id },
                    data: { pppoeUsername: matchedUser }
                }).catch(() => {});
            } else if (dev.externalIp && dev.externalIp !== 'N/A') {
                remaining.push(dev);
            }
        }

        if (remaining.length === 0) return;

        // 2. Fallback VLAN TR-069 terpisah: cek DHCP Lease -> Caller-ID
        const seenHosts = new Set();
        for (const conn of connections) {
            const hpKey = `${conn.host}:${conn.port || 8728}`;
            if (seenHosts.has(hpKey)) continue;
            seenHosts.add(hpKey);

            try {
                const cached = getSharedRouterCache(conn.id);
                const client = await getMikrotikClient(conn.id);
                const [leases, pppActive] = await Promise.race([
                    Promise.all([
                        client.write('/ip/dhcp-server/lease/print').catch(() => []),
                        Array.isArray(cached?.active) && cached.active.length > 0
                            ? Promise.resolve(cached.active)
                            : client.write('/ppp/active/print').catch(() => [])
                    ]),
                    new Promise((_, rej) => setTimeout(() => rej(new Error('Timeout')), 3000))
                ]);

                if (!Array.isArray(pppActive) || pppActive.length === 0) continue;

                const leaseByIp = new Map();
                if (Array.isArray(leases)) {
                    for (const l of leases) {
                        if (l.address) leaseByIp.set(l.address, l);
                    }
                }

                const activeByIp = new Map();
                for (const p of pppActive) {
                    if (p.address && p.name) activeByIp.set(p.address, p.name);
                }

                for (const dev of remaining) {
                    let matchedUser = activeByIp.get(dev.externalIp) || null;
                    if (!matchedUser) {
                        const lease = leaseByIp.get(dev.externalIp);
                        if (lease) {
                            const macPrefix5 = (lease['mac-address'] || '').substring(0, 14).toUpperCase();
                            const hostMac = (lease['host-name'] || '').replace(/^atadevice/i, '').toUpperCase();
                            const pppMatch = pppActive.find(p => {
                                const cid = (p['caller-id'] || '').toUpperCase();
                                if (!cid) return false;
                                return (hostMac && cid === hostMac) || (macPrefix5.length === 14 && cid.startsWith(macPrefix5));
                            });
                            if (pppMatch?.name) matchedUser = pppMatch.name;
                        }
                    }

                    if (matchedUser) {
                        await db.acsDevice.update({
                            where: { id: dev.id },
                            data: { pppoeUsername: matchedUser }
                        }).catch(() => {});
                    }
                }
            } catch {
                // Abaikan router yang sedang tidak dapat dijangkau
            }
        }
    } catch {
        // Non-blocking
    }
}

export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        // FAST-PATH PELANGGAN: Query PostgreSQL terindeks langsung berdasarkan pppoeUsername (tanpa scan tabel penuh)
        if (user.role === 'customer') {
            const customer = await db.customer.findFirst({
                where: {
                    OR: [
                        { customerId: user.username },
                        { username: user.username }
                    ]
                },
                select: { username: true }
            });

            if (!customer?.username) {
                return NextResponse.json([]);
            }

            const matched = await findDevices({ pppoeUsername: customer.username, limit: 5 });
            const cleanDbUser = customer.username.split('@')[0].trim().toLowerCase();
            const myDevice = matched.find(d => {
                const cleanRouterUser = (d.pppoe_user || '').split('@')[0].trim().toLowerCase();
                return cleanRouterUser === cleanDbUser;
            });

            return NextResponse.json(myDevice ? [myDevice] : []);
        }

        const { searchParams } = new URL(request.url);
        const search = (searchParams.get('search') || '').slice(0, 64).trim();

        const [config, cleanedDevices] = await Promise.all([
            getConfig(),
            findDevices(search ? { search } : {})
        ]);

        const allConnections = config.connections || [];
        autoLinkUnmappedAcsDevices(allConnections).catch(() => {});

        // SUPERADMIN: Global View
        if (user.role === 'superadmin') {
            return NextResponse.json(cleanedDevices);
        }

        // ADMIN / MANAGER / STAFF / TECHNICIAN / AGENT: Multitenant & Role Filtering
        const ownerId = tenantOwnerId(user);
        if (!ownerId) {
            return NextResponse.json([]);
        }

        const isScopedStaff = ['staff', 'agent', 'technician', 'partner', 'editor'].includes(user.role);
        const customerWhere = isScopedStaff
            ? {
                ownerId,
                OR: [
                    { agentId: user.id },
                    { technicianId: user.id }
                ]
            }
            : { ownerId };

        const myCustomers = await db.customer.findMany({
            where: customerWhere,
            select: { username: true }
        });

        const myUsernamesLower = new Set(
            myCustomers.map(c => (c.username || '').trim().toLowerCase()).filter(Boolean)
        );
        const myActiveIps = new Set();
        const myRouterHosts = new Set();

        const ownerConns = allConnections.filter(c => c.ownerId === ownerId);
        for (const conn of ownerConns) {
            if (conn.host) myRouterHosts.add(conn.host);
            const cached = getSharedRouterCache(conn.id);
            if (!isScopedStaff && Array.isArray(cached?.secrets)) {
                for (const s of cached.secrets) {
                    if (s.name) myUsernamesLower.add(String(s.name).trim().toLowerCase());
                }
            }
            if (Array.isArray(cached?.active)) {
                for (const a of cached.active) {
                    const aName = String(a.name || '').trim().toLowerCase();
                    if (!isScopedStaff) {
                        if (aName) myUsernamesLower.add(aName);
                        if (a.address) myActiveIps.add(String(a.address).trim());
                    } else if (aName && myUsernamesLower.has(aName) && a.address) {
                        myActiveIps.add(String(a.address).trim());
                    }
                }
            }
        }

        const isPrimaryOwner = !isScopedStaff && ownerConns.length > 0 && ownerConns.length === allConnections.filter(c => c.ownerId).length;

        const filteredDevices = cleanedDevices.filter(d => {
            const pppUser = (d.pppoe_user || '').trim();
            const pppUserClean = pppUser.split('@')[0].trim().toLowerCase();
            if (pppUser && pppUser !== '-' && (myUsernamesLower.has(pppUser.toLowerCase()) || myUsernamesLower.has(pppUserClean))) {
                return true;
            }
            if (d.ip && myActiveIps.has(d.ip)) {
                return true;
            }
            if (!isScopedStaff && (!pppUser || pppUser === '-') && (isPrimaryOwner || myRouterHosts.has(d.ip))) {
                return true;
            }
            return false;
        });

        return NextResponse.json(filteredDevices);
    } catch (error) {
        return serverError(error);
    }
}
