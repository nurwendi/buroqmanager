import db from '@/lib/db';

/**
 * Penomoran invoice tunggal untuk SEMUA jalur (tagihan bulanan, pembayaran manual, pembayaran online).
 *
 * Format: INV/<YY>/<MM>/<ID Pelanggan>/<NNNNNN>
 *   YY/MM  = PERIODE tagihan (bukan tanggal hari ini)
 *   NNNNNN = nomor urut per owner per tahun, dari penghitung atomik (tabel InvoiceCounter)
 *
 * Penghitung dimulai dari nomor urut terbesar yang sudah ada, sehingga nomor tidak pernah dipakai ulang
 * walaupun ada tagihan yang dihapus, dan aman saat beberapa proses membuat tagihan bersamaan.
 */
const SEQ_RE = /^INV\/\d{2}\/\d{2}\/.+\/(\d{1,9})(?:-[A-Z0-9]+)?$/;

function ownerKeyOf(ownerId) {
    return ownerId || 'global';
}

/** Nomor urut terbesar yang sudah dipakai untuk owner+tahun (dari data lama). */
async function currentMaxSeq(ownerId, year) {
    const rows = await db.payment.findMany({
        where: { year, ...(ownerId ? { ownerId } : {}) },
        select: { invoiceNumber: true },
    });
    let max = 0;
    for (const r of rows) {
        const m = SEQ_RE.exec(r.invoiceNumber || '');
        if (m) max = Math.max(max, parseInt(m[1], 10));
    }
    return max;
}

/** Ambil `count` nomor urut berturut-turut secara atomik. Mengembalikan nomor pertama. */
export async function reserveInvoiceSeq(ownerId, year, count = 1) {
    const ownerKey = ownerKeyOf(ownerId);
    const where = { ownerKey_year: { ownerKey, year } };
    for (let attempt = 0; attempt < 3; attempt++) {
        const existing = await db.invoiceCounter.findUnique({ where });
        if (existing) {
            const updated = await db.invoiceCounter.update({ where, data: { last: { increment: count } } });
            return updated.last - count + 1;
        }
        try {
            const base = await currentMaxSeq(ownerId, year);
            const created = await db.invoiceCounter.create({ data: { ownerKey, year, last: base + count } });
            return created.last - count + 1;
        } catch (e) {
            // Proses lain membuat penghitung bersamaan (unique conflict): ulangi lewat jalur update
            if (e?.code !== 'P2002') throw e;
        }
    }
    throw new Error('Gagal mengalokasikan nomor invoice');
}

export function formatInvoiceNumber({ year, month, customerId, seq }) {
    const yy = String(year).slice(-2);
    const mm = String((month ?? 0) + 1).padStart(2, '0'); // month 0-11
    const cust = String(customerId || 'CUST').replace(/[\s/]+/g, '-');
    return `INV/${yy}/${mm}/${cust}/${String(seq).padStart(6, '0')}`;
}

/** Satu nomor invoice baru untuk periode tertentu. */
export async function nextInvoiceNumber({ ownerId, year, month, customerId }) {
    const seq = await reserveInvoiceSeq(ownerId, year, 1);
    return formatInvoiceNumber({ year, month, customerId, seq });
}
