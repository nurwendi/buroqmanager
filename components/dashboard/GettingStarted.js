'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Circle, X, Rocket } from 'lucide-react';

/**
 * Panduan langkah awal untuk admin baru. Langkah yang bisa dideteksi otomatis
 * (ada teknisi, ada pelanggan) dicentang sendiri; langkah lain dicentang saat dibuka.
 * Bisa disembunyikan; tersimpan per browser.
 */
const STORAGE_KEY = 'buroq.gettingStarted';

const STEPS = [
    { id: 'router', title: 'Hubungkan router MikroTik', desc: 'Supaya status online/offline & isolir berjalan otomatis.', href: '/routers' },
    { id: 'profile', title: 'Buat paket internet', desc: 'Nama paket, kecepatan, dan harga per bulan.', href: '/profiles' },
    { id: 'staff', title: 'Tambahkan teknisi', desc: 'Teknisi menangani pemasangan, tiket, dan penagihan.', href: '/system-users' },
    { id: 'customer', title: 'Tambahkan pelanggan pertama', desc: 'Tagihan bulanan dibuat otomatis setelahnya.', href: '/users' },
    { id: 'payment', title: 'Atur pembayaran online (opsional)', desc: 'Midtrans/Tripay agar pelanggan bisa bayar sendiri.', href: '/app-settings' },
];

function load() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
}
function save(v) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(v)); } catch { /* abaikan */ }
}

export default function GettingStarted({ stats }) {
    const [state, setState] = useState(null);
    useEffect(() => { setState(load()); }, []);
    if (!state || state.hidden) return null;

    const auto = {
        staff: (stats?.systemUserCount || 0) > 1,
        customer: (stats?.totalCustomers || 0) > 0,
    };
    const isDone = (id) => Boolean(auto[id] || state.visited?.[id]);
    const doneCount = STEPS.filter((s) => isDone(s.id)).length;
    if (doneCount === STEPS.length) return null;

    const markVisited = (id) => {
        const next = { ...state, visited: { ...(state.visited || {}), [id]: true } };
        setState(next); save(next);
    };
    const hide = () => {
        const next = { ...state, hidden: true };
        setState(next); save(next);
    };

    return (
        <section className="rounded-2xl border border-brand-200 dark:border-brand-800 bg-white dark:bg-gray-800 p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-brand-50 dark:bg-brand-900/40 text-brand-600 dark:text-brand-300">
                        <Rocket size={20} />
                    </div>
                    <div>
                        <h2 className="text-base font-semibold text-gray-900 dark:text-white">Mulai di sini</h2>
                        <p className="text-sm text-gray-500 dark:text-gray-400">{doneCount} dari {STEPS.length} langkah selesai</p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={hide}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
                    aria-label="Sembunyikan panduan"
                    title="Sembunyikan panduan"
                >
                    <X size={18} />
                </button>
            </div>

            <div className="mt-3 h-1.5 w-full rounded-full bg-gray-100 dark:bg-gray-700 overflow-hidden">
                <div className="h-full bg-brand-600 transition-all" style={{ width: `${(doneCount / STEPS.length) * 100}%` }} />
            </div>

            <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {STEPS.map((s, i) => {
                    const done = isDone(s.id);
                    return (
                        <li key={s.id}>
                            <Link
                                href={s.href}
                                onClick={() => markVisited(s.id)}
                                className={`flex h-full gap-3 rounded-xl border p-3 transition-colors ${done
                                    ? 'border-gray-100 dark:border-gray-700 opacity-60'
                                    : 'border-gray-200 dark:border-gray-600 hover:border-brand-400 hover:bg-brand-50/50 dark:hover:bg-brand-900/20'}`}
                            >
                                {done
                                    ? <CheckCircle2 size={20} className="shrink-0 text-green-600" />
                                    : <Circle size={20} className="shrink-0 text-gray-300 dark:text-gray-500" />}
                                <span>
                                    <span className={`block text-sm font-medium text-gray-900 dark:text-white ${done ? 'line-through' : ''}`}>
                                        {i + 1}. {s.title}
                                    </span>
                                    <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5">{s.desc}</span>
                                </span>
                            </Link>
                        </li>
                    );
                })}
            </ol>
        </section>
    );
}
