import crypto from 'crypto';

/**
 * Pelaporan error terpusat. Selalu dicatat di log server; diteruskan ke Sentry jika SENTRY_DSN diisi.
 * Memakai HTTP Envelope API resmi Sentry (tanpa SDK), sehingga aplikasi Android tidak butuh modul native.
 *
 *   SENTRY_DSN=https://<key>@o123.ingest.sentry.io/456
 *   SENTRY_ENVIRONMENT=production
 */
function parseDsn(dsn) {
    try {
        const u = new URL(dsn);
        const projectId = u.pathname.replace(/^\/+/, '').split('/').pop();
        if (!u.username || !projectId) return null;
        return { key: u.username, url: `${u.protocol}//${u.host}/api/${projectId}/envelope/`, dsn };
    } catch {
        return null;
    }
}

function parseStack(stack = '') {
    const frames = String(stack).split('\n').slice(1, 30).map((line) => {
        const m = line.match(/at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/);
        return m ? { function: m[1] || '?', filename: m[2], lineno: Number(m[3]), colno: Number(m[4]) } : null;
    }).filter(Boolean).reverse();
    return frames.length ? { frames } : undefined;
}

/**
 * @param {Error|{name?:string,message:string,stack?:string}} error
 * @param {{source?:string, platform?:string, release?:string, url?:string, user?:{id?:string,username?:string,role?:string}, extra?:object, level?:string}} ctx
 */
export async function reportError(error, ctx = {}) {
    const name = error?.name || 'Error';
    const message = String(error?.message || error || 'Unknown error').slice(0, 2000);
    console.error(`[ERROR:${ctx.source || 'server'}] ${name}: ${message}`, ctx.url ? `(${ctx.url})` : '');

    const sentry = process.env.SENTRY_DSN ? parseDsn(process.env.SENTRY_DSN) : null;
    if (!sentry) return;

    const eventId = crypto.randomUUID().replace(/-/g, '');
    const event = {
        event_id: eventId,
        timestamp: Date.now() / 1000,
        platform: ctx.platform || 'node',
        level: ctx.level || 'error',
        environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'production',
        release: ctx.release,
        server_name: 'buroq-billing',
        tags: { source: ctx.source || 'server' },
        request: ctx.url ? { url: ctx.url } : undefined,
        user: ctx.user ? { id: ctx.user.id, username: ctx.user.username, role: ctx.user.role } : undefined,
        extra: ctx.extra,
        exception: { values: [{ type: name, value: message, stacktrace: parseStack(error?.stack) }] },
    };
    const body = [
        JSON.stringify({ event_id: eventId, dsn: sentry.dsn, sent_at: new Date().toISOString() }),
        JSON.stringify({ type: 'event' }),
        JSON.stringify(event),
    ].join('\n');

    try {
        await fetch(sentry.url, {
            method: 'POST',
            headers: {
                'content-type': 'application/x-sentry-envelope',
                'x-sentry-auth': `Sentry sentry_version=7, sentry_key=${sentry.key}, sentry_client=buroq-billing/1.0`,
            },
            body,
        });
    } catch (e) {
        console.warn('[ERROR] Gagal mengirim ke Sentry:', e.message);
    }
}
