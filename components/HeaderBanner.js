'use client';

import { cachedFetch } from '@/lib/cached-fetch';
import { useEffect, useState } from 'react';

// Pengaturan latar diambil sekali per sesi browser (bukan setiap pindah halaman)
let settingsPromise = null;
function loadHeaderSettings() {
    if (!settingsPromise) {
        settingsPromise = cachedFetch('/api/app-settings')
            .then((res) => (res.ok ? res.json() : {}))
            .catch(() => ({}));
    }
    return settingsPromise;
}

/**
 * Header halaman standar.
 * - Judul + deskripsi + ikon di kiri, aksi (children) di kanan.
 * - Aksi (children) tampil di desktop. Di HP disembunyikan karena halaman umumnya punya
 *   blok aksi khusus HP sendiri; set showActionsOnMobile jika halaman tidak punya.
 * - Latar: gradasi warna utama, opsional gambar dari Pengaturan (dashboardBgUrl).
 */
export default function HeaderBanner({ title, description, icon: Icon, children, showActionsOnMobile = false }) {
    const [bgUrl, setBgUrl] = useState(null);

    useEffect(() => {
        let alive = true;
        loadHeaderSettings().then((data) => {
            if (alive && data?.dashboardBgUrl) setBgUrl(data.dashboardBgUrl);
        });
        return () => { alive = false; };
    }, []);

    return (
        <header className="mb-6 print:hidden">
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 via-brand-800 to-brand-950 text-white shadow-sm">
                {bgUrl && (
                    <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={bgUrl} alt="" aria-hidden="true" loading="lazy" decoding="async"
                            className="absolute inset-0 h-full w-full object-cover opacity-35" />
                        <div className="absolute inset-0 bg-gradient-to-r from-brand-950/80 via-brand-900/50 to-transparent" />
                    </>
                )}
                {/* Ornamen halus sebagai identitas visual */}
                <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/10" />
                <div aria-hidden="true" className="pointer-events-none absolute right-24 -bottom-24 h-40 w-40 rounded-full bg-accent2-400/20" />

                <div className="relative flex flex-col gap-4 px-5 py-5 sm:px-7 sm:py-6 md:flex-row md:items-center md:justify-between">
                    <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                        {Icon && (
                            <div className="shrink-0 rounded-xl border border-white/20 bg-white/15 p-2.5 text-white">
                                <Icon size={22} />
                            </div>
                        )}
                        <div className="min-w-0">
                            <h1 className="truncate text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
                            {description && (
                                <p className="mt-0.5 line-clamp-2 max-w-2xl text-sm text-white/80">{description}</p>
                            )}
                        </div>
                    </div>

                    {children && (
                        <div className={`${showActionsOnMobile ? 'flex' : 'hidden md:flex'} flex-wrap items-center gap-2 md:justify-end`}>
                            {children}
                        </div>
                    )}
                </div>
            </div>
        </header>
    );
}
