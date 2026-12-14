/**
 * ============================================================================
 * TRIPAY PAYMENT GATEWAY ADAPTER (lib/tripay.js)
 * ============================================================================
 * Menghubungkan sistem billing dengan Payment Gateway Tripay:
 * - Mendukung Mode Sandbox (https://tripay.co.id/api-sandbox/) &
 *   Production (https://tripay.co.id/api/)
 * - Closed Payment Transaction (membuat pembayaran untuk tagihan spesifik)
 * - Verifikasi Webhook Callback menggunakan HMAC-SHA256 signature
 * ============================================================================
 */

import crypto from 'crypto';

const TRIPAY_SANDBOX_URL = 'https://tripay.co.id/api-sandbox';
const TRIPAY_PRODUCTION_URL = 'https://tripay.co.id/api';

export function getTripayBaseUrl(isSandbox = true) {
    return isSandbox ? TRIPAY_SANDBOX_URL : TRIPAY_PRODUCTION_URL;
}

/**
 * Buat Signature transaksi Closed Payment Tripay:
 * HMAC_SHA256(MerchantCode + MerchantRef + Amount, PrivateKey)
 */
export function generateTripaySignature(merchantCode, merchantRef, amount, privateKey) {
    const payload = `${merchantCode}${merchantRef}${amount}`;
    return crypto.createHmac('sha256', privateKey).update(payload).digest('hex');
}

/**
 * Verifikasi signature callback webhook dari Tripay:
 * HMAC_SHA256(RawJSONBody, PrivateKey)
 */
export function verifyTripayCallbackSignature(rawBody, signatureHeader, privateKey) {
    if (!signatureHeader || !privateKey) return false;
    const calculated = Buffer.from(crypto.createHmac('sha256', privateKey).update(rawBody).digest('hex'));
    const provided = Buffer.from(String(signatureHeader));
    // timingSafeEqual melempar error jika panjang berbeda: tolak dulu agar tidak jadi error 500
    if (provided.length !== calculated.length) return false;
    return crypto.timingSafeEqual(calculated, provided);
}

/**
 * Inisialisasi Transaksi Pembayaran Closed Payment ke Tripay
 */
export async function createTripayTransaction({
    apiKey,
    privateKey,
    merchantCode,
    isSandbox = true,
    merchantRef,
    amount,
    customerName,
    customerEmail,
    customerPhone,
    orderItems,
    returnUrl
}) {
    const baseUrl = getTripayBaseUrl(isSandbox);
    const signature = generateTripaySignature(merchantCode, merchantRef, amount, privateKey);

    const payload = {
        method: '', // Kosongkan agar Tripay menampilkan semua metode yang aktif atau diarahkan ke checkout
        merchant_ref: merchantRef,
        amount: Math.round(amount),
        customer_name: customerName || 'Pelanggan Buroq',
        customer_email: customerEmail || 'customer@buroq.net.id',
        customer_phone: customerPhone || '08123456789',
        order_items: orderItems && orderItems.length > 0 ? orderItems : [
            {
                name: `Pembayaran Tagihan ${merchantRef}`,
                price: Math.round(amount),
                quantity: 1
            }
        ],
        return_url: returnUrl || 'https://bbs.buroqnet.id/',
        expired_time: Math.floor(Date.now() / 1000) + (24 * 60 * 60), // 24 jam
        signature
    };

    const res = await fetch(`${baseUrl}/transaction/create`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
        throw new Error(data.message || 'Gagal membuat transaksi Tripay');
    }

    return data.data;
}
