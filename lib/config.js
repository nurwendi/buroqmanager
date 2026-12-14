import db from './db.js';
import crypto from 'crypto';
import { encryptSecret, decryptSecret } from './security.js';
import { tenantOwnerId } from './permissions.js';

let cachedConfig = null;
let cachedConfigAt = 0;
const CONFIG_TTL_MS = 10000; // 10s TTL per worker to eliminate duplicate DB reads per request

export function isDisallowedRouterHost(host) {
    if (!host || typeof host !== 'string') return true;
    const h = host.trim().toLowerCase();
    if (!h || h.length > 253) return true;
    if (!/^[a-z0-9.-]+$/.test(h)) return true;
    if (h === 'localhost' || h === '0.0.0.0' || h === '::1' || h.endsWith('.localhost')) return true;
    if (/^127\./.test(h)) return true;
    if (/^169\.254\./.test(h)) return true;
    return false;
}

export const getConfig = async (forceRefresh = false) => {
    const now = Date.now();
    if (!forceRefresh && cachedConfig && (now - cachedConfigAt < CONFIG_TTL_MS)) {
        return cachedConfig;
    }

    try {
        const setting = await db.systemSetting.findUnique({
            where: { key: 'mikrotik_config' }
        });

        if (setting) {
            const config = JSON.parse(setting.value);
            if (!Array.isArray(config.connections)) config.connections = [];
            config.connections = config.connections.map(conn => ({
                ...conn,
                password: conn?.password ? decryptSecret(conn.password) : ''
            }));
            if (config.email && config.email.password) {
                config.email = {
                    ...config.email,
                    password: decryptSecret(config.email.password)
                };
            }
            if (!config.activeConnectionId && config.connections.length > 0) {
                config.activeConnectionId = config.connections[0].id;
            }
            cachedConfig = config;
            cachedConfigAt = now;
            return config;
        }
    } catch (error) {
        console.error('Error reading config:', error);
    }
    const emptyConfig = { connections: [], activeConnectionId: null };
    cachedConfig = emptyConfig;
    cachedConfigAt = now;
    return emptyConfig;
};

export const saveConfig = async (config) => {
    try {
        const decryptedCopy = {
            ...config,
            connections: (config.connections || []).map(conn => ({
                ...conn,
                id: conn.id || crypto.randomUUID(),
                password: conn?.password ? decryptSecret(conn.password) : ''
            })),
            ...(config.email
                ? {
                    email: {
                        ...config.email,
                        password: config.email.password ? decryptSecret(config.email.password) : ''
                    }
                }
                : {})
        };

        const encryptedToStore = {
            ...decryptedCopy,
            connections: decryptedCopy.connections.map(conn => ({
                ...conn,
                password: conn.password ? encryptSecret(conn.password) : ''
            })),
            ...(decryptedCopy.email
                ? {
                    email: {
                        ...decryptedCopy.email,
                        password: decryptedCopy.email.password ? encryptSecret(decryptedCopy.email.password) : ''
                    }
                }
                : {})
        };

        await db.systemSetting.upsert({
            where: { key: 'mikrotik_config' },
            update: { value: JSON.stringify(encryptedToStore) },
            create: { key: 'mikrotik_config', value: JSON.stringify(encryptedToStore) }
        });

        cachedConfig = decryptedCopy;
        cachedConfigAt = Date.now();
        return true;
    } catch (error) {
        console.error('Error saving config:', error);
        return false;
    }
};

export const getUserConnectionId = (user, config) => {
    if (!user) return null;

    if (user.role === 'superadmin') {
        if (config?.activeConnectionId && config.connections?.some(c => c.id === config.activeConnectionId)) {
            return config.activeConnectionId;
        }
        return config?.connections?.[0]?.id || null;
    }

    if (user.role === 'admin') {
        const myConn = config?.connections?.find(c => c.ownerId === user.id);
        return myConn ? myConn.id : null;
    }

    if (user.ownerId) {
        const ownerConn = config?.connections?.find(c => c.ownerId === user.ownerId);
        return ownerConn ? ownerConn.id : null;
    }

    return null;
};

/**
 * Validasi ketat kepemilikan routerId berdasarkan tenant user.
 * Melempar Error('FORBIDDEN_ROUTER') apabila user meminta router milik tenant lain.
 */
export const resolveAuthorizedRouterId = (user, requestedRouterId, config) => {
    if (!user) return null;
    const connections = config?.connections || [];

    if (user.role === 'superadmin') {
        if (requestedRouterId) {
            const exists = connections.find(c => c.id === requestedRouterId);
            if (!exists) throw new Error('FORBIDDEN_ROUTER');
            return exists.id;
        }
        return getUserConnectionId(user, config);
    }

    const effectiveOwnerId = tenantOwnerId(user);
    if (!effectiveOwnerId) return null;

    const ownedConns = connections.filter(c => c.ownerId === effectiveOwnerId);
    if (requestedRouterId) {
        const matched = ownedConns.find(c => c.id === requestedRouterId);
        if (!matched) {
            throw new Error('FORBIDDEN_ROUTER');
        }
        return matched.id;
    }

    return ownedConns[0]?.id || null;
};
