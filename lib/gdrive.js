import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

/**
 * Upload backup ke Google Drive memakai Service Account (tanpa pustaka tambahan).
 *
 * Konfigurasi (.env):
 *   GDRIVE_SERVICE_ACCOUNT_FILE=/path/ke/service-account.json   (atau)
 *   GDRIVE_SERVICE_ACCOUNT_JSON=<isi JSON, boleh base64>
 *   GDRIVE_FOLDER_ID=<ID folder di dalam SHARED DRIVE>
 *   GDRIVE_KEEP=30            (jumlah backup yang disimpan di Drive)
 *
 * PENTING: Service account tidak punya kuota di "My Drive". Gunakan Shared Drive (Drive Bersama),
 * tambahkan email service account sebagai anggota "Content manager", lalu pakai ID folder di sana.
 */
const SCOPE = 'https://www.googleapis.com/auth/drive';
const CHUNK = 8 * 1024 * 1024; // kelipatan 256 KB (syarat resumable upload)

export function isDriveConfigured() {
    return Boolean((process.env.GDRIVE_SERVICE_ACCOUNT_FILE || process.env.GDRIVE_SERVICE_ACCOUNT_JSON) && process.env.GDRIVE_FOLDER_ID);
}

function loadServiceAccount() {
    if (process.env.GDRIVE_SERVICE_ACCOUNT_FILE) {
        return JSON.parse(fs.readFileSync(process.env.GDRIVE_SERVICE_ACCOUNT_FILE, 'utf8'));
    }
    const raw = String(process.env.GDRIVE_SERVICE_ACCOUNT_JSON || '').trim();
    return JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
}

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let tokenCache = null;
async function getAccessToken() {
    if (tokenCache && tokenCache.exp - 60 > Date.now() / 1000) return tokenCache.token;
    const sa = loadServiceAccount();
    const now = Math.floor(Date.now() / 1000);
    const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
    const signature = b64url(crypto.sign('RSA-SHA256', Buffer.from(`${header}.${claims}`), sa.private_key));
    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claims}.${signature}` }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`Google auth gagal: ${data.error_description || data.error || res.status}`);
    tokenCache = { token: data.access_token, exp: now + (data.expires_in || 3600) };
    return tokenCache.token;
}

/** Upload file (resumable, aman untuk file besar). Mengembalikan { id, name }. */
export async function uploadToDrive(filePath, name = path.basename(filePath)) {
    const token = await getAccessToken();
    const size = (await fs.promises.stat(filePath)).size;
    const init = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': 'application/octet-stream', 'x-upload-content-length': String(size) },
        body: JSON.stringify({ name, parents: [process.env.GDRIVE_FOLDER_ID] }),
    });
    if (!init.ok) throw new Error(`Gagal memulai upload Drive: ${init.status} ${await init.text()}`);
    const sessionUrl = init.headers.get('location');

    const fh = await fs.promises.open(filePath, 'r');
    try {
        let offset = 0;
        while (offset < size) {
            const len = Math.min(CHUNK, size - offset);
            const buf = Buffer.alloc(len);
            await fh.read(buf, 0, len, offset);
            const res = await fetch(sessionUrl, {
                method: 'PUT',
                headers: { 'content-length': String(len), 'content-range': `bytes ${offset}-${offset + len - 1}/${size}` },
                body: buf,
            });
            if (res.status === 308) { offset += len; continue; }
            if (!res.ok) throw new Error(`Upload Drive gagal: ${res.status} ${await res.text()}`);
            return res.json();
        }
    } finally {
        await fh.close();
    }
    throw new Error('Upload Drive tidak selesai');
}

/** Hapus backup lama di folder Drive, sisakan `keep` terbaru. */
export async function pruneDriveBackups(keep = parseInt(process.env.GDRIVE_KEEP || '30', 10)) {
    const token = await getAccessToken();
    const q = encodeURIComponent(`'${process.env.GDRIVE_FOLDER_ID}' in parents and trashed=false and name contains 'backup-'`);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime desc&pageSize=1000&fields=files(id,name,createdTime)&supportsAllDrives=true&includeItemsFromAllDrives=true`, {
        headers: { authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`Gagal membaca folder Drive: ${res.status}`);
    const { files = [] } = await res.json();
    let deleted = 0;
    for (const f of files.slice(keep)) {
        const d = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?supportsAllDrives=true`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } });
        if (d.ok || d.status === 204) deleted++;
    }
    return deleted;
}
