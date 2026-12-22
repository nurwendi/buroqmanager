import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { loadReceiptPublic } from '@/lib/receipt-verify';

export const dynamic = 'force-dynamic';

// Publik: cek keaslian struk dari kode QR. Token ditandatangani, data yang dikirim disamarkan.
export async function GET(_req, { params }) {
    const { token } = await params;
    const data = await loadReceiptPublic(db, token);
    if (!data) return NextResponse.json({ valid: false, error: 'Struk tidak dikenali.' }, { status: 404 });
    return NextResponse.json({ valid: true, ...data });
}
