import { NextResponse } from 'next/server';
import { createBackup, listBackups } from '@/lib/backup';
import { getUserFromRequest } from '@/lib/api-auth';

export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        if (user.role !== 'superadmin') {
            return NextResponse.json({ error: 'Hanya superadmin yang bisa mengelola backup sistem.' }, { status: 403 });
        }

        const backups = await listBackups();
        return NextResponse.json(backups);
    } catch (error) {
        console.error('Failed to list backups:', error);
        return NextResponse.json({ error: 'Gagal memuat daftar backup.' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        if (user.role !== 'superadmin') {
            return NextResponse.json({ error: 'Hanya superadmin yang bisa mengelola backup sistem.' }, { status: 403 });
        }

        const result = await createBackup();
        return NextResponse.json({
            success: true,
            backup: result
        });
    } catch (error) {
        console.error('Failed to create backup:', error);
        return NextResponse.json({ error: 'Gagal membuat backup.' }, { status: 500 });
    }
}
