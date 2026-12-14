import { getMikrotikClient, getSharedRouterCache, setSharedRouterCache } from './mikrotik.js';
import { getConfig } from './config.js';

/**
 * Pengambil data router di latar belakang. Dijalankan penjadwal (worker utama) setiap 20 detik,
 * sehingga dashboard, widget & halaman PPPoE cukup membaca cache — cepat, dan router tidak
 * dibanjiri permintaan saat banyak orang membuka aplikasi bersamaan.
 * Hasil + status kesehatan tiap router disimpan di cache bersama (lintas worker PM2).
 */

export const SECRET_TTL_MS = 300000; // daftar akun PPPoE & identitas: 5 menit
export const ACTIVE_TTL_MS = 25000;  // sesi aktif & resource: 25 detik
const QUERY_TIMEOUT_MS = 3500;

export async function refreshRouter(conn, cached, needIdentity = true, needResource = true, needSecrets = true, needActive = true) {
    const nowMs = Date.now();
    const client = await getMikrotikClient(conn.id);
    const tasks = [
        needIdentity ? client.write('/system/identity/print').then((r) => r[0]?.name || 'Unknown') : Promise.resolve(cached?.identity || 'Unknown'),
        needResource ? client.write('/system/resource/print').then((r) => r[0] || {}) : Promise.resolve(cached?.resource || {}),
        needSecrets
            ? client.write('/ppp/secret/print', ['.proplist=.id,name,password,profile,service,comment,disabled,remote-address,last-logged-out'])
            : Promise.resolve(cached?.secrets || []),
        needActive
            ? client.write('/ppp/active/print', ['.proplist=.id,name,service,caller-id,address,uptime'])
            : Promise.resolve(cached?.active || []),
    ];

    const [identity, resInfo, fetchedSecrets, activeConnections] = await Promise.race([
        Promise.all(tasks),
        new Promise((_, rej) => setTimeout(() => rej(new Error('Router Query Timeout')), QUERY_TIMEOUT_MS)),
    ]);

    // Router kadang mengembalikan daftar kosong saat sibuk: pertahankan daftar akun sebelumnya
    const secretsOk = Array.isArray(fetchedSecrets) && fetchedSecrets.length > 0;
    const allSecrets = secretsOk ? fetchedSecrets : (cached?.secrets?.length ? cached.secrets : (fetchedSecrets || []));

    setSharedRouterCache(conn.id, {
        identity,
        identityTimestamp: needIdentity ? nowMs : (cached?.identityTimestamp || nowMs),
        resource: resInfo,
        resourceTimestamp: needResource ? nowMs : (cached?.resourceTimestamp || nowMs),
        secrets: allSecrets,
        timestamp: needSecrets && secretsOk ? nowMs : (cached?.timestamp || nowMs),
        active: activeConnections,
        activeTimestamp: needActive ? nowMs : (cached?.activeTimestamp || nowMs),
        lastOkAt: nowMs,
        lastError: null,
    });

    return { online: true, identity: identity || 'Unknown', resource: resInfo || {}, secrets: allSecrets || [], active: activeConnections || [] };
}

let polling = false;

/** Segarkan semua router (satu kali per alamat host:port). Aman dipanggil berulang. */
export async function pollAllRouters() {
    if (polling) return { skipped: true };
    polling = true;
    try {
        const config = await getConfig();
        const seen = new Set();
        const conns = (config.connections || []).filter((c) => {
            const key = `${c.host}:${c.port || 8728}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
        const now = Date.now();
        const results = await Promise.allSettled(conns.map(async (conn) => {
            const cached = getSharedRouterCache(conn.id);
            const needSecrets = !Array.isArray(cached?.secrets) || now - (cached?.timestamp || 0) > SECRET_TTL_MS;
            const needIdentity = !cached?.identity || now - (cached?.identityTimestamp || 0) > SECRET_TTL_MS;
            try {
                await refreshRouter(conn, cached, needIdentity, true, needSecrets, true);
                return true;
            } catch (err) {
                setSharedRouterCache(conn.id, { lastError: String(err?.message || err).slice(0, 200), lastErrorAt: Date.now() });
                return false;
            }
        }));
        const ok = results.filter((r) => r.status === 'fulfilled' && r.value).length;
        return { routers: conns.length, ok, failed: conns.length - ok };
    } finally {
        polling = false;
    }
}
