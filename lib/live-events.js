'use client';

import { useEffect, useRef } from 'react';

/**
 * Satu koneksi pembaruan langsung (/api/events) untuk seluruh tab, dipakai bersama semua komponen.
 *   useLiveEvent('chat', () => fetchRooms());
 * Jika koneksi terputus, browser menyambung ulang otomatis; komponen tetap punya polling cadangan.
 */
let source = null;
const listeners = new Map(); // event -> Set<fn>
let connected = false;

function ensureSource() {
    if (source || typeof window === 'undefined' || typeof EventSource === 'undefined') return;
    source = new EventSource('/api/events');
    source.addEventListener('open', () => { connected = true; });
    source.addEventListener('error', () => { connected = false; });
    for (const ev of ['notifications', 'chat', 'status']) {
        source.addEventListener(ev, (e) => {
            let data = null;
            try { data = JSON.parse(e.data); } catch { /* abaikan */ }
            listeners.get(ev)?.forEach((fn) => { try { fn(data); } catch { /* abaikan */ } });
        });
    }
}

export function isLiveConnected() {
    return connected;
}

export function useLiveEvent(event, handler) {
    const ref = useRef(handler);
    ref.current = handler;
    useEffect(() => {
        ensureSource();
        const fn = (d) => ref.current?.(d);
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event).add(fn);
        return () => {
            listeners.get(event)?.delete(fn);
        };
    }, [event]);
}
