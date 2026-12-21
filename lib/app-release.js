import fs from 'fs';
import path from 'path';

/**
 * Versi aplikasi yang sedang dirilis, ditulis "buroq.bat" (menu Rilis) ke data/app-versions.json.
 * PowerShell menulis file dengan BOM UTF-8 -> dibuang dulu sebelum JSON.parse.
 */
export function readReleased() {
    try {
        const raw = fs.readFileSync(path.join(process.cwd(), 'data', 'app-versions.json'), 'utf8');
        return JSON.parse(raw.replace(/^\uFEFF/, ''));
    } catch {
        return {};
    }
}

/** Link tetap -> file APK di public/ + nama file unduhan bervesi. */
export const APKS = {
    admin: { file: 'billing-app.apk', label: 'Buroq-Manager' },
    customer: { file: 'portal-app.apk', label: 'Buroq-Portal' },
};

export function apkDownloadName(kind, released = readReleased()) {
    const a = APKS[kind];
    const v = released?.[kind]?.version;
    return v ? `${a.label}-${v}.apk` : a.file;
}
