import fs from 'fs';
import path from 'path';
import db from './db';
import { sendExpoPushNotifications } from './notifications-db';
import { readReleased } from './app-release';

/**
 * Push notifikasi "update aplikasi tersedia" satu kali per versi rilis.
 * Dipicu otomatis dari /api/app-version (dibuka aplikasi saat start), jadi cukup rilis lewat buroq.bat.
 * Penanda per versi (data/app-update-notified/<kind>-<versionCode>) dibuat dengan flag 'wx' sehingga
 * hanya satu proses (dari beberapa worker PM2) yang mengirim.
 * Saat pertama kali dipasang, versi yang sudah ada hanya ditandai tanpa dikirim.
 */
const DIR = () => path.join(process.cwd(), 'data', 'app-update-notified');
let lastCheck = 0;

function claim(kind, code) {
    const dir = DIR();
    fs.mkdirSync(dir, { recursive: true });
    const first = !fs.readdirSync(dir).some((f) => f.startsWith(`${kind}-`));
    try {
        fs.writeFileSync(path.join(dir, `${kind}-${code}`), new Date().toISOString(), { flag: 'wx' });
    } catch {
        return null; // sudah ditangani proses lain / sebelumnya
    }
    return first ? 'baseline' : 'send';
}

const LABEL = { admin: 'Buroq Manager', customer: 'Buroq Portal' };

async function notifyKind(kind, info) {
    const code = Number(info?.versionCode);
    if (!code) return;
    const state = claim(kind, code);
    if (state !== 'send') return;
    const rows = kind === 'admin'
        ? await db.user.findMany({ where: { expoPushToken: { not: null } }, select: { expoPushToken: true } })
        : await db.customer.findMany({ where: { expoPushToken: { not: null } }, select: { expoPushToken: true } });
    const tokens = [...new Set(rows.map((r) => r.expoPushToken).filter(Boolean))];
    const title = `Update ${LABEL[kind]} ${info.version || ''}`.trim();
    const body = info.forceUpdate
        ? 'Versi baru wajib dipasang. Buka aplikasi untuk memperbarui.'
        : 'Versi baru sudah tersedia. Buka aplikasi untuk memperbarui.';
    await sendExpoPushNotifications(tokens.map((to) => ({ to, title, body, sound: 'default', data: { type: 'app_update', version: String(info.version || '') } })));
    console.log(`[app-update] push ${kind} ${info.version} (${code}) ke ${tokens.length} perangkat`);
}

export async function maybeNotifyAppUpdate() {
    const now = Date.now();
    if (now - lastCheck < 60000) return; // paling sering sekali per menit per proses
    lastCheck = now;
    try {
        const released = readReleased();
        await notifyKind('admin', released.admin);
        await notifyKind('customer', released.customer);
    } catch (e) {
        console.error('[app-update] gagal kirim push:', e?.message || e);
    }
}
