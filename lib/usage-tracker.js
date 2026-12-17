import fs from 'fs';
import path from 'path';
import { getMikrotikClient } from './mikrotik';
const USAGE_FILE = path.join(process.cwd(), 'data', 'user-usage.json');

let memoryCache = null;
let lastLoadedMtimeMs = 0;
let lastStatCheckMs = 0;
let saveTimeout = null;
const STAT_CHECK_TTL_MS = 10000; // Check file mtime every 10s across cluster workers

// Helper to read usage data (cluster-aware across PM2 workers)
function getUsageData() {
    const now = Date.now();
    if (memoryCache && (now - lastStatCheckMs < STAT_CHECK_TTL_MS)) {
        return memoryCache;
    }
    lastStatCheckMs = now;

    try {
        if (fs.existsSync(USAGE_FILE)) {
            const stat = fs.statSync(USAGE_FILE);
            if (!memoryCache || stat.mtimeMs > lastLoadedMtimeMs) {
                const data = fs.readFileSync(USAGE_FILE, 'utf8');
                memoryCache = JSON.parse(data);
                lastLoadedMtimeMs = stat.mtimeMs;
            }
            return memoryCache;
        }
    } catch (error) {
        console.error('Error reading usage file:', error);
    }
    if (!memoryCache) memoryCache = {};
    return memoryCache;
}

// Helper to save usage data (non-blocking async write)
function saveUsageData(data) {
    memoryCache = data;
    lastStatCheckMs = Date.now();
    // Debounce disk writes (15 seconds delay so secondary workers see fresh usage quickly)
    if (saveTimeout) clearTimeout(saveTimeout);
    saveTimeout = setTimeout(async () => {
        try {
            const dir = path.dirname(USAGE_FILE);
            await fs.promises.mkdir(dir, { recursive: true });
            await fs.promises.writeFile(USAGE_FILE, JSON.stringify(memoryCache));
            const stat = await fs.promises.stat(USAGE_FILE);
            lastLoadedMtimeMs = stat.mtimeMs;
        } catch (error) {
            console.error('Error saving usage file:', error);
        }
    }, 15000);
}

