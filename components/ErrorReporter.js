'use client';

import { useEffect } from 'react';

/**
 * Menangkap error JavaScript di browser lalu mengirimnya ke /api/client-errors (-> log server & Sentry).
 * Error identik hanya dikirim sekali per sesi agar tidak membanjiri.
 */
export default function ErrorReporter() {
    useEffect(() => {
        const sent = new Set();
        const send = (name, message, stack) => {
            const key = `${name}:${message}`;
            if (!message || sent.has(key) || sent.size > 20) return;
            sent.add(key);
            const payload = JSON.stringify({
                source: 'web', name, message, stack,
                url: window.location.pathname,
                device: navigator.userAgent,
            });
            if (navigator.sendBeacon) navigator.sendBeacon('/api/client-errors', new Blob([payload], { type: 'application/json' }));
            else fetch('/api/client-errors', { method: 'POST', body: payload, keepalive: true }).catch(() => {});
        };
        const onError = (e) => {
            // Abaikan error dari ekstensi browser / skrip pihak ketiga
            if (e.filename && !e.filename.startsWith(window.location.origin)) return;
            send(e.error?.name || 'Error', e.message, e.error?.stack);
        };
        const onRejection = (e) => {
            const r = e.reason;
            send(r?.name || 'UnhandledRejection', r?.message || String(r), r?.stack);
        };
        window.addEventListener('error', onError);
        window.addEventListener('unhandledrejection', onRejection);
        return () => {
            window.removeEventListener('error', onError);
            window.removeEventListener('unhandledrejection', onRejection);
        };
    }, []);
    return null;
}
