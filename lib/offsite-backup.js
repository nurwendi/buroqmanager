import fs from 'fs';
import { createBackup, pruneOldBackups } from '@/lib/backup';
import { encryptFile } from '@/lib/backup-crypto';
import { isDriveConfigured, uploadToDrive, pruneDriveBackups } from '@/lib/gdrive';

/**
 * Backup lengkap -> enkripsi -> upload ke Google Drive -> rotasi.
 * Dipanggil penjadwal harian dan skrip `npm run backup:now`.
 */
export async function runOffsiteBackup({ keepLocal = 10 } = {}) {
    const result = { local: null, drive: null, prunedLocal: 0, prunedDrive: 0 };
    const backup = await createBackup();
    result.local = backup.filename;

    if (isDriveConfigured()) {
        const encPath = `${backup.path}.enc`;
        try {
            await encryptFile(backup.path, encPath);
            const uploaded = await uploadToDrive(encPath, `${backup.filename}.enc`);
            result.drive = uploaded?.id || 'ok';
            result.prunedDrive = await pruneDriveBackups();
        } finally {
            await fs.promises.unlink(encPath).catch(() => {});
        }
    } else {
        console.warn('[Backup] Google Drive belum dikonfigurasi (GDRIVE_*): backup hanya tersimpan di server ini.');
    }

    result.prunedLocal = await pruneOldBackups(keepLocal);
    return result;
}
