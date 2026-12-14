'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, RefreshCw, Router, Users } from 'lucide-react';
import HeaderBanner from '@/components/HeaderBanner';

/** Halaman "Cek selisih data": akun di router yang belum terdaftar di billing, dan sebaliknya. */
export default function ReconcilePage() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = async () => {
        setLoading(true);
        setError('');
        try {
            const res = await fetch('/api/customers/reconcile');
            const j = await res.json();
            if (!res.ok) throw new Error(j.error || 'Gagal memuat');
            setData(j);
        } catch (e) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    };
    useEffect(() => { load(); }, []);

    const clean = data && data.routerOnly.length === 0 && data.billingOnly.length === 0;

    return (
        <div className="space-y-6">
            <HeaderBanner
                title="Cek selisih data"
                description="Membandingkan akun PPPoE di router dengan pelanggan yang terdaftar di billing."
                icon={Users}
            />

            <div className="flex flex-wrap items-center gap-3">
                <button
                    type="button"
                    onClick={load}
                    disabled={loading}
                    className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
                >
                    <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Periksa ulang
                </button>
                {data && (
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                        Router: <b>{data.routerTotal}</b> akun · Billing: <b>{data.billingTotal}</b> pelanggan · Cocok: <b>{data.matched}</b>
                    </p>
                )}
            </div>

            {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
            {data?.routersWithoutData?.length > 0 && (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
                    Data router belum tersedia untuk: {data.routersWithoutData.join(', ')}. Hasil untuk router tersebut belum lengkap.
                </p>
            )}

            {clean && (
                <div className="flex items-center gap-3 rounded-2xl border border-green-200 bg-green-50 p-5 text-green-800 dark:border-green-800 dark:bg-green-900/20 dark:text-green-200">
                    <CheckCircle2 /> Data router dan billing sudah sama. Angka di dashboard & halaman PPPoE pasti cocok.
                </div>
            )}

            {data && !clean && (
                <div className="grid gap-6 lg:grid-cols-2">
                    <Section
                        icon={Router}
                        title={`Ada di router, belum di billing (${data.routerOnly.length})`}
                        hint="Akun ini tidak punya tagihan. Daftarkan sebagai pelanggan di halaman PPPoE, atau hapus dari router bila tidak dipakai."
                        empty="Tidak ada."
                    >
                        {data.routerOnly.map((a) => (
                            <Row key={a.name} main={a.name} sub={`${a.profile} · ${a.router}${a.disabled ? ' · nonaktif' : ''}`} />
                        ))}
                    </Section>
                    <Section
                        icon={AlertTriangle}
                        title={`Ada di billing, tidak ada di router (${data.billingOnly.length})`}
                        hint="Pelanggan ini tidak bisa terhubung internet karena akunnya tidak ada di router. Sinkronkan dari halaman PPPoE."
                        empty="Tidak ada."
                    >
                        {data.billingOnly.map((c) => (
                            <Row key={c.username} main={c.name || c.username} sub={`${c.username}${c.customerId ? ` · ${c.customerId}` : ''}`} />
                        ))}
                    </Section>
                </div>
            )}

            <p className="text-sm text-gray-500 dark:text-gray-400">
                Kelola akun di <Link href="/users" className="font-medium text-brand-600 hover:underline">halaman PPPoE</Link>.
            </p>
        </div>
    );
}

function Section({ icon: Icon, title, hint, empty, children }) {
    const items = Array.isArray(children) ? children : [children];
    return (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
            <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900 dark:text-white"><Icon size={18} /> {title}</h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{hint}</p>
            <ul className="mt-4 max-h-[28rem] divide-y divide-gray-100 overflow-y-auto dark:divide-gray-700">
                {items.length === 0 ? <li className="py-3 text-sm text-gray-500">{empty}</li> : items}
            </ul>
        </section>
    );
}

function Row({ main, sub }) {
    return (
        <li className="py-2.5">
            <p className="text-sm font-medium text-gray-900 dark:text-white">{main}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{sub}</p>
        </li>
    );
}
