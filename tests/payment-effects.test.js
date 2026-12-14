import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeDb } from './helpers';

const h = vi.hoisted(() => ({ db: null, restore: null, notif: null, email: null, wa: null }));
vi.mock('@/lib/db', () => ({ default: new Proxy({}, { get: (_, k) => h.db[k] }) }));
vi.mock('@/lib/billing-actions', () => ({ restoreIfFullyPaid: (...a) => h.restore(...a) }));
vi.mock('@/lib/notifications-db', () => ({ sendNotification: (...a) => h.notif(...a) }));
vi.mock('@/lib/email', () => ({ sendPaymentReceiptEmail: (...a) => h.email(...a) }));
vi.mock('@/lib/wa-notify', () => ({ sendPaymentReceiptWhatsApp: (...a) => h.wa(...a) }));

const { afterPaymentCompleted } = await import('@/lib/payment-effects');
const payment = { id: 'p1', invoiceNumber: 'INV/26/12/C1/000001', amount: 150000, date: new Date() };

beforeEach(() => {
    h.db = makeDb();
    h.restore = vi.fn().mockResolvedValue({ restored: true, outstanding: 0 });
    h.notif = vi.fn().mockResolvedValue({});
    h.email = vi.fn().mockResolvedValue({});
    h.wa = vi.fn().mockResolvedValue({});
});

describe('langkah setelah pembayaran (semua jalur sama)', () => {
    it('buka isolir, WhatsApp, notifikasi & email', async () => {
        h.db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Budi', email: 'b@x.id' });
        const r = await afterPaymentCompleted({ username: 'budi', ownerId: 'own', payment, source: 'midtrans' });
        await new Promise((res) => setTimeout(res, 0));
        expect(r).toEqual({ restored: true, outstanding: 0 });
        expect(h.restore).toHaveBeenCalledWith('budi', 'own');
        expect(h.wa).toHaveBeenCalled();
        expect(h.notif.mock.calls[0][0].recipients).toEqual([{ customerId: 'c1' }]);
        expect(h.notif.mock.calls[0][0].message).toContain('Koneksi Anda aktif kembali');
        expect(h.email).toHaveBeenCalledWith('b@x.id', expect.objectContaining({ invoiceNumber: payment.invoiceNumber }));
    });
    it('tagihan lain masih ada: pesan menyebut sisa tagihan, tanpa email bila tak punya email', async () => {
        h.restore.mockResolvedValue({ restored: false, outstanding: 2 });
        h.db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Budi', email: null });
        await afterPaymentCompleted({ username: 'budi', ownerId: 'own', payment });
        expect(h.notif.mock.calls[0][0].message).toContain('Masih ada 2 tagihan');
        expect(h.email).not.toHaveBeenCalled();
    });
    it('gagal kirim notifikasi tidak membatalkan proses', async () => {
        h.notif.mockRejectedValue(new Error('down'));
        h.db.customer.findFirst.mockResolvedValue({ id: 'c1' });
        await expect(afterPaymentCompleted({ username: 'budi', ownerId: 'own', payment })).resolves.toBeTruthy();
    });
});
