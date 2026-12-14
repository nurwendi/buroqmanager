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
            version: '1.2.4',
            versionCode: 19,
            downloadUrl: 'https://bbs.buroqnet.id/portal-app.apk',
            fileName: 'portal-app.apk',
            releaseNotes: 'Dukungan mode gelap otomatis mengikuti pengaturan HP, penyimpanan token login terenkripsi, format Rupiah id-ID, pelaporan error otomatis, perbaikan tampilan dashboard & kartu tagihan, serta kompresi ikon aplikasi.',
            forceUpdate: false
        },
        admin: {
            appId: 'com.buroq.manager',
            appName: 'Buroq Manager',
            version: '1.2.4',
            versionCode: 27,
            downloadUrl: 'https://bbs.buroqnet.id/billing-app.apk',
            fileName: 'billing-app.apk',
            releaseNotes: 'Dukungan mode gelap otomatis mengikuti pengaturan HP, format Rupiah & tanggal id-ID, tampilan pop-up seragam (GlassAlert) di seluruh layar, serta pelaporan error otomatis ke server.',
            forceUpdate: false
        }
    };

    if (appId === 'admin' || appId === 'com.buroq.manager' || appId === 'manager') {
        return NextResponse.json(apps.admin);
    }

    return NextResponse.json(apps.customer);
}
