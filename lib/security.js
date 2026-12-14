import crypto from 'crypto';

const INSECURE_SECRETS = ['default-secret-key-change-me', 'your-secret-key-here', 'secret', 'changeme'];

export const VALID_SESSION_ROLES = [
    'superadmin',
    'admin',
    'manager',
    'editor',
    'staff',
    'agent',
    'partner',
    'technician',
    'customer'
];

export function resolveSecret() {
    const secret = process.env.JWT_SECRET;
    const isProd = process.env.NODE_ENV === 'production';
    if (!secret || INSECURE_SECRETS.includes(secret) || secret.length < 16) {
        if (isProd) {
            throw new Error('JWT_SECRET belum diset / terlalu lemah (min. 16 karakter). Set di .env lalu restart.');
        }
        return secret || 'dev-only-insecure-secret';
    }
    return secret;
}

async function getKey() {
    const encoder = new TextEncoder();
    return globalThis.crypto.subtle.importKey(
        'raw',
        encoder.encode(resolveSecret()),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign', 'verify']
    );
}

function toBase64Url(buf) {
    return Buffer.from(buf)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');
}

function fromBase64Any(str) {
    const normalized = String(str).replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

const DEFAULT_TOKEN_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export async function signToken(payload, expiresInMs = DEFAULT_TOKEN_EXPIRY_MS) {
    try {
        const now = Date.now();
        const tokenPayload = {
            ...payload,
            iat: payload?.iat || now,
            exp: payload?.exp || (now + expiresInMs)
        };
        const key = await getKey();
        const encoder = new TextEncoder();
        const data = encoder.encode(JSON.stringify(tokenPayload));
        const signature = await globalThis.crypto.subtle.sign('HMAC', key, data);

        const b64Data = toBase64Url(data);
        const b64Sig = toBase64Url(signature);

        return `${b64Data}.${b64Sig}`;
    } catch (error) {
        console.error('Error signing token:', error);
        return null;
    }
}

export async function verifyToken(token) {
    try {
        if (!token || typeof token !== 'string') return null;

        const parts = token.split('.');
        if (parts.length !== 2) {
            console.error('[SECURITY] Invalid token format: expected 2 parts');
            return null;
        }

        const [b64Data, b64Sig] = parts;
        if (!b64Data || !b64Sig) {
            console.error('[SECURITY] Invalid token format: missing data or signature');
            return null;
        }

        const key = await getKey();
        const data = fromBase64Any(b64Data);
        const signature = fromBase64Any(b64Sig);

        const isValid = await globalThis.crypto.subtle.verify('HMAC', key, signature, data);

        if (isValid) {
            const decoder = new TextDecoder();
            const payload = JSON.parse(decoder.decode(data));
            if (!payload || typeof payload !== 'object') return null;
            if (payload.exp && Date.now() > payload.exp) {
                return null;
            }
            return payload;
        }

        return null;
    } catch (error) {
        console.error('[SECURITY] Token verification error:', error.message);
        return null;
    }
}

export function isValidSessionPayload(payload) {
    if (!payload || typeof payload !== 'object') return false;
    // Tolak semua token khusus (misal activationToken) dari pemakaian sebagai sesi umum
    if (payload.purpose && payload.purpose !== 'session') return false;
    if (!payload.role || !VALID_SESSION_ROLES.includes(payload.role)) return false;
    if (!payload.id && !payload.username) return false;
    return true;
}

/**
 * Sidik jari hash password untuk pencabutan sesi otomatis.
 * Disimpan di token saat login (pv) dan dicocokkan dengan hash terkini di setiap request:
 * begitu password diganti/direset lewat jalur mana pun, semua token lama otomatis ditolak.
 */
export function passwordFingerprint(storedHash) {
    return crypto.createHash('sha256').update(`pv:${String(storedHash || '')}`).digest('hex').slice(0, 16);
}

export function createWebhookSignature(ownerKey) {
    const cleanOwner = String(ownerKey || 'all').trim().toLowerCase();
    const secret = process.env.WEBHOOK_SECRET || resolveSecret();
    return crypto
        .createHmac('sha256', `ppp-notify:${secret}`)
        .update(cleanOwner)
        .digest('hex')
        .slice(0, 32);
}

export function verifyWebhookSignature(ownerKey, providedSig) {
    if (!providedSig || typeof providedSig !== 'string') return false;
    const expected = createWebhookSignature(ownerKey);
    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

const ENC_PREFIX = 'enc:v1:';

function getEncryptionKey() {
    const rawKey = process.env.SECRET_ENCRYPTION_KEY || resolveSecret();
    return crypto.createHash('sha256').update(`buroq-secret-enc:${rawKey}`).digest();
}

export function encryptSecret(plaintext) {
    if (plaintext === null || plaintext === undefined || plaintext === '') return '';
    const str = String(plaintext);
    if (str.startsWith(ENC_PREFIX)) return str;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${ENC_PREFIX}${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(stored) {
    if (stored === null || stored === undefined || stored === '') return '';
    const str = String(stored);
    if (!str.startsWith(ENC_PREFIX)) return str; // Kompatibilitas mundur nilai lama
    try {
        const body = str.slice(ENC_PREFIX.length);
        const [ivB64, tagB64, dataB64] = body.split('.');
        if (!ivB64 || !tagB64 || !dataB64) return '';
        const iv = Buffer.from(ivB64, 'base64url');
        const tag = Buffer.from(tagB64, 'base64url');
        const encrypted = Buffer.from(dataB64, 'base64url');
        const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
        decipher.setAuthTag(tag);
        const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
        return decrypted.toString('utf8');
    } catch (err) {
        console.error('[SECURITY] Failed to decrypt stored secret:', err.message);
        return '';
    }
}
