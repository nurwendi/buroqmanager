import { NextResponse } from 'next/server';
import { verifyToken, isValidSessionPayload } from '@/lib/security';
import db from '@/lib/db';

const USER_STATE_TTL_MS = 60 * 1000; // Validasi ulang status akun & role ke DB tiap 60 detik
const userStateCache = globalThis.__authUserStateCache || (globalThis.__authUserStateCache = new Map());

export function invalidateUserAuthCache(userId) {
    if (!userId) {
        userStateCache.clear();
        return;
    }
    userStateCache.delete(`user:${userId}`);
    userStateCache.delete(`customer:${userId}`);
}

async function hydrateAndValidateSessionUser(decoded) {
    if (!isValidSessionPayload(decoded)) {
        return null;
    }

    const now = Date.now();
    const isCustomer = decoded.role === 'customer';
    const cacheKey = `${isCustomer ? 'customer' : 'user'}:${decoded.id || decoded.username}`;
    const cached = userStateCache.get(cacheKey);

    if (cached && now - cached.ts < USER_STATE_TTL_MS) {
        if (!cached.exists) return null;
        return { ...decoded, ...cached.patch };
    }

    try {
        if (isCustomer) {
            const customer = decoded.id
                ? await db.customer.findUnique({
                    where: { id: decoded.id },
                    select: { id: true, customerId: true, username: true, ownerId: true, name: true }
                })
                : await db.customer.findFirst({
                    where: {
                        OR: [
                            { customerId: decoded.username },
                            { username: decoded.username }
                        ]
                    },
                    select: { id: true, customerId: true, username: true, ownerId: true, name: true }
                });

            if (!customer) {
                userStateCache.set(cacheKey, { exists: false, ts: now });
                return null;
            }

            const patch = {
                id: customer.id,
                username: customer.customerId || customer.username,
                pppoeUsername: customer.username,
                role: 'customer',
                ownerId: customer.ownerId
            };
            userStateCache.set(cacheKey, { exists: true, patch, ts: now });
            return { ...decoded, ...patch };
        }

        const sysUser = decoded.id
            ? await db.user.findUnique({
                where: { id: decoded.id },
                select: {
                    id: true,
                    username: true,
                    role: true,
                    ownerId: true,
                    fullName: true,
                    isAgent: true,
                    isTechnician: true,
                    prefix: true
                }
            })
            : await db.user.findUnique({
                where: { username: decoded.username },
                select: {
                    id: true,
                    username: true,
                    role: true,
                    ownerId: true,
                    fullName: true,
                    isAgent: true,
                    isTechnician: true,
                    prefix: true
                }
            });

        if (!sysUser) {
            userStateCache.set(cacheKey, { exists: false, ts: now });
            return null;
        }

        const patch = {
            id: sysUser.id,
            username: sysUser.username,
            role: sysUser.role,
            ownerId: sysUser.ownerId,
            fullName: sysUser.fullName,
            isAgent: !!sysUser.isAgent,
            isTechnician: !!sysUser.isTechnician,
            prefix: sysUser.prefix || ''
        };
        userStateCache.set(cacheKey, { exists: true, patch, ts: now });
        return { ...decoded, ...patch };
    } catch (dbErr) {
        console.error('[AUTH] DB validation fallback:', dbErr.message);
        return decoded;
    }
}

export async function getUserFromRequest(request) {
    try {
        // 1. Check for Authorization header (Bearer token)
        const authHeader = request.headers.get('authorization');
        if (authHeader && authHeader.startsWith('Bearer ')) {
            const token = authHeader.slice(7).trim();
            const resolvedUser = await verifyToken(token);
            if (!resolvedUser) {
                return null;
            }
            return await hydrateAndValidateSessionUser(resolvedUser);
        }

        // 2. Check for auth_token cookie (Web fallback)
        const cookieToken = request.cookies.get('auth_token');
        if (cookieToken?.value) {
            const resolvedUser = await verifyToken(cookieToken.value);
            if (!resolvedUser) {
                return null;
            }
            return await hydrateAndValidateSessionUser(resolvedUser);
        }

        return null;
    } catch (error) {
        console.error('[AUTH] Error parsing auth token:', error.message);
        return null;
    }
}

export function unauthorizedResponse(message = 'Unauthorized') {
    return NextResponse.json({ error: message }, { status: 401 });
}

export function forbiddenResponse(message = 'Forbidden') {
    return NextResponse.json({ error: message }, { status: 403 });
}
