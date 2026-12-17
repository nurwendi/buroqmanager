import { NextResponse } from 'next/server';

/**
 * ============================================================================
 * APP VERSION CHECK ENDPOINT (/api/app-version)
 * ============================================================================
 * Mengembalikan informasi versi rilis terbaru untuk aplikasi Android:
 * 1. com.buroq.customer (portal-app.apk)
 * 2. com.buroq.manager  (billing-app.apk)
 *
 * Aplikasi Android akan memanggil endpoint ini saat startup. Jika versionCode
 * di server lebih tinggi daripada versionCode yang terpasang di HP pengguna,
 * aplikasi akan otomatis menampilkan modal popup pembaruan (update) dengan
 * tombol langsung unduh dan pasang (install) APK terbaru.
 * ============================================================================
 */

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const appId = searchParams.get('appId') || 'customer'; // 'customer' | 'admin' | 'com.buroq.customer' | 'com.buroq.manager'

    // notes: daftar poin (ditampilkan di halaman Tentang); releaseNotes: teks gabungan untuk aplikasi versi lama
    const customerNotes = [
        'Halaman Tentang baru: versi terbaca otomatis dan catatan pembaruan',
        'Panduan singkat untuk pelanggan baru di beranda',
        'Notifikasi tidak lagi muncul ulang setelah login ulang, dan dilepas saat logout',
        'Mode gelap mengikuti pengaturan HP',
    ];
    const adminNotes = [
        'Fitur Tunda Bayar & Batalkan Tunda tersedia di menu Tagihan, Tagihan Belum Bayar, Detail Pelanggan, dan Form Bayar',
        'Perbaikan tampilan status Tagihan Lunas & Riwayat Transaksi sesuai status sebenarnya',
        'Grup chat Buroq Group (pin atas) dan Grup Admin dengan ikon baru',
        'Pendaftaran & manajemen Teknisi disatukan penuh tanpa sisa opsi Agen/Sales',
        'Balas chat langsung dari notifikasi & widget tema transparan/terang/gelap/sistem',
    ];

    const apps = {
        customer: {
            appId: 'com.buroq.customer',
            appName: 'Buroq Portal',
            version: '1.2.7',
            versionCode: 22,
            downloadUrl: 'https://bbs.buroqnet.id/portal-app.apk',
            fileName: 'portal-app.apk',
            notes: customerNotes,
            releaseNotes: customerNotes.join('. ') + '.',
            forceUpdate: false
        },
        admin: {
            appId: 'com.buroq.manager',
            appName: 'Buroq Manager',
            version: '1.2.8',
            versionCode: 31,
            downloadUrl: 'https://bbs.buroqnet.id/billing-app.apk',
            fileName: 'billing-app.apk',
            notes: adminNotes,
            releaseNotes: adminNotes.join('. ') + '.',
            forceUpdate: false
        }
    };

    if (appId === 'admin' || appId === 'com.buroq.manager' || appId === 'manager') {
        return NextResponse.json(apps.admin);
    }

    return NextResponse.json(apps.customer);
}
