import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import { makeDb, jsonRequest } from './helpers';

const h = vi.hoisted(() => ({ db: null, restore: vi.fn() }));
vi.mock('@/lib/db', () => ({ default: new Proxy({}, { get: (_, k) => h.db[k] }) }));
vi.mock('@/lib/billing-actions', () => ({ restoreIfFullyPaid: (...a) => h.restore(...a) }));
vi.mock('@/lib/notifications-db', () => ({ sendTargetedNotificationByUsername: vi.fn() }));

const { POST } = await import('@/app/api/webhooks/midtrans/route.js');

const SERVER_KEY = 'SB-Mid-server-TEST';
const sign = (o, s, g) => crypto.createHash('sha512').update(`${o}${s}${g}${SERVER_KEY}`).digest('hex');
const payment = {
    id: 'pay1', invoiceNumber: 'INV/26/12/C1/000001-ABCD', username: 'budi', amount: 150000, status: 'pending',
    ownerId: 'own1', date: new Date(), owner: { gatewayConfig: { serverKey: SERVER_KEY } },
};
const body = (over = {}) => {
    const b = { order_id: 'pay1-1700', status_code: '200', gross_amount: '150000.00', transaction_status: 'settlement', payment_type: 'qris', ...over };
    b.signature_key = over.signature_key ?? sign(b.order_id, b.status_code, b.gross_amount);
    return b;
};

beforeEach(() => {
    h.db = makeDb();
    h.restore = vi.fn().mockResolvedValue({ restored: true, outstanding: 0 });
    h.db.payment.findUnique.mockResolvedValue(payment);
    h.db.customer.findFirst.mockResolvedValue({
        username: 'budi',
        agent: { id: 'a1', username: 'agen', role: 'agent', isAgent: true, agentRate: 10 },
        technician: null,
    });
});

describe('webhook Midtrans', () => {
    it('pembayaran sah: tagihan lunas atomik, komisi dibuat, isolir dicek', async () => {
        const res = await POST(jsonRequest('http://x/api/webhooks/midtrans', body()));
        expect(res.status).toBe(200);
        const upd = h.db.payment.updateMany.mock.calls[0][0];
        expect(upd.where).toEqual({ id: 'pay1', status: { notIn: ['completed', 'paid'] } });
        expect(upd.data.status).toBe('completed');
        expect(h.db.commission.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ paymentId: 'pay1', amount: 15000 })] });
        expect(h.restore).toHaveBeenCalledWith('budi', 'own1');
    });

    it('callback ganda (sudah diklaim proses lain): tidak membuat komisi lagi', async () => {
        h.db.payment.updateMany.mockResolvedValue({ count: 0 });
        const res = await POST(jsonRequest('http://x', body()));
        expect((await res.json()).message).toBe('Already completed');
        expect(h.db.commission.createMany).not.toHaveBeenCalled();
        expect(h.restore).not.toHaveBeenCalled();
    });

    it('signature salah ditolak 403 tanpa mengubah data', async () => {
        const res = await POST(jsonRequest('http://x', body({ signature_key: 'f'.repeat(128) })));
        expect(res.status).toBe(403);
        expect(h.db.payment.updateMany).not.toHaveBeenCalled();
    });

    it('nominal kurang dari tagihan ditolak', async () => {
        const res = await POST(jsonRequest('http://x', body({ gross_amount: '1000.00' })));
        expect(res.status).toBe(400);
        expect(h.db.payment.updateMany).not.toHaveBeenCalled();
    });

    it('tagihan yang sudah lunas tidak diproses ulang', async () => {
        h.db.payment.findUnique.mockResolvedValue({ ...payment, status: 'completed' });
        const res = await POST(jsonRequest('http://x', body()));
        expect((await res.json()).message).toBe('Already completed');
        expect(h.db.payment.updateMany).not.toHaveBeenCalled();
    });

    it('status expire: tagihan tidak dijadikan lunas & isolir tidak dibuka', async () => {
        await POST(jsonRequest('http://x', body({ transaction_status: 'expire' })));
        expect(h.db.payment.updateMany.mock.calls[0][0].data.status).toBe('failed');
        expect(h.restore).not.toHaveBeenCalled();
    });
});
