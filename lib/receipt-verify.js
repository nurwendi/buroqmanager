import crypto from 'crypto';

/**
 * Tautan verifikasi struk: https://<host>/v/<paymentId>.<tanda tangan>
 * Tanda tangan HMAC membuat tautan tidak bisa ditebak/dipalsukan dari ID pembayaran saja.
 */
const BASE = (process.env.PUBLIC_BASE_URL || 'https://bbs.buroqnet.id').replace(/\/+$/, '');

function key() {
    return process.env.RECEIPT_VERIFY_SECRET || process.env.JWT_SECRET || 'buroq-receipt';
}

function sign(paymentId) {
    return crypto.createHmac('sha256', key()).update(`receipt:${paymentId}`).digest('base64url').slice(0, 12);
}

export function receiptToken(paymentId) {
    return paymentId ? `${paymentId}.${sign(paymentId)}` : null;
}

export function receiptVerifyUrl(paymentId) {
    const t = receiptToken(paymentId);
    return t ? `${BASE}/v/${t}` : null;
}

/** Kembalikan paymentId jika token sah, selain itu null. */
export function parseReceiptToken(token) {
    const m = /^([a-z0-9]{10,40})\.([A-Za-z0-9_-]{12})$/.exec(String(token || '').trim());
    if (!m) return null;
    const expected = sign(m[1]);
    const a = Buffer.from(expected), b = Buffer.from(m[2]);
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? m[1] : null;
}

/** Nama disamarkan untuk halaman publik: "Ahmad Jais" -> "Ah*** Ja**". */
export function maskName(name) {
    return String(name || '').trim().split(/\s+/).filter(Boolean)
        .map((w) => (w.length <= 2 ? w[0] + '*' : w.slice(0, 2) + '*'.repeat(Math.min(w.length - 2, 4)))).join(' ');
}

/** Data publik struk (tanpa username/password PPPoE, tanpa nomor HP). */
export async function loadReceiptPublic(db, token) {
    const id = parseReceiptToken(token);
    if (!id) return null;
    const p = await db.payment.findUnique({ where: { id }, select: { id: true, invoiceNumber: true, username: true, amount: true, status: true, date: true, month: true, year: true, method: true, ownerId: true } });
    if (!p) return null;
    const c = await db.customer.findFirst({ where: { username: p.username, ...(p.ownerId ? { ownerId: p.ownerId } : {}) }, select: { name: true, customerId: true } });
    return {
        invoiceNumber: p.invoiceNumber,
        amount: p.amount,
        paid: ['completed', 'paid'].includes(String(p.status).toLowerCase()),
        status: p.status,
        date: p.date,
        month: p.month,
        year: p.year,
        method: p.method,
        customerName: maskName(c?.name || ''),
        customerId: c?.customerId || null,
    };
}
