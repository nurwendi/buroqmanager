import { NextResponse } from 'next/server';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
            return unauthorizedResponse();
        }

        const formData = await request.formData();
        const file = formData.get('logo');

        if (!file) {
            return NextResponse.json({ error: 'Belum ada file yang diunggah.' }, { status: 400 });
        }

        const allowedExts = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
        const ext = path.extname(file.name || '').toLowerCase();
        if (!allowedExts.includes(ext)) {
            return NextResponse.json({ error: 'Hanya gambar PNG, JPG, WEBP, atau GIF yang diizinkan.' }, { status: 400 });
        }

        const bytes = await file.arrayBuffer();
        const buffer = Buffer.from(bytes);
        if (buffer.length > 5 * 1024 * 1024) {
            return NextResponse.json({ error: 'Ukuran file maksimal 5 MB.' }, { status: 400 });
        }

        // Save to public/uploads directory
        const uploadDir = path.join(process.cwd(), 'public', 'uploads');
        try {
            await mkdir(uploadDir, { recursive: true });
        } catch (e) {
            // Ignore if exists
        }

        const filename = `logo-${Date.now()}${ext}`;
        const filepath = path.join(uploadDir, filename);

        await writeFile(filepath, buffer);

        // Return the public URL
        const logoUrl = `/api/uploads/${filename}`;
        return NextResponse.json({ logoUrl });
    } catch (error) {
        console.error('Upload error:', error);
        return NextResponse.json({ error: 'Gagal mengunggah file.' }, { status: 500 });
    }
}
