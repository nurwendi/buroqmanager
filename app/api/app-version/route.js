import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { readReleased, apkDownloadName } from '@/lib/app-release';
import { maybeNotifyAppUpdate } from '@/lib/app-update-notify';

export const dynamic = 'force-dynamic';

// Versi terbaru ditulis otomatis oleh "buroq.bat" (menu Rilis) ke data/app-versions.json di server
// saat APK diunggah, sehingga tidak perlu mengubah kode setiap rilis. Nilai di bawah hanya cadangan dan
// harus sama dengan APK yang sudah ada di server (jangan lebih tinggi, agar tidak menawarkan APK lama).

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
        'Latar batik baru dan tampilan lebih rapi',
        'Teks lebih mudah dibaca di mode gelap maupun terang',
        'Perbaikan kecil dan peningkatan kestabilan',
    ];
    const adminNotes = [
        'Peta pelanggan dengan ikon sinyal, ringkasan, dan tampilan satelit',
        'Latar batik baru; istilah komisi menjadi fee',
        'Harga paket otomatis memakai titik ribuan',
        'Balas chat langsung dari notifikasi, perbaikan kestabilan',
    ];

    maybeNotifyAppUpdate(); // push 'update tersedia' sekali per rilis (tidak ditunggu)
    const released = readReleased();
    const apps = {
        customer: {
            appId: 'com.buroq.customer',
            appName: 'Buroq Portal',
            version: '1.3.6',
            versionCode: 30,
            downloadUrl: 'https://bbs.buroqnet.id/portal-app.apk',
            fileName: apkDownloadName('customer', released),
            notes: customerNotes,
            releaseNotes: customerNotes.join('. ') + '.',
            forceUpdate: false,
            ...(released.customer || {})
        },
        admin: {
            appId: 'com.buroq.manager',
            appName: 'Buroq Manager',
            version: '1.3.6',
            versionCode: 39,
            downloadUrl: 'https://bbs.buroqnet.id/billing-app.apk',
            fileName: apkDownloadName('admin', released),
            notes: adminNotes,
            releaseNotes: adminNotes.join('. ') + '.',
            forceUpdate: false,
            ...(released.admin || {})
        }
    };

    if (appId === 'admin' || appId === 'com.buroq.manager' || appId === 'manager') {
        return NextResponse.json(apps.admin);
    }

    return NextResponse.json(apps.customer);
}
