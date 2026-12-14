import { NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
    try {
        const { filename } = await params;
        if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
            return NextResponse.json({ error: 'Invalid filename' }, { status: 400 });
        }

        const filePath = path.join(process.cwd(), 'public', 'uploads', 'chat', filename);
        const fileBuffer = await readFile(filePath);

        const ext = path.extname(filename).toLowerCase();
        const contentType =
            ext === '.png' ? 'image/png' :
            ext === '.webp' ? 'image/webp' :
            ext === '.gif' ? 'image/gif' :
            'image/jpeg';

        return new NextResponse(fileBuffer, {
            status: 200,
            headers: {
                'Content-Type': contentType,
                'Cache-Control': 'public, max-age=31536000, immutable',
            },
        });
    } catch {
        return NextResponse.json({ error: 'Image not found' }, { status: 404 });
    }
}
