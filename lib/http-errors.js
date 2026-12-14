import { NextResponse } from 'next/server';

/**
 * Respons 500 yang seragam. Pesan error operasional (mis. router tidak terjangkau) tetap ditampilkan
 * karena berguna bagi admin, tetapi detail internal database/kode (Prisma, SQL, stack) disembunyikan.
 */
const GENERIC = 'Terjadi kesalahan di server. Coba lagi beberapa saat atau hubungi admin.';

export function isSafeErrorMessage(error) {
    const msg = String(error?.message || '');
    if (!msg || msg.length > 300) return false;
    if (String(error?.name || '').startsWith('Prisma') || error?.clientVersion) return false;
    if (/prisma|invocation|\bSELECT\b|\bINSERT\b|relation "|column "|constraint|\bat \S+:\d+|node_modules|ENOENT|EACCES|JWT_SECRET/i.test(msg)) return false;
    return true;
}

export function serverError(error, fallback = GENERIC) {
    console.error('[api]', error);
    return NextResponse.json({ error: isSafeErrorMessage(error) ? error.message : fallback }, { status: 500 });
}
