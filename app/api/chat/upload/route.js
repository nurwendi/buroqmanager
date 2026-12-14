import { NextResponse } from 'next/server';
import { CHAT_DIR, newChatFilename, chatImageUrl } from '@/lib/chat-media';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';

export const dynamic = 'force-dynamic';

function detectImageExt(buf) {
    if (!buf || buf.length < 12) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return '.png';
    if (buf.toString('ascii', 0, 4) === 'GIF8') return '.gif';
    if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return '.webp';
    return null;
}

export async function POST(request) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();
    if (user.role === 'customer') {
        return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
    }

    try {
        const formData = await request.formData();
        const file = formData.get('file');

        if (!file || typeof file === 'string') {
            return NextResponse.json({ error: 'File gambar tidak ditemukan' }, { status: 400 });
        }

        const bytes = await file.arrayBuffer();
        const buffer = Buffer.from(bytes);

        if (buffer.length > 10 * 1024 * 1024) {
            return NextResponse.json({ error: 'Ukuran gambar maksimal 10MB' }, { status: 400 });
        }

        const uploadDir = CHAT_DIR; // di luar public: hanya bisa dibuka lewat tautan bertanda tangan
        await mkdir(uploadDir, { recursive: true });

        // Tentukan ekstensi dari isi file (magic bytes), BUKAN dari nama file kiriman,
        // agar file .html/.svg/.js tidak bisa diunggah dan dijalankan dari domain ini (stored XSS).
        const ext = detectImageExt(buffer);
        if (!ext) {
            return NextResponse.json({ error: 'Hanya gambar JPG, PNG, WEBP, atau GIF yang diizinkan' }, { status: 400 });
        }
        const filename = newChatFilename(ext);
        const filePath = path.join(uploadDir, filename);

        await writeFile(filePath, buffer, { mode: 0o640 });

        return NextResponse.json({ url: chatImageUrl(filename) }, { status: 201 });
    } catch (error) {
        console.error('Error uploading chat image:', error);
        return NextResponse.json({ error: 'Gagal mengunggah gambar' }, { status: 500 });
    }
}