export async function syncUsage() {
    // console.log('[UsageSync] Starting daily/periodic sync...');
    try {
        const { getConfig } = await import('./config');
        const config = await getConfig();

        let targetConnections = config.connections || [];

        // Fallback for ENV based setup (if no connections in DB)
        if (targetConnections.length === 0) {
            // console.log('[UsageSync] No connections in config. Trying default ENV connection...');
            targetConnections.push({ id: null, name: 'Default (Env)', host: process.env.MIKROTIK_HOST || 'env' });
        }

        const usageData = getUsageData();
        const currentMonth = new Date().toISOString().slice(0, 7); // YYYY-MM
        const stats = { sessions: 0, matched: 0, noCounters: [], errors: [] };

        // Iterate over all connections
        for (const connection of targetConnections) {
            // console.log(`[UsageSync] Syncing connection: ${connection.name}`);
            try {
                const client = await getMikrotikClient(connection.id);

                // Fetch active connections and interfaces
                // Ambil penghitung byte interface secara eksplisit. Pada sebagian versi RouterOS,
                // print biasa tidak menyertakan rx-byte/tx-byte -> pemakaian selalu 0 B.
                const activeConnections = await client.write('/ppp/active/print');
                let interfaces = await client.write('/interface/print', ['=.proplist=name,rx-byte,tx-byte']).catch(() => null);
                const hasCounters = (list) => Array.isArray(list) && list.some((i) => i['rx-byte'] !== undefined);
                if (!hasCounters(interfaces)) {
                    interfaces = await client.write('/interface/print', ['=stats=']).catch(() => null);
                }
                if (!hasCounters(interfaces)) {
                    interfaces = await client.write('/interface/print').catch(() => []);
                }
                const countersOk = hasCounters(interfaces);

                // console.log(`[UsageSync] Connection ${connection.name}: ${activeConnections.length} active sessions`);

                // Create a map for faster interface lookup
                const interfaceMap = new Map();
                interfaces.forEach(i => interfaceMap.set(i.name, i));

                // Process each active connection
                for (const conn of activeConnections) {
                    const username = conn.name;
                    stats.sessions++;

                    // Improved matching logic:
                    // 1. <pppoe-username> (MikroTik dynamic default)
                    // 2. pppoe-username (Manual or custom)
                    // 3. username (Direct interface)
                    const patterns = [
                        `<pppoe-${username}>`,
                        `pppoe-${username}`,
                        username
                    ];

                    let userInterface = null;
                    for (const p of patterns) {
                        if (interfaceMap.has(p)) {
                            userInterface = interfaceMap.get(p);
                            break;
                        }
                    }

                    if (!userInterface) {
                        // console.warn(`[UsageSync] Interface not found for user ${username}`);
                        continue;
                    }
                    stats.matched++;

                    const currentRx = parseInt(userInterface['rx-byte'] || 0);
                    const currentTx = parseInt(userInterface['tx-byte'] || 0);
                    const sessionId = conn['.id'];

                    // Initialize user data if not exists
                    if (!usageData[username]) {
                        usageData[username] = {
                            month: currentMonth,
                            accumulated_rx: 0,
                            accumulated_tx: 0,
                            last_session_id: sessionId,
                            last_session_rx: currentRx,
                            last_session_tx: currentTx
                        };
                    }

                    const userData = usageData[username];

                    // Check for month change
                    if (userData.month !== currentMonth) {
                        userData.month = currentMonth;
                        userData.accumulated_rx = 0;
                        userData.accumulated_tx = 0;
                        userData.last_session_id = sessionId;
                        userData.last_session_rx = currentRx;
                        userData.last_session_tx = currentTx;
                    }

                    // Check for session change
                    if (userData.last_session_id !== sessionId) {
                        // Previous session ended. Add its last known usage to accumulated.
                        userData.accumulated_rx += userData.last_session_rx;
                        userData.accumulated_tx += userData.last_session_tx;

                        // Start tracking new session
                        userData.last_session_id = sessionId;
                        userData.last_session_rx = currentRx;
                        userData.last_session_tx = currentTx;
                    } else {
                        // Same session
                        // Handle counter reset (reboot/overflow)
                        if (currentRx < userData.last_session_rx) {
                            userData.accumulated_rx += userData.last_session_rx;
                            userData.accumulated_tx += userData.last_session_tx;
                        }

                        userData.last_session_rx = currentRx;
                        userData.last_session_tx = currentTx;
                    }
                }

                if (!countersOk) stats.noCounters.push(connection.name || connection.id || 'router');
            } catch (err) {
                stats.errors.push(`${connection.name || 'router'}: ${err.message}`);
                console.error(`[UsageSync] Failed to sync connection ${connection.name}:`, err.message);
            }
        }

        saveUsageData(usageData);
        const detail = `${stats.matched}/${stats.sessions} sesi tercatat`
            + (stats.noCounters.length ? `; router tanpa penghitung byte: ${stats.noCounters.join(', ')}` : '')
            + (stats.errors.length ? `; gagal: ${stats.errors.join('; ')}` : '');
        const healthy = stats.errors.length === 0 && stats.noCounters.length === 0 && (stats.sessions === 0 || stats.matched > 0);
        console.log(`[UsageSync] ${detail}`);
        try { (await import('./health-state.js')).recordHealth('usage', healthy, detail); } catch {}
    } catch (error) {
        console.error('[UsageSync] Error syncing usage:', error);
    }
}

export async function getMonthlyUsage(username) {
    const usageData = getUsageData();
    // Cocokkan juga tanpa memperhatikan huruf besar/kecil (username di router bisa beda kapitalisasi)
    let userData = usageData[username];
    if (!userData && username) {
        const lower = String(username).toLowerCase();
        const key = Object.keys(usageData).find((k) => k.toLowerCase() === lower);
        if (key) userData = usageData[key];
    }

    if (!userData) return { rx: 0, tx: 0 };

    // Check if month matches current month (if not, it's old data)
    const currentMonth = new Date().toISOString().slice(0, 7);
    if (userData.month !== currentMonth) return { rx: 0, tx: 0 };

    // Total = Accumulated + Current Session (Last Known)
    return {
        rx: userData.accumulated_rx + userData.last_session_rx,
        tx: userData.accumulated_tx + userData.last_session_tx
    };
}

export async function getAllMonthlyUsage() {
    return getUsageData();
}

