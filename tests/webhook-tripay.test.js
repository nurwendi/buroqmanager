import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import { makeDb } from './helpers';

const h = vi.hoisted(() => ({ db: null, restore: vi.fn() }));
vi.mock('@/lib/db', () => ({ default: new Proxy({}, { get: (_, k) => h.db[k] }) }));
vi.mock('@/lib/billing-actions', () => ({ restoreIfFullyPaid: (...a) => h.restore(...a) }));
vi.mock('@/lib/notifications-db', () => ({ sendTargetedNotificationByUsername: vi.fn() }));

const { POST } = await import('@/app/api/webhooks/tripay/route.js');
const PRIVATE_KEY = 'tripay-private-TEST';

function req(payload, sigOverride) {
    const raw = JSON.stringify(payload);
    const sig = sigOverride ?? crypto.createHmac('sha256', PRIVATE_KEY).update(raw).digest('hex');
    return new Request('http://x/api/webhooks/tripay', { method: 'POST', headers: { 'x-callback-signature': sig, 'content-type': 'application/json' }, body: raw });
}

beforeEach(() => {
    h.db = makeDb();
    h.restore = vi.fn().mockResolvedValue({ restored: false, outstanding: 1 });
    h.db.payment.findFirst.mockResolvedValue({
        id: 'pay2', invoiceNumber: 'INV2', username: 'ani', amount: 200000, status: 'pending', ownerId: 'own1',
        owner: { gatewayConfig: { serverKey: PRIVATE_KEY } },
    });
    h.db.customer.findFirst.mockResolvedValue({ username: 'ani', agent: null, technician: null });
});

describe('webhook Tripay', () => {
    it('PAID dengan nominal cukup: lunas & cek buka isolir', async () => {
        const res = await POST(req({ merchant_ref: 'pay2', status: 'PAID', total_amount: 200000, reference: 'T1' }));
        expect(res.status).toBe(200);
        expect(h.db.payment.updateMany.mock.calls[0][0].where.status).toEqual({ notIn: ['completed', 'paid'] });
        expect(h.restore).toHaveBeenCalledWith('ani', 'own1');
    });

    it('PAID tanpa nominal (0/kosong) ditolak', async () => {
        expect((await POST(req({ merchant_ref: 'pay2', status: 'PAID' }))).status).toBe(400);
        expect((await POST(req({ merchant_ref: 'pay2', status: 'PAID', total_amount: 0 }))).status).toBe(400);
        expect(h.db.payment.updateMany).not.toHaveBeenCalled();
    });

    it('PAID dengan nominal kurang ditolak', async () => {
        expect((await POST(req({ merchant_ref: 'pay2', status: 'PAID', total_amount: 150000 }))).status).toBe(400);
    });

    it('signature salah ditolak 403', async () => {
        expect((await POST(req({ merchant_ref: 'pay2', status: 'PAID', total_amount: 200000 }, 'bad'))).status).toBe(403);
    });

    it('EXPIRED tidak mengubah tagihan yang sudah lunas (dijaga di where)', async () => {
        await POST(req({ merchant_ref: 'pay2', status: 'EXPIRED' }));
        expect(h.db.payment.updateMany.mock.calls[0][0].where.status).toEqual({ notIn: ['completed', 'paid'] });
    });
});
