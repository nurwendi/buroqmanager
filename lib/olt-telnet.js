import { Telnet } from 'telnet-client';
import { getConfig } from './config.js';
import { tenantOwnerId } from './permissions.js';

function getOltConfig(oltKey) {
    if (oltKey !== 'olt1') return null;
    const host = process.env.OLT_HOST;
    const username = process.env.OLT_USER;
    const password = process.env.OLT_PASSWORD;
    const port = parseInt(process.env.OLT_PORT || '23', 10);

    // Hapus kredensial default publik ('zte'/'zte'): wajib dikonfigurasi eksplisit di .env
    if (!host || !username || !password) {
        throw new Error('Konfigurasi OLT belum diatur pada environment server (OLT_HOST, OLT_USER, OLT_PASSWORD).');
    }

    return {
        host,
        port,
        username,
        password,
        timeout: 10000,
        loginPrompt: /Username:/i,
        passwordPrompt: /Password:/i,
        shellPrompt: /(?:>|#)/,
        pageSeparator: /--More--/
    };
}

/**
 * Validasi bahwa user berhak mengakses OLT global (Superadmin atau pemilik router utama sistem)
 */
export async function canUserAccessGlobalOlt(user) {
    if (!user) return false;
    if (user.role === 'superadmin') return true;
    const allowedRoles = ['admin', 'manager', 'technician'];
    if (!allowedRoles.includes(user.role)) return false;

    const effectiveOwnerId = tenantOwnerId(user);
    if (!effectiveOwnerId) return false;

    const config = await getConfig();
    const allOwnedConns = (config.connections || []).filter(c => c.ownerId);
    const myConns = allOwnedConns.filter(c => c.ownerId === effectiveOwnerId);
    // Hanya izinkan jika tenant ini adalah pemilik infrastruktur router utama
    return myConns.length > 0 && myConns.length === allOwnedConns.length;
}

/**
 * Sanitasi ketat token CLI OLT (tanpa spasi, kutip, titik koma, pipe, atau karakter kontrol)
 */
export function sanitizeOltToken(val, maxLen = 64) {
    if (val === null || val === undefined) return '';
    const cleaned = String(val).trim();
    if (!cleaned || cleaned.length > maxLen) return '';
    if (!/^[A-Za-z0-9._:/@-]+$/.test(cleaned)) return '';
    return cleaned;
}

export function sanitizeOltName(val, maxLen = 48) {
    if (val === null || val === undefined) return '';
    return String(val)
        .replace(/[^A-Za-z0-9._\s-]/g, '')
        .trim()
        .replace(/\s+/g, '_')
        .slice(0, maxLen);
}

export function sanitizeOltInput(val) {
    return sanitizeOltToken(val, 64);
}

export async function executeOltCommands(oltKey, commands) {
    const config = getOltConfig(oltKey);
    if (!config) {
        throw new Error(`OLT configuration for key '${oltKey}' not found.`);
    }

    const connection = new Telnet();
    const params = {
        host: config.host,
        port: config.port,
        shellPrompt: config.shellPrompt,
        timeout: config.timeout,
        loginPrompt: config.loginPrompt,
        passwordPrompt: config.passwordPrompt,
        username: config.username,
        password: config.password,
        pageSeparator: config.pageSeparator,
        execTimeout: 10000,
        sendTimeout: 2000,
        maxBufferLength: 5000000,
        stripControlCharacters: true
    };

    try {
        await connection.connect(params);

        try {
            await connection.exec('enable');
        } catch {
            // Abaikan jika sudah enable
        }

        const results = [];
        let combinedOutput = '';

        for (const cmd of commands) {
            try {
                const res = await connection.exec(cmd);
                results.push({ command: cmd, output: res });
                combinedOutput += res + '\n';
            } catch (cmdError) {
                console.error(`Error executing command ${cmd}:`, cmdError);
                results.push({ command: cmd, error: cmdError.message });
            }
        }

        return { success: true, results, combinedOutput };

    } catch (error) {
        console.error('Telnet connection error:', error);
        throw error;
    } finally {
        try {
            await connection.end();
        } catch {
            try { connection.destroy(); } catch {}
        }
    }
}
