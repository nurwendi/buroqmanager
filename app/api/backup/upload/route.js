import { NextResponse } from 'next/server';
import { writeFile, mkdir } from 'fs/promises';
import path, { join } from 'path';
import { existsSync } from 'fs';
import { getUserFromRequest } from '@/lib/api-auth';

const MAX_BACKUP_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        if (user.role !== 'superadmin') {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }

        const contentLength = parseInt(request.headers.get('content-length') || '0', 10);
        if (contentLength > MAX_BACKUP_UPLOAD_BYTES) {
            return NextResponse.json({ error: 'Ukuran file backup melebihi batas 100MB' }, { status: 413 });
        }

        const formData = await request.formData();
        const file = formData.get('file');

        if (!file) {
            return NextResponse.json({ error: 'Belum ada file yang dipilih.' }, { status: 400 });
        }

        if (typeof file.size === 'number' && file.size > MAX_BACKUP_UPLOAD_BYTES) {
            return NextResponse.json({ error: 'Ukuran file backup melebihi batas 100MB' }, { status: 413 });
        }

        const rawBase = path.basename(file.name || '').replace(/[^a-zA-Z0-9._-]/g, '_');
        if (!rawBase || !rawBase.toLowerCase().endsWith('.zip')) {
            return NextResponse.json({ error: 'Hanya file .zip yang diizinkan.' }, { status: 400 });
        }

        const buffer = Buffer.from(await file.arrayBuffer());
        if (buffer.length > MAX_BACKUP_UPLOAD_BYTES) {
            return NextResponse.json({ error: 'Ukuran file backup melebihi batas 100MB' }, { status: 413 });
        }

        // Validasi magic header ZIP (PK\x03\x04)
        if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
            return NextResponse.json({ error: 'Format arsip .zip tidak valid' }, { status: 400 });
        }

        const backupDir = join(process.cwd(), 'backups');
        if (!existsSync(backupDir)) {
            await mkdir(backupDir, { recursive: true });
        }

        // Hindari menimpa file backup lama secara diam-diam
        const filename = existsSync(join(backupDir, rawBase))
            ? `${rawBase.replace(/\.zip$/i, '')}-${Date.now()}.zip`
            : rawBase;

        const filePath = join(backupDir, filename);
        await writeFile(filePath, buffer);

        return NextResponse.json({ success: true, filename });

    } catch (error) {
        console.error('Upload error:', error);
        return NextResponse.json({ error: 'Gagal mengunggah backup.' }, { status: 500 });
    }
}
