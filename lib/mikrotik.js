import "./routeros-patch.js";
import { RouterOSAPI } from "node-routeros";
import { getConfig } from "./config.js";
import fs from "fs";
import path from "path";

// Map to store active clients: connectionId -> { client: RouterOSAPI, connectPromise: Promise }
const clients = globalThis.__mikrotikClients || (globalThis.__mikrotikClients = new Map());

// Shared Cluster-Aware Cache (Memory + Disk file sync across PM2 cluster workers)
const CACHE_FILE = path.join(process.cwd(), "data", "mikrotik-shared-cache.json");
const memRouterCache = globalThis._routerCache || (globalThis._routerCache = new Map());
let lastDiskLoadMs = 0;
let lastDiskMtimeMs = 0;
let saveCacheTimer = null;

export function getSharedRouterCache(connId) {
    const now = Date.now();
    // Sync from disk at most once every 3 seconds if another PM2 worker updated it
    if (now - lastDiskLoadMs > 3000) {
        lastDiskLoadMs = now;
        try {
            if (fs.existsSync(CACHE_FILE)) {
                const st = fs.statSync(CACHE_FILE);
                if (st.mtimeMs > lastDiskMtimeMs) {
                    lastDiskMtimeMs = st.mtimeMs;
                    const raw = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
                    for (const [k, v] of Object.entries(raw)) {
                        const existing = memRouterCache.get(k);
                        if (!existing || (v.updatedAt || 0) > (existing.updatedAt || 0)) {
                            memRouterCache.set(k, v);
                        }
                    }
                }
            }
        } catch {}
    }
    return memRouterCache.get(connId);
}

export function setSharedRouterCache(connId, patch) {
    const existing = memRouterCache.get(connId) || {};
    const updated = {
        ...existing,
        ...patch,
        updatedAt: Date.now()
    };
    memRouterCache.set(connId, updated);

    if (!saveCacheTimer) {
        saveCacheTimer = setTimeout(async () => {
            saveCacheTimer = null;
            try {
                const dir = path.dirname(CACHE_FILE);
                await fs.promises.mkdir(dir, { recursive: true });
                const obj = {};
                for (const [k, v] of memRouterCache.entries()) {
                    obj[k] = v;
                }
                const tmpFile = `${CACHE_FILE}.tmp`;
                await fs.promises.writeFile(tmpFile, JSON.stringify(obj));
                await fs.promises.rename(tmpFile, CACHE_FILE);
                const st = await fs.promises.stat(CACHE_FILE);
                lastDiskMtimeMs = st.mtimeMs;
            } catch {}
        }, 1000);
    }
    return updated;
}

export function clearSharedRouterCache() {
    memRouterCache.clear();
    try {
        if (fs.existsSync(CACHE_FILE)) fs.unlinkSync(CACHE_FILE);
    } catch {}
}

const getMikrotikCredentials = async (config, connectionId = null) => {
    if (!config) config = await getConfig();

    // Determine which connection to use
    const targetId = connectionId || config.activeConnectionId || config.connections?.[0]?.id;
    const activeConnection = config.connections?.find(c => c.id === targetId) || config.connections?.[0];

    const host = activeConnection?.host || process.env.MIKROTIK_HOST;
    const user = activeConnection?.user || process.env.MIKROTIK_USER;
    const password = activeConnection?.password || process.env.MIKROTIK_PASSWORD;
    const port = activeConnection?.port || process.env.MIKROTIK_PORT || 8728;

    if (!host || !user || !password || host === '192.168.88.1') {
        throw new Error("Mikrotik credentials not configured");
    }

    return { host, user, password, port, targetId: activeConnection?.id || targetId };
};

export const isMikrotikConfigured = async () => {
    try {
        await getMikrotikCredentials();
        return true;
    } catch (e) {
        return false;
    }
};

// Router yang gagal dihubungi dilewati sementara (backoff bertahap 30 dtk -> maks 5 menit),
// supaya satu router mati tidak membuat dashboard, monitor, dan sinkronisasi ikut lambat.
const routerBackoff = globalThis.__mikrotikBackoff || (globalThis.__mikrotikBackoff = new Map());
const BACKOFF_MIN_MS = 30 * 1000;
const BACKOFF_MAX_MS = 5 * 60 * 1000;

function noteRouterFailure(key) {
    const prev = routerBackoff.get(key);
    const delay = prev ? Math.min(prev.delay * 2, BACKOFF_MAX_MS) : BACKOFF_MIN_MS;
    routerBackoff.set(key, { delay, until: Date.now() + delay, fails: (prev?.fails || 0) + 1 });
}

export function isRouterInBackoff(connectionId) {
    const b = routerBackoff.get(connectionId || 'default');
    return !!b && b.until > Date.now();
}

