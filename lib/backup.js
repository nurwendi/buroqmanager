import fs from 'fs/promises';
import { createWriteStream, existsSync, mkdirSync } from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const BACKUP_DIR = path.join(process.cwd(), 'backups');
const PG_DUMP_BIN = 'pg_dump';
const PG_RESTORE_BIN = 'pg_restore';
const PSQL_BIN = 'psql';
const PUBLIC_DIR = path.join(process.cwd(), 'public');
const SAFE_PUBLIC_ASSET_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico']);

function ensureBackupDir() {
    if (!existsSync(BACKUP_DIR)) {
        mkdirSync(BACKUP_DIR, { recursive: true });
    }
}

function parseDatabaseUrl() {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not defined');

    try {
        const parsedUrl = new URL(url);
        return {
            user: parsedUrl.username,
            password: decodeURIComponent(parsedUrl.password),
            host: parsedUrl.hostname,
            port: parsedUrl.port || '5432',
            database: parsedUrl.pathname.substring(1)
        };
    } catch (e) {
        const match = url.match(/postgresql:\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/([^?]+)/);
        if (!match) throw new Error('Invalid DATABASE_URL format');
        return {
            user: match[1],
            password: match[2],
            host: match[3],
            port: match[4],
            database: match[5]
        };
    }
}

/**
 * Dump PostgreSQL menggunakan Custom Format (-Fc) yang aman dari meta-command psql
 */
async function dumpPostgresCustom(outputPath) {
    const config = parseDatabaseUrl();
    const env = { ...process.env, PGPASSWORD: config.password };

    return new Promise((resolve, reject) => {
        const dumpProcess = spawn(PG_DUMP_BIN, [
            '-h', config.host,
            '-p', config.port,
            '-U', config.user,
            '-F', 'c', // Binary custom archive format (digunakan oleh pg_restore)
            '--no-owner',
            '--no-acl',
            '-f', outputPath,
            config.database
        ], { env });

        let errorOutput = '';
        dumpProcess.stderr.on('data', (data) => {
            errorOutput += data.toString();
        });

        dumpProcess.on('exit', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`pg_dump exited with code ${code}: ${errorOutput}`));
        });

        dumpProcess.on('error', (err) => {
            reject(err);
        });
    });
}

async function restorePostgresCustom(dumpFilePath) {
    const config = parseDatabaseUrl();
    const env = { ...process.env, PGPASSWORD: config.password };

    return new Promise((resolve, reject) => {
        const restoreProcess = spawn(PG_RESTORE_BIN, [
            '-h', config.host,
            '-p', config.port,
            '-U', config.user,
            '-d', config.database,
            '--clean',
            '--if-exists',
            '--no-owner',
            '--no-acl',
            dumpFilePath
        ], { env });

        let errorOutput = '';
        restoreProcess.stderr.on('data', (data) => {
            errorOutput += data.toString();
        });

        restoreProcess.on('exit', (code) => {
            // pg_restore dapat mengeluarkan kode warning non-fatal (1) jika objek belum ada saat --clean
            if (code === 0 || code === 1) resolve();
            else reject(new Error(`pg_restore exited with code ${code}: ${errorOutput}`));
        });

        restoreProcess.on('error', (err) => {
            reject(err);
        });
    });
}

/**
 * Validasi file .sql lama sebelum dijalankan di psql: blokir seluruh meta-command shell (\!, \o, \i) & COPY PROGRAM
 */
async function validateLegacySqlSafety(sqlFilePath) {
    const content = await fs.readFile(sqlFilePath, 'utf8');
    const dangerousPatterns = [
        /^\s*\\!/m,
        /^\s*\\o\b/m,
        /^\s*\\i\b/m,
        /^\s*\\ir\b/m,
        /^\s*\\setenv\b/m,
        /\bCOPY\b[\s\S]{0,200}\bPROGRAM\b/i
    ];
    for (const pattern of dangerousPatterns) {
        if (pattern.test(content)) {
            throw new Error('Rejected unsafe SQL dump containing shell or filesystem commands');
        }
    }
}

