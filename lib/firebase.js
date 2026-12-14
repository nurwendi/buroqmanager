import fs from 'fs';
import path from 'path';
import admin from 'firebase-admin';

/**
 * Satu-satunya tempat inisialisasi Firebase (push notification Android).
 * Kredensial: firebase-service-account.json di folder proyek. Tanpa file itu, push dinonaktifkan.
 */
let warned = false;

export function getFirebaseMessaging() {
    try {
        if (!admin.apps.length) {
            const credPath = path.join(process.cwd(), 'firebase-service-account.json');
            if (!fs.existsSync(credPath)) return null;
            const serviceAccount = JSON.parse(fs.readFileSync(credPath, 'utf8'));
            admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
        }
        return admin.messaging();
    } catch (err) {
        if (!warned) {
            warned = true;
            console.error('[firebase] Gagal inisialisasi:', err?.message || err);
        }
        return null;
    }
}
