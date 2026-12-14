import crypto from 'crypto';
import path from 'path';
import { resolveSecret } from './security.js';

/**
 * Gambar chat internal disimpan di luar folder public (tidak bisa dibuka tanpa izin).
 * Diakses lewat /api/chat/image/<file>?sig=<HMAC> — tautan bertanda tangan yang tidak bisa ditebak,
 * sehingga tetap tampil di aplikasi (komponen <Image> tidak mengirim header login) tanpa membuka folder publik.
 */
export const CHAT_DIR = path.join(process.cwd(), 'storage', 'chat');
export const LEGACY_CHAT_DIR = path.join(process.cwd(), 'public', 'uploads', 'chat');

const SAFE_NAME = /^[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp|gif)$/i;

export function isSafeChatFilename(name) {
    return typeof name === 'string' && SAFE_NAME.test(name) && !name.includes('..');
}

export function newChatFilename(ext) {
    return `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`;
}

export function signChatImage(filename) {
    return crypto.createHmac('sha256', resolveSecret()).update(`chat-image:${filename}`).digest('base64url').slice(0, 32);
}

export function verifyChatImage(filename, sig) {
    if (!sig || typeof sig !== 'string') return false;
    const expected = signChatImage(filename);
    const a = Buffer.from(expected);
    const b = Buffer.from(sig);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function chatImageUrl(filename) {
    return `/api/chat/image/${filename}?sig=${signChatImage(filename)}`;
}

/** Ubah URL lama (/uploads/chat/x) atau URL tanpa tanda tangan menjadi URL bertanda tangan. */
export function normalizeChatImageUrl(url) {
    if (!url || typeof url !== 'string') return url;
    const m = url.match(/^\/(?:uploads\/chat|api\/chat\/image)\/([^/?#]+)/);
    if (!m || !isSafeChatFilename(m[1])) return url;
    return chatImageUrl(m[1]);
}
