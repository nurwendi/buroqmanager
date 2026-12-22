/** Template pesan WhatsApp (Bahasa Indonesia). Ubah teks di sini sesuai gaya bahasa perusahaan. */
const rupiah = (n) => `Rp ${Number(n || 0).toLocaleString('id-ID')}`;
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const period = (p) => `${MONTHS[p.month] || ''} ${p.year || ''}`.trim();
const company = () => process.env.WA_COMPANY_NAME || 'Buroq Sarana Informatika';

export function reminderMessage({ name, customerId, invoices, total, daysLeft }) {
    const list = invoices.map((i) => `• ${period(i)}: ${rupiah(i.amount)}`).join('\n');
    return [
        `Halo ${name || 'Pelanggan'} (ID ${customerId}),`,
        '',
        `Ini pengingat tagihan internet Anda yang akan jatuh tempo ${daysLeft} hari lagi:`,
        list,
        `Total: *${rupiah(total)}*`,
        '',
        'Bayar mudah lewat aplikasi pelanggan atau ke teknisi kami agar layanan tetap lancar.',
        'Abaikan pesan ini jika sudah membayar. Terima kasih.',
        `— ${company()}`,
    ].join('\n');
}

export function isolatedMessage({ name, customerId, total }) {
    return [
        `Halo ${name || 'Pelanggan'} (ID ${customerId}),`,
        '',
        `Layanan internet Anda sementara dinonaktifkan karena masih ada tagihan ${rupiah(total)} yang belum dibayar.`,
        'Layanan aktif kembali otomatis setelah semua tagihan lunas. Bayar lewat aplikasi pelanggan atau hubungi teknisi kami.',
        '',
        `— ${company()}`,
    ].join('\n');
}

export function receiptMessage({ name, invoiceNumber, amount, paidPeriod, outstanding, restored }) {
    return [
        `Terima kasih ${name || 'Pelanggan'},`,
        '',
        `Pembayaran *${rupiah(amount)}* untuk tagihan ${paidPeriod ? period(paidPeriod) : ''} (${invoiceNumber}) telah kami terima.`,
        outstanding > 0
            ? `Masih ada ${outstanding} tagihan lain yang belum lunas. Layanan aktif kembali setelah semua tagihan dibayar.`
            : restored ? 'Semua tagihan lunas. Layanan Anda sudah aktif kembali.' : 'Semua tagihan Anda sudah lunas.',
        '',
        `— ${company()}`,
    ].join('\n');
}
