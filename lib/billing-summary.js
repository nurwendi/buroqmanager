import db from '@/lib/db';

const UNPAID_STATUSES = ['pending', 'unpaid', 'failed', 'challenge'];

/**
 * Ringkasan tagihan satu pelanggan: semua periode, dikelompokkan per status.
 * Tagihan ditunda tetap dihitung sebagai utang (totalOutstanding), tapi tidak menyebabkan isolir.
 */
export async function getCustomerBillingSummary(username, ownerId = null) {
    const payments = await db.payment.findMany({
        where: { username, ...(ownerId ? { ownerId } : {}) },
        orderBy: [{ year: 'asc' }, { month: 'asc' }, { date: 'asc' }],
        select: {
            id: true, invoiceNumber: true, amount: true, status: true,
            month: true, year: true, date: true, method: true, notes: true
        }
    });

    const sum = (list) => list.reduce((t, p) => t + (Number(p.amount) || 0), 0);
    const unpaid = payments.filter(p => UNPAID_STATUSES.includes(p.status));
    const postponed = payments.filter(p => p.status === 'postponed');
    const paid = payments.filter(p => p.status === 'completed' || p.status === 'paid');
    const outstanding = [...unpaid, ...postponed].sort((a, b) => (a.year - b.year) || (a.month - b.month));

    const toItem = (p) => ({
        id: p.id,
        invoiceNumber: p.invoiceNumber,
        period: `${String((p.month ?? 0) + 1).padStart(2, '0')}/${p.year}`,
        month: p.month,
        year: p.year,
        amount: Number(p.amount) || 0,
        status: p.status,
        date: p.date
    });

    return {
        unpaidCount: unpaid.length,
        unpaidAmount: sum(unpaid),
        postponedCount: postponed.length,
        postponedAmount: sum(postponed),
        paidCount: paid.length,
        paidAmount: sum(paid),
        totalOutstanding: sum(outstanding),
        outstandingInvoices: outstanding.map(toItem), // urut dari yang paling lama
        nextInvoiceToPay: outstanding[0]?.invoiceNumber || null,
        // Isolir hanya jika ada tagihan belum lunas yang TIDAK ditunda
        isolationRisk: unpaid.length > 0
    };
}
