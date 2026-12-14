'use client';

import { notify } from '@/lib/notify';

/**
 * Pemanggil API untuk halaman web. Satu tempat untuk perilaku yang sama di semua halaman:
 *   - pesan error yang jelas (dari server, dalam bahasa Indonesia)
 *   - sesi habis (401) -> diarahkan ke halaman login
 *   - koneksi putus -> pesan "Tidak bisa terhubung ke server"
 *
 *   const data = await api.get('/api/customers');
 *   await api.post('/api/billing/payments', { username, month, year });
 *   await api.delete(`/api/tickets/${id}`, { silent: true }); // tanpa toast otomatis
 */
export class ApiError extends Error {
    constructor(message, status, data) {
        super(message);
        this.status = status;
        this.data = data;
    }
}

let redirecting = false;

function goToLogin() {
    if (redirecting || typeof window === 'undefined') return;
    if (window.location.pathname.startsWith('/login')) return;
    redirecting = true;
    window.location.href = `/login?timeout=true&next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
}

async function request(method, url, body, { silent = false, headers = {}, signal } = {}) {
    let res;
    try {
        const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
        res = await fetch(url, {
            method,
            headers: body !== undefined && !isForm ? { 'content-type': 'application/json', ...headers } : headers,
            body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
            signal,
        });
    } catch (err) {
        if (err?.name === 'AbortError') throw err;
        const e = new ApiError('Tidak bisa terhubung ke server. Periksa koneksi internet Anda.', 0);
        if (!silent) notify(e.message, 'error');
        throw e;
    }

    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }

    if (res.status === 401 && !url.startsWith('/api/auth/login')) {
        goToLogin();
        throw new ApiError((data && data.error) || 'Sesi Anda berakhir. Silakan login kembali.', 401, data);
    }
    if (!res.ok) {
        const e = new ApiError((data && (data.error || data.message)) || `Permintaan gagal (${res.status}).`, res.status, data);
        if (!silent) notify(e.message, 'error');
        throw e;
    }
    return data;
}

export const api = {
    get: (url, opts) => request('GET', url, undefined, opts),
    post: (url, body, opts) => request('POST', url, body, opts),
    put: (url, body, opts) => request('PUT', url, body, opts),
    patch: (url, body, opts) => request('PATCH', url, body, opts),
    delete: (url, opts) => request('DELETE', url, undefined, opts),
};

/**
 * Perilaku seragam juga untuk kode lama yang masih memakai fetch() langsung:
 * bila sesi habis (401) pada permintaan /api, arahkan ke login. Dipasang sekali di ClientLayout.
 */
export function installFetchGuard() {
    if (typeof window === 'undefined' || window.__buroqFetchGuard) return;
    window.__buroqFetchGuard = true;
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
        const res = await original(input, init);
        try {
            const url = typeof input === 'string' ? input : input?.url || '';
            const path = url.startsWith('http') ? new URL(url).pathname : url;
            if (res.status === 401 && path.startsWith('/api/') && !path.startsWith('/api/auth/') && !path.startsWith('/api/client-errors')) {
                goToLogin();
            }
        } catch { /* abaikan */ }
        return res;
    };
}
