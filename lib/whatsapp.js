import { recordHealth } from './health-state.js';
/**
 * Adaptor WhatsApp GENERIK: bekerja dengan gateway apa pun yang menerima HTTP POST (Fonnte, Wablas,
 * WA-Gateway self-host, dll). Semua diatur lewat .env, tanpa mengubah kode:
 *
 *   WA_API_URL=https://api.gateway.com/send      (wajib; kosong = fitur WhatsApp nonaktif)
 *   WA_API_TOKEN=xxxx
 *   WA_AUTH_HEADER=Authorization                  (nama header token; kosong = token dikirim di body)
 *   WA_AUTH_PREFIX=                               (mis. "Bearer ")
 *   WA_TOKEN_FIELD=token                          (nama field token di body jika WA_AUTH_HEADER kosong)
 *   WA_PHONE_FIELD=target                         (nama field nomor tujuan)
 *   WA_MESSAGE_FIELD=message                      (nama field isi pesan)
 *   WA_BODY_FORMAT=json                           (json | form)
 *   WA_EXTRA_FIELDS={"countryCode":"62"}          (field tambahan, JSON)
 *   WA_PHONE_FORMAT=62                            (62 = 628xxx, 0 = 08xxx)
 *   WA_SEND_DELAY_MS=1500                         (jeda antar pesan agar nomor tidak diblokir)
 */

export function isWhatsAppConfigured() {
    return Boolean(process.env.WA_API_URL);
}

/** Normalisasi nomor Indonesia: 0812.. / +62812.. / 62812.. -> 62812.. (atau 0812.. jika WA_PHONE_FORMAT=0) */
export function normalizePhone(raw) {
    let d = String(raw || '').replace(/[^0-9]/g, '');
    if (!d) return '';
    if (d.startsWith('0')) d = '62' + d.slice(1);
    else if (d.startsWith('8')) d = '62' + d;
    if (!d.startsWith('62') || d.length < 10 || d.length > 15) return '';
    return process.env.WA_PHONE_FORMAT === '0' ? '0' + d.slice(2) : d;
}

export async function sendWhatsApp(phone, message) {
    if (!isWhatsAppConfigured()) return { ok: false, skipped: 'not-configured' };
    const target = normalizePhone(phone);
    if (!target) return { ok: false, skipped: 'invalid-phone' };

    const fields = {
        ...(process.env.WA_EXTRA_FIELDS ? JSON.parse(process.env.WA_EXTRA_FIELDS) : {}),
        [process.env.WA_PHONE_FIELD || 'target']: target,
        [process.env.WA_MESSAGE_FIELD || 'message']: message,
    };
    const headers = {};
    const authHeader = process.env.WA_AUTH_HEADER ?? 'Authorization';
    if (process.env.WA_API_TOKEN) {
        if (authHeader) headers[authHeader] = `${process.env.WA_AUTH_PREFIX || ''}${process.env.WA_API_TOKEN}`;
        else fields[process.env.WA_TOKEN_FIELD || 'token'] = process.env.WA_API_TOKEN;
    }

    let body;
    if ((process.env.WA_BODY_FORMAT || 'json') === 'form') {
        headers['content-type'] = 'application/x-www-form-urlencoded';
        body = new URLSearchParams(Object.entries(fields).map(([k, v]) => [k, String(v)]));
    } else {
        headers['content-type'] = 'application/json';
        body = JSON.stringify(fields);
    }

    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        const res = await fetch(process.env.WA_API_URL, { method: 'POST', headers, body, signal: controller.signal });
        clearTimeout(timer);
        const text = await res.text();
        if (!res.ok) {
            console.warn(`[WhatsApp] Gagal kirim ke ${target}: HTTP ${res.status} ${text.slice(0, 200)}`);
            recordHealth('whatsapp', false, `HTTP ${res.status} ${text.slice(0, 120)}`);
            return { ok: false, status: res.status };
        }
        recordHealth('whatsapp', true);
        return { ok: true };
    } catch (e) {
        console.warn(`[WhatsApp] Error kirim ke ${target}: ${e.message}`);
        recordHealth('whatsapp', false, e.message);
        return { ok: false, error: e.message };
    }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const sendDelay = () => sleep(parseInt(process.env.WA_SEND_DELAY_MS || '1500', 10));
