'use client';

// Tab halaman di dalam satu bagian (mis. Pelanggan: Semua · Online · Offline · Isolir · Paket),
// supaya halaman dengan fungsi serupa terasa sebagai satu halaman.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { cachedFetch } from '@/lib/cached-fetch';
import { sectionsForRole, findSection, activeItemHref } from '@/lib/nav';

export default function SectionTabs() {
    const pathname = usePathname();
    const [role, setRole] = useState(null);
    useEffect(() => {
        cachedFetch('/api/auth/me').then((r) => r.json()).then((d) => setRole(d.user?.role?.toLowerCase() || null)).catch(() => {});
    }, []);
    if (!role) return null;
    const section = findSection(pathname, sectionsForRole(role));
    if (!section || section.items.length < 2) return null;
    const current = activeItemHref(pathname, section);
    return (
        <div className="mb-4 print:hidden">
            <p className="mb-2 text-[11px] font-bold tracking-[0.24em] text-brand-700 dark:text-brand-400">{section.label.toUpperCase()}</p>
            <div role="tablist" aria-label={section.label} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                {section.items.map((i) => {
                    const on = i.href === current;
                    return (
                        <Link key={i.href} href={i.href} role="tab" aria-selected={on}
                            className={`whitespace-nowrap rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${on ? 'border-brand-500/50 bg-brand-500/15 text-brand-800 dark:text-brand-300' : 'border-brand-500/15 text-muted-foreground hover:border-brand-500/35 hover:text-foreground'}`}>
                            {i.label}
                        </Link>
                    );
                })}
            </div>
        </div>
    );
}
