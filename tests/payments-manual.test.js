import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeDb, jsonRequest } from './helpers';

const h = vi.hoisted(() => ({ db: null, user: null, restore: vi.fn() }));
vi.mock('@/lib/db', () => ({ default: new Proxy({}, { get: (_, k) => h.db[k] }) }));
vi.mock('@/lib/api-auth', () => ({ getUserFromRequest: async () => h.user, unauthorizedResponse: () => new Response('', { status: 401 }) }));
vi.mock('@/lib/billing-actions', () => ({ restoreIfFullyPaid: (...a) => h.restore(...a) }));
vi.mock('@/lib/notifications-db', () => ({ sendNotification: vi.fn() }));
vi.mock('@/lib/email', () => ({ sendPaymentReceiptEmail: vi.fn() }));

const { POST } = await import('@/app/api/billing/payments/route.js');
const PUT = (await import('@/app/api/billing/payments/[id]/route.js')).PUT;

const invoice = { id: 'p1', invoiceNumber: 'INV-1', username: 'budi', amount: 150000, status: 'pending', month: 10, year: 2026, ownerId: 'own1' };

beforeEach(() => {
    h.db = makeDb();
    h.user = { id: 'own1', role: 'admin', username: 'admin' };
    h.restore = vi.fn().mockResolvedValue({ restored: false, outstanding: 1 });
    h.db.customer.findFirst.mockResolvedValue({ id: 'c1', username: 'budi', ownerId: 'own1', profile: { price: 150000 }, agent: null, technician: null });
    h.db.payment.update.mockImplementation(async ({ data }) => ({ ...invoice, ...data, commissions: [] }));
});

describe('pembayaran manual', () => {
    it('nominal selalu dari tagihan, angka yang diketik diabaikan', async () => {
        h.db.payment.findFirst.mockResolvedValue(invoice);
        await POST(jsonRequest('http://x', { username: 'budi', amount: 1000, month: 10, year: 2026 }));
        expect(h.db.payment.update.mock.calls[0][0].data.amount).toBe(150000);
    });

    it('tanpa periode: melunasi tagihan PALING LAMA', async () => {
        h.db.payment.findFirst.mockResolvedValue(invoice);
        await POST(jsonRequest('http://x', { username: 'budi' }));
        const q = h.db.payment.findFirst.mock.calls[0][0];
        expect(q.orderBy).toEqual([{ year: 'asc' }, { month: 'asc' }, { date: 'asc' }]);
    });

    it('tagihan yang sudah lunas tidak bisa dibayar/diubah lagi', async () => {
        h.db.payment.findFirst.mockResolvedValue({ ...invoice, status: 'completed' });
        const res = await POST(jsonRequest('http://x', { username: 'budi', month: 10, year: 2026 }));
        expect(res.status).toBe(400);
        expect(h.db.payment.update).not.toHaveBeenCalled();
    });

    it('pencatatan bersamaan: hanya satu yang berhasil', async () => {
        h.db.payment.findFirst.mockResolvedValue(invoice);
        h.db.payment.updateMany.mockResolvedValue({ count: 0 }); // sudah diklaim proses lain
        const res = await POST(jsonRequest('http://x', { username: 'budi', month: 10, year: 2026 }));
        expect(res.status).toBe(400);
        expect(h.db.payment.update).not.toHaveBeenCalled();
    });

    it('petugas lapangan hanya untuk pelanggan tugasnya', async () => {
        h.user = { id: 'tek9', role: 'technician', ownerId: 'own1' };
        h.db.customer.findFirst.mockResolvedValue({ id: 'c1', username: 'budi', ownerId: 'own1', agentId: 'x', technicianId: 'y', profile: { price: 150000 } });
        const res = await POST(jsonRequest('http://x', { username: 'budi' }));
        expect(res.status).toBe(403);
    });

    it('setelah bayar, buka isolir hanya lewat pengecekan semua tagihan', async () => {
        h.db.payment.findFirst.mockResolvedValue(invoice);
        const res = await POST(jsonRequest('http://x', { username: 'budi', month: 10, year: 2026 }));
        const body = await res.json();
        expect(h.restore).toHaveBeenCalledWith('budi', 'own1');
        expect(body.outstandingInvoices).toBe(1);
        expect(body.connectionRestored).toBe(false);
    });
});

describe('ubah tagihan (PUT)', () => {
    const put = (body) => PUT(new Request('http://x', { method: 'PUT', body: JSON.stringify(body) }), { params: Promise.resolve({ id: 'p1' }) });

    it('tagihan lunas tidak bisa diubah', async () => {
        h.db.payment.findUnique.mockResolvedValue({ ...invoice, status: 'completed', commissions: [] });
        expect((await put({ status: 'pending' })).status).toBe(400);
    });

    it('nominal tidak bisa diubah', async () => {
        h.db.payment.findUnique.mockResolvedValue({ ...invoice, commissions: [] });
        expect((await put({ status: 'pending', amount: 1 })).status).toBe(400);
    });

    it('melunasi lewat PUT ditolak (harus lewat menu Bayar)', async () => {
        h.db.payment.findUnique.mockResolvedValue({ ...invoice, commissions: [] });
        expect((await put({ status: 'completed' })).status).toBe(400);
    });

    it('tunda: tagihan tetap utuh, tidak membuat tagihan baru', async () => {
        h.db.payment.findUnique.mockResolvedValue({ ...invoice, commissions: [] });
        h.db.payment.update.mockResolvedValue({ ...invoice, status: 'postponed' });
        const res = await put({ status: 'postponed' });
        expect(res.status).toBe(200);
        expect(h.db.payment.update.mock.calls[0][0].data).toMatchObject({ status: 'postponed', amount: 150000 });
        expect(h.db.payment.create).not.toHaveBeenCalled();
    });
});
