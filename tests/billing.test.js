import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeDb } from './helpers';

const h = vi.hoisted(() => ({ db: null, secrets: [], profiles: [], routerCalls: [] }));
vi.mock('@/lib/db', () => ({ default: new Proxy({}, { get: (_, k) => h.db[k] }) }));
vi.mock('@/lib/mikrotik', () => ({
    getMikrotikClient: vi.fn(async () => ({ write: async (cmd) => { h.routerCalls.push(cmd); return []; } })),
}));
vi.mock('@/lib/config', () => ({ getConfig: vi.fn(async () => ({ connections: [] })) }));
vi.mock('@/lib/auto-drop', () => ({ isIsolationProfile: () => false }));

const { restoreIfFullyPaid, countOutstandingInvoices } = await import('@/lib/billing-actions');
const { getCustomerBillingSummary } = await import('@/lib/billing-summary');

beforeEach(() => { h.db = makeDb(); h.routerCalls = []; });

describe('buka isolir hanya jika semua tagihan lunas', () => {
    it('masih ada tunggakan: isolir TIDAK dibuka', async () => {
        h.db.payment.count.mockResolvedValue(2);
        const r = await restoreIfFullyPaid('budi', 'own1');
        expect(r).toEqual({ restored: false, outstanding: 2 });
        expect(h.db.customer.findFirst).not.toHaveBeenCalled();
    });

    it('tagihan ditunda/batal/gabungan tidak dihitung sebagai tunggakan', async () => {
        await countOutstandingInvoices('budi', 'own1');
        const where = h.db.payment.count.mock.calls[0][0].where;
        expect(where.status.notIn).toEqual(expect.arrayContaining(['completed', 'paid', 'merged', 'cancelled', 'postponed']));
        expect(where).toMatchObject({ username: 'budi', ownerId: 'own1' });
    });

    it('semua lunas: proses buka isolir dijalankan', async () => {
        h.db.payment.count.mockResolvedValue(0);
        h.db.customer.findFirst.mockResolvedValue(null);
        const r = await restoreIfFullyPaid('budi', 'own1');
        expect(r).toEqual({ restored: true, outstanding: 0 });
        expect(h.db.customer.findFirst).toHaveBeenCalled();
    });
});

describe('ringkasan tagihan', () => {
    it('menjumlah per status, tagihan ditunda tetap utang tapi bukan risiko isolir', async () => {
        h.db.payment.findMany.mockResolvedValue([
            { id: '1', invoiceNumber: 'A', amount: 100000, status: 'postponed', month: 9, year: 2026 },
            { id: '2', invoiceNumber: 'B', amount: 100000, status: 'completed', month: 10, year: 2026 },
            { id: '3', invoiceNumber: 'C', amount: 120000, status: 'postponed', month: 11, year: 2026 },
        ]);
        const s = await getCustomerBillingSummary('budi', 'own1');
        expect(s.postponedCount).toBe(2);
        expect(s.totalOutstanding).toBe(220000);
        expect(s.isolationRisk).toBe(false);
        expect(s.nextInvoiceToPay).toBe('A');
        expect(s.outstandingInvoices.map(i => i.period)).toEqual(['10/2026', '12/2026']);
    });

    it('ada tagihan belum bayar biasa: risiko isolir', async () => {
        h.db.payment.findMany.mockResolvedValue([{ id: '1', invoiceNumber: 'A', amount: 100000, status: 'pending', month: 11, year: 2026 }]);
        const s = await getCustomerBillingSummary('budi');
        expect(s).toMatchObject({ unpaidCount: 1, unpaidAmount: 100000, isolationRisk: true });
    });
});
