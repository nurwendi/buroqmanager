import db from '@/lib/db';

/**
 * Penyimpanan rate limit login di database (tabel LoginAttempt), sehingga batas percobaan
 * berlaku sama di SEMUA worker cluster/PM2, bukan per proses.
 * Jika database bermasalah, otomatis jatuh ke memori proses (login tetap bisa dipakai).
 *
 *   const data = await rlGet(key)   -> { attempts, resetTime } | undefined
 *   await rlSet(key, { attempts, resetTime })
 *   await rlDelete(key)
 */

const memory = globalThis.__loginRateMemory || (globalThis.__loginRateMemory = new Map());

export async function rlGet(key) {
    try {
        const row = await db.loginAttempt.findUnique({ where: { key } });
        if (!row) return undefined;
        return { attempts: row.attempts, resetTime: row.resetAt.getTime() };
    } catch (e) {
        return memory.get(key);
    }
}

export async function rlSet(key, data) {
    memory.set(key, data);
    try {
        const resetAt = new Date(data.resetTime);
        await db.loginAttempt.upsert({
            where: { key },
            create: { key, attempts: data.attempts, resetAt },
            update: { attempts: data.attempts, resetAt },
        });
        // Bersihkan entri kedaluwarsa sesekali (±2% panggilan) agar tabel tetap kecil
        if (Math.random() < 0.02) {
            await db.loginAttempt.deleteMany({ where: { resetAt: { lt: new Date() } } });
        }
    } catch (e) {
        // tetap tersimpan di memori
    }
}

export async function rlDelete(key) {
    memory.delete(key);
    try {
        await db.loginAttempt.deleteMany({ where: { key } });
    } catch (e) {
        // abaikan
    }
}
