import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { makeDb } from './helpers';

const h = vi.hoisted(() => ({ db: null }));
vi.mock('@/lib/db', () => ({ default: new Proxy({}, { get: (_, k) => h.db[k] }) }));

const { normalizePhone, sendWhatsApp } = await import('@/lib/whatsapp');
const { sendDailyWhatsAppReminders } = await import('@/lib/wa-notify');

const ENV = { ...process.env };
let calls;
beforeEach(() => {
    h.db = makeDb();
    calls = [];
    globalThis.fetch = vi.fn(async (url, init) => { calls.push({ url, init }); return new Response('{"status":true}', { status: 200 }); });
    Object.assign(process.env, { WA_API_URL: 'https://wa.test/send', WA_API_TOKEN: 'TKN', WA_SEND_DELAY_MS: '0' });
});
afterEach(() => { process.env = { ...ENV }; });

describe('nomor WhatsApp', () => {
    it('normalisasi format Indonesia', () => {
        expect(normalizePhone('0812-3456-7890')).toBe('6281234567890');
        expect(normalizePhone('+62 812 3456 7890')).toBe('6281234567890');
        expect(normalizePhone('81234567890')).toBe('6281234567890');
        expect(normalizePhone('-')).toBe('');
        expect(normalizePhone('12345')).toBe('');
    });
});

describe('adaptor generik', () => {
    it('default: JSON + header Authorization', async () => {
        await sendWhatsApp('08123456789', 'Halo');
        expect(calls[0].url).toBe('https://wa.test/send');
        expect(calls[0].init.headers.Authorization).toBe('TKN');
        expect(JSON.parse(calls[0].init.body)).toEqual({ target: '628123456789', message: 'Halo' });
    });

    it('bisa diatur: form + token di body + nama field berbeda', async () => {
        Object.assign(process.env, { WA_BODY_FORMAT: 'form', WA_AUTH_HEADER: '', WA_TOKEN_FIELD: 'apikey', WA_PHONE_FIELD: 'phone', WA_MESSAGE_FIELD: 'text' });
        await sendWhatsApp('08123456789', 'Hai');
        const body = new URLSearchParams(calls[0].init.body.toString());
        expect(Object.fromEntries(body)).toEqual({ phone: '628123456789', text: 'Hai', apikey: 'TKN' });
    });

    it('tidak dikonfigurasi / nomor tidak valid: tidak mengirim', async () => {
        expect((await sendWhatsApp('', 'x')).skipped).toBe('invalid-phone');
        delete process.env.WA_API_URL;
        expect((await sendWhatsApp('08123456789', 'x')).skipped).toBe('not-configured');
        expect(calls).toHaveLength(0);
    });
});

describe('pengingat harian', () => {
    const setup = (isoDay) => {
        h.db.user.findMany.mockResolvedValue([{ id: 'own1', autoIsolationDate: isoDay }]);
        h.db.payment.findMany.mockResolvedValue([
            { username: 'budi', amount: 150000, month: 10, year: 2026 },
            { username: 'budi', amount: 150000, month: 11, year: 2026 },
        ]);
        h.db.customer.findMany.mockResolvedValue([{ username: 'budi', customerId: 'C001', name: 'Budi', phone: '0812345678901' }]);
    };

    it('H-3: kirim pengingat berisi total semua tagihan', async () => {
        setup(13);
        const r = await sendDailyWhatsAppReminders(new Date(2026, 11, 10));
        expect(r.sent).toBe(1);
        const msg = JSON.parse(calls[0].init.body).message;
        expect(msg).toContain('3 hari lagi');
        expect(msg).toContain('Rp 300.000');
        // tagihan ditunda tidak ikut diingatkan
        expect(h.db.payment.findMany.mock.calls[0][0].where.status.in).not.toContain('postponed');
    });

    it('hari isolir: kirim pemberitahuan layanan dinonaktifkan', async () => {
        setup(10);
        await sendDailyWhatsAppReminders(new Date(2026, 11, 10));
        expect(JSON.parse(calls[0].init.body).message).toContain('dinonaktifkan');
    });

    it('hari lain: tidak mengirim apa pun', async () => {
        setup(20);
        const r = await sendDailyWhatsAppReminders(new Date(2026, 11, 10));
        expect(r.sent).toBe(0);
        expect(calls).toHaveLength(0);
    });
});
