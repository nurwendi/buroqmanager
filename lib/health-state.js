import fs from 'fs';
import path from 'path';

/**
 * Catatan kesehatan layanan (berhasil/gagal terakhir), disimpan di data/health-state.json
 * agar terbaca dari worker PM2 mana pun. Dipakai halaman "Kesehatan sistem".
 *   recordHealth('whatsapp', false, 'HTTP 401')
 */
const FILE = path.join(process.cwd(), 'data', 'health-state.json');
const lastWrite = new Map();

export function readHealth() {
    try {
        return JSON.parse(fs.readFileSync(FILE, 'utf8'));
    } catch {
        return {};
    }
}

export function recordHealth(key, ok, detail = '') {
    try {
        const now = Date.now();
        // Catatan "berhasil" cukup ditulis sekali per menit per layanan (hemat disk)
        if (ok && now - (lastWrite.get(key) || 0) < 60000) return;
        lastWrite.set(key, now);
        const state = readHealth();
        const prev = state[key] || {};
        state[key] = ok
            ? { ...prev, lastOkAt: now, ...(detail ? { lastDetail: String(detail).slice(0, 200) } : {}) }
            : { ...prev, lastErrorAt: now, lastError: String(detail || 'Gagal').slice(0, 200), errorCount: (prev.errorCount || 0) + 1 };
        fs.mkdirSync(path.dirname(FILE), { recursive: true });
        const tmp = `${FILE}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(state));
        fs.renameSync(tmp, FILE);
    } catch {
        // kesehatan bersifat informatif; jangan pernah menggagalkan proses utama
    }
}
