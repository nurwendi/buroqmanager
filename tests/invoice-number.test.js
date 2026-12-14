import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeDb } from './helpers';

const h = vi.hoisted(() => ({ db: null }));
vi.mock('@/lib/db', () => ({ default: new Proxy({}, { get: (_, k) => h.db[k] }) }));

const { nextInvoiceNumber, reserveInvoiceSeq, formatInvoiceNumber } = await import('@/lib/invoice-number');

beforeEach(() => { h.db = makeDb(); });

describe('penomoran invoice', () => {
    it('format rapi: INV/YY/MM(periode)/ID/NNNNNN tanpa akhiran acak', () => {
        expect(formatInvoiceNumber({ year: 2026, month: 11, customerId: 'C001', seq: 245 })).toBe('INV/26/12/C001/000245');
        expect(formatInvoiceNumber({ year: 2027, month: 0, customerId: 'A B/1', seq: 1 })).toBe('INV/27/01/A-B-1/000001');
    });

    it('nomor berurutan per owner per tahun', async () => {
        const a = await nextInvoiceNumber({ ownerId: 'own1', year: 2026, month: 11, customerId: 'C001' });
        const b = await nextInvoiceNumber({ ownerId: 'own1', year: 2026, month: 11, customerId: 'C002' });
        const c = await nextInvoiceNumber({ ownerId: 'own2', year: 2026, month: 11, customerId: 'C009' });
        expect([a, b, c]).toEqual(['INV/26/12/C001/000001', 'INV/26/12/C002/000002', 'INV/26/12/C009/000001']);
    });

    it('melanjutkan dari nomor terbesar yang sudah ada (data lama, termasuk berakhiran acak)', async () => {
        h.db.payment.findMany.mockResolvedValue([
            { invoiceNumber: 'INV/26/10/C001/000120-K7MP' },
            { invoiceNumber: 'INV/26/11/C002/000098' },
            { invoiceNumber: 'manual-lama' },
        ]);
        expect(await nextInvoiceNumber({ ownerId: 'own1', year: 2026, month: 11, customerId: 'C003' })).toBe('INV/26/12/C003/000121');
    });

    it('nomor tidak pernah dipakai ulang walau tagihan dihapus', async () => {
        await reserveInvoiceSeq('own1', 2026, 5);       // 1..5
        h.db.payment.findMany.mockResolvedValue([]);    // seolah semua dihapus
        expect(await reserveInvoiceSeq('own1', 2026, 1)).toBe(6);
    });

    it('alokasi blok untuk tagihan bulanan', async () => {
        expect(await reserveInvoiceSeq('own1', 2026, 300)).toBe(1);
        expect(await reserveInvoiceSeq('own1', 2026, 1)).toBe(301);
    });

    it('banyak permintaan bersamaan: semua nomor unik', async () => {
        const nums = await Promise.all(Array.from({ length: 50 }, (_, i) =>
            nextInvoiceNumber({ ownerId: 'own1', year: 2026, month: 11, customerId: `C${i}` })));
        const seqs = nums.map((n) => n.split('/').pop());
        expect(new Set(seqs).size).toBe(50);
    });
});
