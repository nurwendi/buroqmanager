'use client';

/**
 * cachedFetch: pengganti fetch() untuk GET data yang jarang berubah tapi diminta banyak komponen
 * sekaligus (Navbar, layout, header, halaman). Permintaan yang sama digabung (dedupe) dan hasil
 * sukses disimpan sebentar, sehingga pindah halaman tidak memicu 3-5 request identik.
 *
 * Mengembalikan Response baru setiap pemanggilan, jadi kode lama (res.ok, res.json()) tetap jalan.
 */
const TTL = {
    '/api/auth/me': 30 * 1000,
    '/api/app-settings': 5 * 60 * 1000,
};
const DEFAULT_TTL = 15 * 1000;

const cache = new Map();    // url -> { ts, status, headers, body }
const inflight = new Map(); // url -> Promise<entry>

function toResponse(entry) {
    return new Response(entry.body, { status: entry.status, headers: entry.headers });
}

export async function cachedFetch(url, ttlMs) {
    const ttl = ttlMs ?? TTL[url] ?? DEFAULT_TTL;
    const hit = cache.get(url);
    if (hit && Date.now() - hit.ts < ttl) return toResponse(hit);

    if (!inflight.has(url)) {
        inflight.set(url, (async () => {
            try {
                const res = await fetch(url, { credentials: 'same-origin' });
                const entry = {
                    ts: Date.now(),
                    status: res.status,
                    headers: { 'content-type': res.headers.get('content-type') || 'application/json' },
                    body: await res.text(),
                };
                // Hanya respons sukses yang disimpan (401/500 selalu diminta ulang)
                if (res.ok) cache.set(url, entry); else cache.delete(url);
                return entry;
            } finally {
                inflight.delete(url);
            }
        })());
    }
    return toResponse(await inflight.get(url));
}

/** Kosongkan cache: tanpa argumen = semua (mis. saat logout), atau url tertentu setelah data diubah. */
export function invalidateCachedFetch(url) {
    if (url) cache.delete(url); else cache.clear();
}
