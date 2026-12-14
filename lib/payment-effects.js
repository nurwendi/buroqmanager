import db from './db.js';
import { restoreIfFullyPaid } from './billing-actions.js';

/**
 * Langkah SETELAH pembayaran tercatat lunas — dipakai SEMUA jalur pembayaran
 * (bayar manual, tandai lunas massal, Midtrans, Tripay) agar perilakunya sama:
 *   1. buka isolir bila seluruh tagihan pelanggan sudah lunas
 *   2. struk WhatsApp            (tidak menunggu; gateway lambat tidak menghambat)
 *   3. notifikasi di aplikasi pelanggan
 *   4. struk email (jika pelanggan punya email)
 * Kegagalan langkah 2–4 tidak membatalkan pembayaran.
 *
 * @returns {{ restored: boolean, outstanding: number }}
 */
export async function afterPaymentCompleted({ username, ownerId, payment, customer = undefined, source = 'manual' }) {
    let restoreInfo = { restored: false, outstanding: 0 };
    try {
        restoreInfo = await restoreIfFullyPaid(username, ownerId);
    } catch (err) {
        console.warn(`[payment:${source}] Gagal cek buka isolir:`, err?.message);
    }

    import('./wa-notify.js')
        .then(({ sendPaymentReceiptWhatsApp }) => sendPaymentReceiptWhatsApp({
            username, ownerId, payment, outstanding: restoreInfo.outstanding, restored: restoreInfo.restored,
        }))
        .catch(() => {});

    // Data pelanggan untuk notifikasi & email (dipakai dari pemanggil bila sudah ada)
    let cust = customer;
    if (cust === undefined) {
        cust = await db.customer.findFirst({
            where: { username, ...(ownerId ? { ownerId } : {}) },
            select: { id: true, name: true, email: true },
        }).catch(() => null);
    }

    if (cust?.id) {
        try {
            const { sendNotification } = await import('./notifications-db.js');
            const amountStr = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' }).format(Number(payment.amount));
            await sendNotification({
                title: 'Pembayaran Berhasil',
                message: restoreInfo.outstanding > 0
                    ? `Pembayaran sebesar ${amountStr} untuk Invoice ${payment.invoiceNumber} telah diterima. Masih ada ${restoreInfo.outstanding} tagihan belum lunas; koneksi aktif kembali setelah semua tagihan dibayar.`
                    : `Pembayaran sebesar ${amountStr} untuk Invoice ${payment.invoiceNumber} telah diterima. Terima kasih!${restoreInfo.restored ? ' Koneksi Anda aktif kembali.' : ''}`,
                type: 'success',
                ownerId,
                recipients: [{ customerId: cust.id }],
            });
        } catch (err) {
            console.error(`[payment:${source}] Gagal kirim notifikasi:`, err?.message);
        }
    }

    if (cust?.email) {
        try {
            const { sendPaymentReceiptEmail } = await import('./email.js');
            await sendPaymentReceiptEmail(cust.email, {
                invoiceNumber: payment.invoiceNumber,
                customerName: cust.name,
                amount: payment.amount,
                date: payment.date,
            });
        } catch (err) {
            console.error(`[payment:${source}] Gagal kirim email:`, err?.message);
        }
    }

    return restoreInfo;
}