export const getMikrotikClient = async (connectionId = null) => {
    const config = await getConfig();
    const { host, user, password, port, targetId } = await getMikrotikCredentials(config, connectionId);

    const backoffKey = targetId || 'default';
    const backoff = routerBackoff.get(backoffKey);
    if (backoff && backoff.until > Date.now()) {
        const sec = Math.ceil((backoff.until - Date.now()) / 1000);
        throw new Error(`Router ${host} sedang offline (dicoba lagi dalam ${sec} detik)`);
    }

    let clientEntry = clients.get(targetId || 'default');

    if (clientEntry) {
        const { client } = clientEntry;
        const sock = client.connector?.socket;
        const isDeadSocket = client.connected && (!sock || sock.destroyed || !sock.writable);
        if (
            isDeadSocket ||
            client.host !== host ||
            client.port !== parseInt(port) ||
            client.user !== user ||
            client.password !== password
        ) {
            try {
                if (client.connected) await client.close();
            } catch (e) {
                console.error("Error closing old connection:", e);
            }
            clients.delete(targetId || 'default');
            clientEntry = null;
        }
    }

    if (!clientEntry) {
        const client = new RouterOSAPI({
            host,
            user,
            password,
            port: parseInt(port),
            timeout: 0,
            keepalive: false,
        });

        // Wrap client.write with a mutex queue + 3.2s per-command timeout to prevent
        // channel multiplexing deadlocks or half-open TCP socket hangs
        const rawWrite = client.write.bind(client);
        let writeQueue = Promise.resolve();

        client.write = function (...args) {
            const runCommand = async () => {
                let timer;
                try {
                    return await Promise.race([
                        rawWrite(...args),
                        new Promise((_, reject) => {
                            timer = setTimeout(() => {
                                try {
                                    if (client.connector) client.connector.destroy();
                                } catch {}
                                client.connected = false;
                                client.connecting = false;
                                reject(new Error(`MikroTik Command Timeout (3.5s): ${args[0]} on ${host}`));
                            }, 3500);
                        })
                    ]);
                } finally {
                    clearTimeout(timer);
                }
            };

            const next = writeQueue.then(runCommand, runCommand);
            writeQueue = next.catch(() => {});
            return next;
        };

        client.on('error', (err) => {
            console.error(`[MikroTik Client Error] ${host}:`, err.message);
            if (client.keptaliveby) clearTimeout(client.keptaliveby);
            if (client.connectionHoldInterval) clearTimeout(client.connectionHoldInterval);
        });

        client.on('close', () => {
            if (client.keptaliveby) clearTimeout(client.keptaliveby);
            if (client.connectionHoldInterval) clearTimeout(client.connectionHoldInterval);
        });

        clientEntry = { client, connectPromise: null };
        clients.set(targetId || 'default', clientEntry);
    }

    const { client } = clientEntry;

    if (!client.connected) {
        if (clientEntry.connectPromise) {
            await clientEntry.connectPromise;
        } else {
            clientEntry.connectPromise = (async () => {
                try {
                    if (client.connecting && client.connector) {
                        try { client.connector.destroy(); } catch (e) {}
                        client.connecting = false;
                    }

                    let timeoutHandle;
                    const connectWithTimeout = Promise.race([
                        client.connect(),
                        new Promise((_, reject) => {
                            timeoutHandle = setTimeout(() => {
                                if (client.connector) {
                                    try { client.connector.destroy(); } catch (e) {}
                                }
                                client.connecting = false;
                                client.connected = false;
                                reject(new Error('Manual Connection Timeout (3.5s)'));
                            }, 3500);
                        })
                    ]);
                    try {
                        await connectWithTimeout;
                        if (client.connector?.socket) {
                            client.connector.socket.setTimeout(0);
                            client.connector.socket.setKeepAlive(true, 30000);
                        }
                        client.holdingConnectionWithKeepalive = true;
                        if (client.connectionHoldInterval) {
                            clearTimeout(client.connectionHoldInterval);
                        }
                    } finally {
                        clearTimeout(timeoutHandle);
                    }
                    routerBackoff.delete(backoffKey);
                } catch (error) {
                    const wasBackedOff = routerBackoff.has(backoffKey);
                    noteRouterFailure(backoffKey);
                    // Catat ke log hanya saat pertama gagal, agar log tidak penuh pesan yang sama
                    if (!wasBackedOff) console.error(`Failed to connect to Mikrotik (${host}):`, error.message);
                    throw error;
                } finally {
                    clientEntry.connectPromise = null;
                }
            })();

            await clientEntry.connectPromise;
        }
    }

    return client;
};

export const verifyPppoeCredentials = async (username, password) => {
    try {
        const client = await getMikrotikClient();
        const secrets = await client.write('/ppp/secret/print', [
            `?name=${username}`
        ]);

        if (secrets && secrets.length > 0) {
            const secret = secrets[0];
            if (secret.password === password) {
                return {
                    username: secret.name,
                    role: 'customer',
                    id: secret['.id']
                };
            }
        }

        return null;
    } catch (error) {
        console.error('PPPoE verification failed:', error);
        return null;
    }
};

export const getAllActiveUsers = async (connectionId = null) => {
    try {
        const client = await getMikrotikClient(connectionId);
        const secrets = await client.write('/ppp/secret/print');
        return secrets;
    } catch (error) {
        console.error('Failed to fetch active users', error);
        return [];
    }
};

export const getRouterIdentity = async (connectionId = null) => {
    try {
        const client = await getMikrotikClient(connectionId);
        const identity = await client.write('/system/identity/print');
        return identity[0]?.name || 'Unknown';
    } catch (error) {
        console.error('Failed to fetch router identity', error);
        return null;
    }
};

export const getPppoeProfiles = async (connectionId = null) => {
    try {
        const client = await getMikrotikClient(connectionId);
        const profiles = await client.write('/ppp/profile/print');
        return profiles;
    } catch (error) {
        console.error('Failed to fetch PPPoE profiles', error);
        return [];
    }
};
