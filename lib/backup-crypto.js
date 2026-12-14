import crypto from 'crypto';
import fs from 'fs';
import { pipeline } from 'stream/promises';
import { Transform } from 'stream';

/**
 * Enkripsi file backup sebelum dikirim ke luar server (AES-256-GCM, streaming, aman untuk file besar).
 * Format file .enc:  "BRQBK1" (6 byte) | IV (12 byte) | ciphertext | auth tag (16 byte)
 * Kunci: BACKUP_ENCRYPTION_KEY (disarankan), atau turunan dari SECRET_ENCRYPTION_KEY / JWT_SECRET.
 * SIMPAN KUNCI INI DI TEMPAT AMAN TERPISAH: tanpa kunci, backup di Drive tidak bisa dibuka.
 */
const MAGIC = Buffer.from('BRQBK1');

export function getBackupKey() {
    const raw = process.env.BACKUP_ENCRYPTION_KEY || process.env.SECRET_ENCRYPTION_KEY || process.env.JWT_SECRET;
    if (!raw) throw new Error('BACKUP_ENCRYPTION_KEY belum diset');
    return crypto.createHash('sha256').update(`buroq-backup:${raw}`).digest();
}

export async function encryptFile(inputPath, outputPath, key = getBackupKey()) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    let headerWritten = false;
    // Tambahkan header di awal dan auth tag di akhir stream
    const frame = new Transform({
        transform(chunk, _enc, cb) {
            if (!headerWritten) { this.push(Buffer.concat([MAGIC, iv])); headerWritten = true; }
            cb(null, chunk);
        },
        flush(cb) {
            if (!headerWritten) this.push(Buffer.concat([MAGIC, iv]));
            this.push(cipher.getAuthTag());
            cb();
        },
    });
    await pipeline(fs.createReadStream(inputPath), cipher, frame, fs.createWriteStream(outputPath));
    return outputPath;
}

export async function decryptFile(inputPath, outputPath, key = getBackupKey()) {
    const stat = await fs.promises.stat(inputPath);
    const fh = await fs.promises.open(inputPath, 'r');
    try {
        const head = Buffer.alloc(18);
        await fh.read(head, 0, 18, 0);
        if (!head.subarray(0, 6).equals(MAGIC)) throw new Error('Bukan file backup terenkripsi Buroq');
        const tag = Buffer.alloc(16);
        await fh.read(tag, 0, 16, stat.size - 16);
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, head.subarray(6, 18));
        decipher.setAuthTag(tag);
        await pipeline(
            fs.createReadStream(inputPath, { start: 18, end: stat.size - 17 }),
            decipher,
            fs.createWriteStream(outputPath)
        );
    } finally {
        await fh.close();
    }
    return outputPath;
}
