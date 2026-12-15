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
        'Balas chat langsung dari notifikasi, seperti WhatsApp',
        'Notifikasi tidak muncul ulang setelah login ulang; notifikasi akun lain tidak masuk lagi setelah ganti akun',
        'Sales dan teknisi disatukan menjadi role Teknisi, dengan satu komisi',
        'Angka Total/Online/Offline sama di dashboard, widget, dan daftar pelanggan',
        'Widget layar utama: tema transparan, terang, gelap, atau ikuti sistem',
        "Panduan 'Mulai di sini' untuk admin dan teknisi, serta halaman Tentang baru",
        'Lebih hemat baterai: pengecekan berkala dikurangi',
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
            version: '1.2.7',
            versionCode: 30,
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
