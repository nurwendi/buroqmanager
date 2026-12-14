import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeDb } from './helpers';

const h = vi.hoisted(() => ({ db: null }));
vi.mock('@/lib/db', () => ({ default: new Proxy({}, { get: (_, k) => h.db[k] }) }));
vi.mock('@/lib/mikrotik.js', () => ({ getAllActiveUsers: vi.fn(async () => []), getPppoeProfiles: vi.fn(async () => []) }));

const { generateInvoices } = await import('@/lib/billing');

beforeEach(() => {
    h.db = makeDb();
    h.db.customer.findMany.mockResolvedValue([
        { username: 'budi', customerId: 'C001', ownerId: 'own1', profile: { name: '20M', price: 150000 } },
        { username: 'ani', customerId: 'C002', ownerId: 'own1', profile: { name: '10M', price: 100000 } },
        { username: 'gratis', customerId: 'C003', ownerId: 'own1', profile: null },
    ]);
});

describe('pembuatan tagihan bulanan', () => {
    it('setiap periode punya tagihan sendiri: tunggakan bulan lalu TIDAK digabung', async () => {
        h.db.payment.findMany.mockResolvedValue([]); // belum ada tagihan bulan ini
        const r = await generateInvoices(11, 2026, 'r1', 'own1');
        expect(r.success).toBe(true);
        expect(r.generated).toBe(2);
        const data = h.db.payment.createMany.mock.calls[0][0].data;
        expect(data.find(d => d.username === 'budi').amount).toBe(150000);
        expect(data.every(d => d.status === 'pending' && d.month === 11 && d.year === 2026)).toBe(true);
        expect(data.every(d => d.invoiceNumber.startsWith('INV/26/12/'))).toBe(true);
        // nomor rapi & berurutan, tanpa akhiran acak
        expect(data.map(d => d.invoiceNumber)).toEqual(['INV/26/12/C001/000001', 'INV/26/12/C002/000002']);
        // tidak ada tagihan lama yang diubah menjadi "merged"
        expect(h.db.payment.updateMany).not.toHaveBeenCalled();
    });

    it('pelanggan yang sudah punya tagihan bulan ini dilewati', async () => {
        h.db.payment.findMany.mockResolvedValue([{ id: 'x', username: 'budi', ownerId: 'own1' }]);
        const r = await generateInvoices(11, 2026, 'r1', 'own1');
        expect(r.generated).toBe(1);
        expect(h.db.payment.createMany.mock.calls[0][0].data.map(d => d.username)).toEqual(['ani']);
    });

    it('pelanggan tanpa harga paket dilewati (tidak membuat tagihan Rp 0)', async () => {
        const r = await generateInvoices(11, 2026, 'r1', 'own1');
        expect(r.skipped).toBe(1);
    });
});