async function restorePostgresLegacySql(sqlFilePath) {
    await validateLegacySqlSafety(sqlFilePath);
    const config = parseDatabaseUrl();
    const env = { ...process.env, PGPASSWORD: config.password };

    return new Promise((resolve, reject) => {
        const restoreProcess = spawn(PSQL_BIN, [
            '-h', config.host,
            '-p', config.port,
            '-U', config.user,
            '-d', config.database,
            '-v', 'ON_ERROR_STOP=0',
            '-f', sqlFilePath
        ], { env });

        let errorOutput = '';
        restoreProcess.stderr.on('data', (data) => {
            errorOutput += data.toString();
        });

        restoreProcess.on('exit', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`psql exited with code ${code}: ${errorOutput}`));
        });

        restoreProcess.on('error', (err) => {
            reject(err);
        });
    });
}

export async function createBackup() {
    ensureBackupDir();
    const archiver = require('archiver');

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `backup-complete-${timestamp}.zip`;
    const backupPath = path.join(BACKUP_DIR, filename);
    const tempDumpPath = path.join(BACKUP_DIR, `temp-${timestamp}.dump`);

    try {
        await dumpPostgresCustom(tempDumpPath);

        return new Promise((resolve, reject) => {
            const output = createWriteStream(backupPath);
            const archive = archiver('zip', { zlib: { level: 9 } });

            output.on('close', async () => {
                try {
                    await fs.unlink(tempDumpPath);
                } catch {}

                try {
                    await pruneOldBackups(10);
                } catch {}

                resolve({
                    filename,
                    path: backupPath,
                    size: archive.pointer()
                });
            });

            archive.on('error', async (err) => {
                try {
                    if (existsSync(tempDumpPath)) await fs.unlink(tempDumpPath);
                } catch {}
                reject(err);
            });

            archive.pipe(output);

            // Hanya sertakan database dump & aset gambar publik (TANPA .env atau file eksekusi JS)
            archive.file(tempDumpPath, { name: 'backup.dump' });

            const logoPath = path.join(PUBLIC_DIR, 'logo.png');
            if (existsSync(logoPath)) archive.file(logoPath, { name: 'public/logo.png' });

            const faviconIco = path.join(PUBLIC_DIR, 'favicon.ico');
            if (existsSync(faviconIco)) {
                archive.file(faviconIco, { name: 'public/favicon.ico' });
            } else {
                const faviconPng = path.join(PUBLIC_DIR, 'favicon.png');
                if (existsSync(faviconPng)) archive.file(faviconPng, { name: 'public/favicon.png' });
            }

            const uploadsDir = path.join(PUBLIC_DIR, 'uploads');
            if (existsSync(uploadsDir)) {
                archive.directory(uploadsDir, 'public/uploads');
            }

            // Gambar chat internal (privat, di luar public)
            const chatDir = path.join(process.cwd(), 'storage', 'chat');
            if (existsSync(chatDir)) {
                archive.directory(chatDir, 'storage/chat');
            }

            archive.finalize();
        });
    } catch (error) {
        try {
            if (existsSync(tempDumpPath)) await fs.unlink(tempDumpPath);
        } catch {}
        throw error;
    }
}

export async function listBackups() {
    ensureBackupDir();
    try {
        const files = await fs.readdir(BACKUP_DIR);
        const backups = [];

        for (const file of files) {
            if (file.endsWith('.zip')) {
                const filePath = path.join(BACKUP_DIR, file);
                try {
                    const stats = await fs.stat(filePath);
                    backups.push({
                        filename: file,
                        date: stats.mtime,
                        size: stats.size
                    });
                } catch (err) {
                    console.error(`Error reading stats for ${file}:`, err);
                }
            }
        }

        backups.sort((a, b) => b.date - a.date);
        return backups;
    } catch (error) {
        console.error('Error listing backups:', error);
        return [];
    }
}

