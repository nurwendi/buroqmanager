#!/usr/bin/env node
/**
 * Membuka backup terenkripsi dari Google Drive.
 *   BACKUP_ENCRYPTION_KEY=... node scripts/decrypt-backup.mjs backup-complete-XXXX.zip.enc
 * Hasil: backup-complete-XXXX.zip, lalu unggah lewat menu Backup -> Restore seperti biasa.
 * Kunci harus SAMA dengan BACKUP_ENCRYPTION_KEY server saat backup dibuat.
 */
import { decryptFile } from '../lib/backup-crypto.js';

const input = process.argv[2];
if (!input || !input.endsWith('.enc')) {
    console.error('Pemakaian: node scripts/decrypt-backup.mjs <file.zip.enc>');
    process.exit(1);
}
const output = input.replace(/\.enc$/, '');
try {
    await decryptFile(input, output);
    console.log(`Berhasil: ${output}`);
} catch (e) {
    console.error(`Gagal membuka backup: ${e.message}. Pastikan BACKUP_ENCRYPTION_KEY benar.`);
    process.exit(1);
}
