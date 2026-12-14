import { NextResponse } from 'next/server';
import { getUserFromRequest } from '@/lib/api-auth';
import { isDriveConfigured } from '@/lib/gdrive';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** GET: status konfigurasi.  POST: jalankan backup + upload ke Google Drive sekarang (superadmin). */
export async function GET(request) {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== 'superadmin') return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
    return NextResponse.json({ driveConfigured: isDriveConfigured(), schedule: 'Setiap hari 00:00 WIB' });
}

export async function POST(request) {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== 'superadmin') return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
    try {
        const { runOffsiteBackup } = await import('@/lib/offsite-backup');
        const result = await runOffsiteBackup();
        return NextResponse.json({
            success: true,
            ...result,
            message: result.drive
                ? `Backup ${result.local} berhasil dikirim terenkripsi ke Google Drive.`
                : `Backup ${result.local} dibuat, tetapi Google Drive belum dikonfigurasi.`,
        });
    } catch (error) {
        console.error('[Backup offsite] gagal:', error);
        return NextResponse.json({ error: `Backup gagal: ${error.message}` }, { status: 500 });
    }
}