export async function restoreBackup(filename) {
    const safeFilename = getBackupPath(filename);

    if (!existsSync(safeFilename)) {
        throw new Error('Backup file not found');
    }

    try {
        await createBackup();
    } catch (e) {
        console.warn('Failed to create safety backup:', e);
    }

    const AdmZip = require('adm-zip');
    const zip = new AdmZip(safeFilename);
    const zipEntries = zip.getEntries();

    const timestamp = Date.now();
    const tempExtractDir = path.resolve(BACKUP_DIR, `restore-temp-${timestamp}`);
    mkdirSync(tempExtractDir, { recursive: true });

    try {
        // Proteksi Anti-Zip-Slip: validasi setiap entry secara individual sebelum diekstrak
        let dumpFilePath = null;
        let legacySqlPath = null;

        for (const entry of zipEntries) {
            if (entry.isDirectory) continue;
            const rawName = String(entry.entryName || '').replace(/\\/g, '/');
            if (!rawName || rawName.includes('..') || rawName.startsWith('/')) {
                throw new Error(`Invalid archive entry path: ${rawName}`);
            }

            const destPath = path.resolve(tempExtractDir, rawName);
            if (!destPath.startsWith(tempExtractDir + path.sep)) {
                throw new Error(`Archive entry escapes target directory: ${rawName}`);
            }

            // Hanya izinkan ekstraksi file dump DB atau gambar aman di bawah public/
            const isDbDump = rawName === 'backup.dump';
            const isLegacySql = rawName === 'backup.sql';
            const ext = path.extname(rawName).toLowerCase();
            const isSafePublicAsset = rawName.startsWith('public/') && SAFE_PUBLIC_ASSET_EXTS.has(ext);
            const isChatImage = rawName.startsWith('storage/chat/') && SAFE_PUBLIC_ASSET_EXTS.has(ext);

            if (!isDbDump && !isLegacySql && !isSafePublicAsset && !isChatImage) {
                // Abaikan file sistem berbahaya seperti .env.backup, ecosystem.config.js, package.json, .js, .html
                continue;
            }

            await fs.mkdir(path.dirname(destPath), { recursive: true });
            await fs.writeFile(destPath, entry.getData());

            if (isDbDump) dumpFilePath = destPath;
            if (isLegacySql) legacySqlPath = destPath;
        }

        if (dumpFilePath) {
            await restorePostgresCustom(dumpFilePath);
        } else if (legacySqlPath) {
            await restorePostgresLegacySql(legacySqlPath);
        } else {
            throw new Error('No valid database dump found in backup archive');
        }

        const publicDirInZip = path.join(tempExtractDir, 'public');
        if (existsSync(publicDirInZip)) {
            await fs.cp(publicDirInZip, PUBLIC_DIR, { recursive: true, force: true });
        }
        const chatDirInZip = path.join(tempExtractDir, 'storage', 'chat');
        if (existsSync(chatDirInZip)) {
            await fs.cp(chatDirInZip, path.join(process.cwd(), 'storage', 'chat'), { recursive: true, force: true });
        }
    } finally {
        try {
            await fs.rm(tempExtractDir, { recursive: true, force: true });
        } catch (e) {
            console.warn('Failed to cleanup temp restore files:', e);
        }
    }
}

export async function deleteBackup(filename) {
    const backupPath = getBackupPath(filename);
    if (!existsSync(backupPath)) {
        throw new Error('Backup file not found');
    }
    await fs.unlink(backupPath);
}

export function getBackupPath(filename) {
    const safeFilename = path.basename(String(filename || ''));
    if (!safeFilename || safeFilename !== filename || !/^[a-zA-Z0-9._-]+\.zip$/i.test(safeFilename)) {
        throw new Error('Invalid filename');
    }
    const resolved = path.resolve(BACKUP_DIR, safeFilename);
    if (!resolved.startsWith(path.resolve(BACKUP_DIR) + path.sep)) {
        throw new Error('Invalid backup path');
    }
    return resolved;
}

export async function pruneOldBackups(maxKeep = 10) {
    const backups = await listBackups();
    if (backups.length <= maxKeep) return 0;

    const toDelete = backups.slice(maxKeep);
    let deleted = 0;
    for (const b of toDelete) {
        try {
            await deleteBackup(b.filename);
            deleted++;
        } catch (err) {
            console.warn(`Failed to delete old backup ${b.filename}:`, err.message);
        }
    }
    return deleted;
}
