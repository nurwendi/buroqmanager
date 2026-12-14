import { NextResponse } from 'next/server';
import { getMikrotikClient, getSharedRouterCache } from '@/lib/mikrotik';
import { getConfig } from '@/lib/config';
import { getUserFromRequest } from '@/lib/api-auth';
import db from '@/lib/db';

const contactRateCache = globalThis.__isolirContactRate || (globalThis.__isolirContactRate = new Map());

export async function GET(request) {
    try {
        const xRealIp = request.headers.get('x-real-ip');
        const forwardedFor = request.headers.get('x-forwarded-for');
        let clientIp = xRealIp ? xRealIp.trim() : (forwardedFor ? forwardedFor.split(',')[0].trim() : null);

        // Rate limit per IP (maksimal 20 req / menit) agar tidak membebani router MikroTik
        const rateKey = clientIp || 'unknown';
        const now = Date.now();
        let rate = contactRateCache.get(rateKey);
        if (!rate || now - rate.ts > 60000) {
            rate = { count: 1, ts: now };
            contactRateCache.set(rateKey, rate);
        } else {
            rate.count += 1;
            if (rate.count > 20) {
                return NextResponse.json({ error: 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.' }, { status: 429 });
            }
        }

        // Parameter ?ip= HANYA diizinkan bagi admin/staf yang terautentikasi (mencegah enumerasi username PPPoE publik)
        const sessionUser = await getUserFromRequest(request);
        const isAuthenticatedStaff = Boolean(sessionUser && sessionUser.role !== 'customer');
        const urlIp = request.nextUrl.searchParams.get('ip');
        if (urlIp && isAuthenticatedStaff) {
            clientIp = urlIp.trim();
        }

        let contactNumber = '';
        let contactName = 'Admin';
        let contactRole = 'Default';
        let pppoeUsername = null;
        let matchedOwnerId = null;

        if (clientIp && /^[0-9a-fA-F.:]{3,45}$/.test(clientIp)) {
            const config = await getConfig();
            const connections = config.connections || [];

            // Fast Path A: Shared router cache across PM2 workers
            for (const conn of connections) {
                const cached = getSharedRouterCache(conn.id);
                if (Array.isArray(cached?.active)) {
                    const match = cached.active.find(a => a.address === clientIp);
                    if (match?.name) {
                        pppoeUsername = match.name;
                        matchedOwnerId = conn.ownerId || null;
                        break;
                    }
                }
            }

            // Fast Path B: Active RADIUS accounting session in PostgreSQL
            if (!pppoeUsername) {
                try {
                    const radSession = await db.radAcct.findFirst({
                        where: { framedipaddress: clientIp, acctstoptime: null },
                        orderBy: { acctstarttime: 'desc' },
                        select: { username: true }
                    });
                    if (radSession?.username) {
                        pppoeUsername = radSession.username;
                    }
                } catch {}
            }

            // Fallback Path C: Query configured MikroTik routers
            if (!pppoeUsername && connections.length > 0) {
                try {
                    const results = await Promise.allSettled(
                        connections.map(async (conn) => {
                            const client = await getMikrotikClient(conn.id);
                            const activeConnections = await client.write('/ppp/active/print', [
                                '?address=' + clientIp
                            ]);
                            if (activeConnections?.[0]?.name) {
                                return { name: activeConnections[0].name, ownerId: conn.ownerId || null };
                            }
                            return null;
                        })
                    );

                    for (const res of results) {
                        if (res.status === 'fulfilled' && res.value) {
                            pppoeUsername = res.value.name;
                            matchedOwnerId = res.value.ownerId;
                            break;
                        }
                    }
                } catch (mtError) {
                    console.error("Mikrotik lookup failed:", mtError.message);
                }
            }
        }

        if (pppoeUsername) {
            const customer = await db.customer.findFirst({
                where: {
                    username: pppoeUsername,
                    ...(matchedOwnerId ? { ownerId: matchedOwnerId } : {})
                },
                include: {
                    agent: { select: { phone: true, fullName: true, username: true } },
                    technician: { select: { phone: true, fullName: true, username: true } },
                    owner: { select: { phone: true, fullName: true, username: true } }
                }
            });

            if (customer) {
                if (customer.agent && customer.agent.phone) {
                    contactNumber = customer.agent.phone;
                    contactName = customer.agent.fullName || customer.agent.username;
                    contactRole = 'Agen';
                } else if (customer.technician && customer.technician.phone) {
                    contactNumber = customer.technician.phone;
                    contactName = customer.technician.fullName || customer.technician.username;
                    contactRole = 'Teknisi';
                } else if (customer.owner && customer.owner.phone) {
                    contactNumber = customer.owner.phone;
                    contactName = customer.owner.fullName || customer.owner.username;
                    contactRole = 'Admin';
                }
            }
        }

        if (!contactNumber) {
            const admin = await db.user.findFirst({
                where: { role: { in: ['admin', 'superadmin', 'editor'] }, phone: { not: '' } }
            });
            if (admin && admin.phone) {
                contactNumber = admin.phone;
                contactName = admin.fullName || admin.username;
                contactRole = 'Admin';
            }
        }

        if (!contactNumber) {
            contactNumber = '628123456789';
        }

        // Jangan bocorkan pppoeUsername kepada pemanggil tanpa autentikasi
        return NextResponse.json({
            phone: formatPhoneNumber(contactNumber),
            name: contactName,
            role: contactRole,
            ...(isAuthenticatedStaff ? { ip: clientIp, user: pppoeUsername } : {})
        });

    } catch (error) {
        console.error('Error in contact API:', error);
        return NextResponse.json({ error: 'Terjadi kesalahan di server. Coba lagi beberapa saat.' }, { status: 500 });
    }
}

function formatPhoneNumber(phone) {
    let p = String(phone || '').replace(/\D/g, '');
    if (p.startsWith('0')) {
        p = '62' + p.substring(1);
    }
    return p;
}
