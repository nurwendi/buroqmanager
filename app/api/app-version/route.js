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
        'Tema baru Hitam AMOLED + Emas Elegan dengan sudut kartu lebih tegas',
        'Geser layar (swipe kiri/kanan) untuk berpindah antar tab dengan mulus',
        'Ringkasan tagihan & status tunda bayar lebih lengkap',
        'Halaman Tentang baru & mode gelap mengikuti pengaturan HP',
    ];
    const adminNotes = [
        'Tema baru Hitam AMOLED + Emas Elegan dengan sudut kartu lebih tegas',
        'Geser layar (swipe kiri/kanan) untuk berpindah antar tab dengan mulus',
        'Fitur Tunda Bayar & Batalkan Tunda serta perbaikan status Tagihan Lunas',
        'Grup chat Buroq Group & Grup Admin ter-pin di atas dengan ikon baru',
        'Manajemen Teknisi terpadu & reboot Buroq ACS dengan pesan status jelas',
    ];

    const apps = {
        customer: {
            appId: 'com.buroq.customer',
            appName: 'Buroq Portal',
            version: '1.2.8',
            versionCode: 23,
            downloadUrl: 'https://bbs.buroqnet.id/portal-app.apk',
            fileName: 'portal-app.apk',
            notes: customerNotes,
            releaseNotes: customerNotes.join('. ') + '.',
            forceUpdate: false
        },
        admin: {
            appId: 'com.buroq.manager',
            appName: 'Buroq Manager',
            version: '1.2.9',
            versionCode: 32,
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
