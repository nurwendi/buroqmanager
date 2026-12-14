import { NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';
import { CHAT_DIR, LEGACY_CHAT_DIR, isSafeChatFilename, verifyChatImage } from '@/lib/chat-media';
import { getUserFromRequest } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

const TYPES = { '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

/** Gambar chat: boleh dibuka dengan tautan bertanda tangan (?sig=) ATAU sesi login staf. */
export async function GET(request, { params }) {
    const { filename } = await params;
    if (!isSafeChatFilename(filename)) {
        return NextResponse.json({ error: 'Nama file tidak valid.' }, { status: 400 });
    }

    const sig = new URL(request.url).searchParams.get('sig');
    if (!verifyChatImage(filename, sig)) {
        const user = await getUserFromRequest(request);
        if (!user || user.role === 'customer') {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }
    }

    for (const dir of [CHAT_DIR, LEGACY_CHAT_DIR]) {
        try {
            const fileBuffer = await readFile(path.join(dir, filename));
            return new NextResponse(fileBuffer, {
                status: 200,
                headers: {
                    'Content-Type': TYPES[path.extname(filename).toLowerCase()] || 'application/octet-stream',
                    'Cache-Control': 'private, max-age=31536000, immutable',
                    'X-Content-Type-Options': 'nosniff',
                },
            });
        } catch {
            // coba folder berikutnya
        }
    }
    return NextResponse.json({ error: 'Gambar tidak ditemukan.' }, { status: 404 });
}
