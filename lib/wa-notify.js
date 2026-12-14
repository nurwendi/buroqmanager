import db from '@/lib/db';
import { isWhatsAppConfigured, sendWhatsApp, sendDelay } from '@/lib/whatsapp';
import { reminderMessage, isolatedMessage, receiptMessage } from '@/lib/wa-messages';

const UNPAID = ['pending', 'unpaid', 'failed', 'challenge']; // tagihan DITUNDA tidak diingatkan

/**
 * Pengingat harian (dipanggil penjadwal 09:00 WIB):
 *  - H-3 sebelum tanggal isolir owner: pengingat jatuh tempo
 *  - Hari isolir (setelah proses isolir 01:00): pemberitahuan layanan dinonaktifkan
 */
export async function sendDailyWhatsAppReminders(today = new Date()) {
    if (!isWhatsAppConfigured()) return { sent: 0, skipped: 'not-configured' };
    const owners = await db.user.findMany({
        where: { isAutoIsolationEnabled: true, autoIsolationDate: { gt: 0 } },
        select: { id: true, autoIsolationDate: true },
    });
    let sent = 0;
    for (const owner of owners) {
        const isoDate = new Date(today.getFullYear(), today.getMonth(), owner.autoIsolationDate);
        const daysLeft = Math.round((isoDate.setHours(0, 0, 0, 0) - new Date(today).setHours(0, 0, 0, 0)) / 86400000);
        if (daysLeft !== 3 && daysLeft !== 0) continue;

        const unpaid = await db.payment.findMany({
            where: { ownerId: owner.id, status: { in: UNPAID } },
            orderBy: [{ year: 'asc' }, { month: 'asc' }],
            select: { username: true, amount: true, month: true, year: true },
        });
        const byUser = new Map();
        for (const p of unpaid) {
            if (!byUser.has(p.username)) byUser.set(p.username, []);
            byUser.get(p.username).push(p);
        }
        if (!byUser.size) continue;

        const customers = await db.customer.findMany({
            where: { ownerId: owner.id, username: { in: [...byUser.keys()] } },
            select: { username: true, customerId: true, name: true, phone: true },
        });
        for (const c of customers) {
            const invoices = byUser.get(c.username) || [];
            const total = invoices.reduce((t, i) => t + (Number(i.amount) || 0), 0);
            const message = daysLeft === 3
                ? reminderMessage({ name: c.name, customerId: c.customerId, invoices, total, daysLeft })
                : isolatedMessage({ name: c.name, customerId: c.customerId, total });
            const r = await sendWhatsApp(c.phone, message);
            if (r.ok) { sent++; await sendDelay(); }
        }
    }
    return { sent };
}

/** Bukti bayar via WhatsApp. Aman dipanggil di mana saja: tidak pernah melempar error. */
export async function sendPaymentReceiptWhatsApp({ username, ownerId, payment, outstanding = 0, restored = false }) {
    try {
        if (!isWhatsAppConfigured()) return;
        const c = await db.customer.findFirst({
            where: { OR: [{ username }, { customerId: username }], ...(ownerId ? { ownerId } : {}) },
            select: { name: true, phone: true },
        });
        if (!c?.phone) return;
        await sendWhatsApp(c.phone, receiptMessage({
            name: c.name,
            invoiceNumber: payment.invoiceNumber,
            amount: payment.amount,
            paidPeriod: { month: payment.month, year: payment.year },
            outstanding,
            restored,
        }));
    } catch (e) {
        console.warn('[WhatsApp] Bukti bayar gagal:', e.message);
    }
}
