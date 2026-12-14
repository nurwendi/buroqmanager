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

    const apps = {
        customer: {
            appId: 'com.buroq.customer',
            appName: 'Buroq Pelanggan',
            version: '1.2.3',
            versionCode: 18,
            downloadUrl: 'https://bbs.buroqnet.id/portal-app.apk',
            fileName: 'portal-app.apk',
            releaseNotes: 'Translasi penuh Bahasa Indonesia & Inggris di seluruh halaman, menu, tiket bantuan, dan notifikasi, serta optimalisasi Buroq ACS.',
            forceUpdate: false
        },
        admin: {
            appId: 'com.buroq.manager',
            appName: 'Buroq Manager',
            version: '1.2.3',
            versionCode: 26,
            downloadUrl: 'https://bbs.buroqnet.id/billing-app.apk',
            fileName: 'billing-app.apk',
            releaseNotes: 'Translasi penuh Bahasa Indonesia & Inggris di seluruh layar, menu, tab navigasi, monitor PPPoE, tiket gangguan, dan pengaturan.',
            forceUpdate: false
        }
    };

    if (appId === 'admin' || appId === 'com.buroq.manager' || appId === 'manager') {
        return NextResponse.json(apps.admin);
    }

    return NextResponse.json(apps.customer);
}
