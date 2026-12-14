import { NextResponse } from 'next/server';
import { reportError } from '@/lib/error-report';
import { getUserFromRequest } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

/**
 * Menerima laporan error dari browser & aplikasi Android (boleh tanpa login: error bisa terjadi sebelum login).
 * Dibatasi ukuran & frekuensi per IP agar tidak bisa dipakai membanjiri log.
 */
const MAX_BYTES = 16 * 1024;
const LIMIT_PER_MIN = 30;
const rate = globalThis.__clientErrorRate || (globalThis.__clientErrorRate = new Map());

export async function POST(request) {
    const ip = (request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
    const now = Date.now();
    const r = rate.get(ip);
    if (!r || now - r.start > 60000) rate.set(ip, { start: now, count: 1 });
    else if (++r.count > LIMIT_PER_MIN) return NextResponse.json({ ok: false }, { status: 429 });
    if (rate.size > 5000) rate.clear();

    const raw = await request.text();
    if (raw.length > MAX_BYTES) return NextResponse.json({ ok: false }, { status: 413 });

    let data;
    try { data = JSON.parse(raw); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }

    const user = await getUserFromRequest(request).catch(() => null);
    const source = ['web', 'admin-app', 'customer-app'].includes(data.source) ? data.source : 'client';

    await reportError(
        { name: String(data.name || 'Error').slice(0, 100), message: String(data.message || '').slice(0, 2000), stack: String(data.stack || '').slice(0, 8000) },
        {
            source,
            platform: source === 'web' ? 'javascript' : 'react-native',
            release: data.release ? String(data.release).slice(0, 50) : undefined,
            url: data.url ? String(data.url).slice(0, 500) : undefined,
            level: data.fatal ? 'fatal' : 'error',
            user: user ? { id: user.id, username: user.username, role: user.role } : undefined,
            extra: { device: data.device ? String(data.device).slice(0, 200) : undefined },
        }
    );
    return NextResponse.json({ ok: true });
}
