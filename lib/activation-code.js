import crypto from 'crypto';
import bcrypt from 'bcryptjs';

/**
 * Kode aktivasi sekali pakai untuk pelanggan baru.
 * Diberikan teknisi saat pemasangan bersama ID Pelanggan, menggantikan password default bersama "buroq".
 */

export const LEGACY_DEFAULT_PASSWORD = 'buroq';
export const ACTIVATION_CODE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 hari

// Tanpa huruf/angka yang mirip (0/O, 1/I/L) agar mudah dibaca & diketik pelanggan
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateActivationCode() {
    let out = '';
    const bytes = crypto.randomBytes(8);
    for (let i = 0; i < 8; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
    return `${out.slice(0, 4)}-${out.slice(4)}`; // contoh: K7MP-Q4XZ
}

function normalizeCode(val) {
    return String(val || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Benar jika kode cocok (tanpa peduli huruf besar/kecil & tanda "-") dan belum kedaluwarsa. */
export function isValidActivationCode(customer, input) {
    if (!customer?.activationCode || !input) return false;
    if (!customer.activationCodeExpiresAt || new Date(customer.activationCodeExpiresAt).getTime() < Date.now()) {
        return false;
    }
    const a = crypto.createHash('sha256').update(normalizeCode(customer.activationCode)).digest();
    const b = crypto.createHash('sha256').update(normalizeCode(input)).digest();
    return crypto.timingSafeEqual(a, b);
}

/**
 * Akun belum diaktivasi pelanggan = password kosong atau masih password default "buroq"
 * (hash "buroq" disimpan oleh pembuatan pelanggan, sinkron MikroTik, import, dan reset ke default).
 */
export async function isUnactivatedPassword(storedPass) {
    const stored = String(storedPass || '').trim();
    if (!stored) return true;
    if (stored.startsWith('$2')) return bcrypt.compare(LEGACY_DEFAULT_PASSWORD, stored);
    return stored === LEGACY_DEFAULT_PASSWORD;
}

/** Masa transisi: izinkan "buroq" sementara lewat ALLOW_LEGACY_DEFAULT_PASSWORD=true di .env */
export function isLegacyDefaultPasswordAllowed() {
    return process.env.ALLOW_LEGACY_DEFAULT_PASSWORD === 'true';
}
