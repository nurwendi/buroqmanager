'use client';

// Navigasi utama web (gaya "Hitam Emas"): rail ikon di kiri untuk layar lebar,
// bar atas + laci menu untuk layar HP. Setiap ikon = satu bagian; halaman di dalamnya jadi tab.
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LogOut, Menu, X, Sun, Moon, Settings, Bell } from 'lucide-react';
import { cachedFetch, invalidateCachedFetch } from '@/lib/cached-fetch';
import { useTheme } from '@/contexts/ThemeContext';
import { sectionsForRole, findSection } from '@/lib/nav';
import NotificationPopover from './NotificationPopover';

export default function AppRail() {
    const pathname = usePathname();
    const router = useRouter();
    const { updateTheme, effectiveMode } = useTheme();
    const [role, setRole] = useState(null);
    const [app, setApp] = useState({ appName: 'Buroq', logoUrl: '' });
    const [open, setOpen] = useState(false);

    useEffect(() => {
        cachedFetch('/api/auth/me').then((r) => r.json()).then((d) => setRole(d.user?.role?.toLowerCase() || null)).catch(() => {});
        cachedFetch('/api/app-settings').then((r) => r.json()).then((d) => d && !d.error && setApp(d)).catch(() => {});
    }, []);
    useEffect(() => { setOpen(false); }, [pathname]);

    const sections = sectionsForRole(role);
    const active = findSection(pathname, sections);
    const logout = async () => { invalidateCachedFetch(); await fetch('/api/auth/logout', { method: 'POST' }); router.push('/login'); };
    const toggleTheme = () => updateTheme({ mode: effectiveMode === 'dark' ? 'light' : 'dark' });

    // Rail: ikon/lambang (persegi) supaya tampil besar; HP: logo tulisan lengkap
    const markSrc = app.faviconUrl || '/favicon.ico';
    const Mark = () => (
        <Link href="/" aria-label={app.appName || 'Beranda'} className="flex h-16 w-16 items-center justify-center rounded-2xl border border-brand-500/30 bg-brand-500/10 p-2 transition-colors hover:border-brand-500/60">
            <img src={markSrc} alt="" className="h-full w-full object-contain" />
        </Link>
    );
    const Wordmark = ({ className = 'h-9' }) => (
        <Link href="/" aria-label={app.appName || 'Beranda'} className="flex shrink-0 items-center">
            {app.logoUrl
                ? <img src={app.logoUrl} alt="" className={`${className} w-auto max-w-[170px] object-contain`} />
                : <img src={markSrc} alt="" className={`${className} w-auto object-contain`} />}
        </Link>
    );

    const iconBtn = 'flex h-12 w-12 items-center justify-center rounded-2xl border transition-colors';

    return (
        <>
            {/* Rail ikon (md ke atas) */}
            <nav aria-label="Menu utama" className="app-rail fixed inset-y-0 left-0 z-50 hidden w-[88px] flex-col items-center gap-2.5 border-r border-brand-500/20 bg-background/85 py-5 backdrop-blur-md md:flex print:hidden"
                style={{ paddingTop: 'max(20px, env(safe-area-inset-top))' }}>
                <div className="mb-3"><Mark /></div>
                {sections.map((s) => {
                    const on = active?.id === s.id;
                    const Icon = s.icon;
                    return (
                        <Link key={s.id} href={s.href} aria-label={s.label} aria-current={on ? 'page' : undefined}
                            className={`group relative ${iconBtn} ${on ? 'border-brand-500/45 bg-brand-500/15 text-brand-800 dark:text-brand-300' : 'border-transparent text-muted-foreground hover:border-brand-500/25 hover:text-foreground'}`}>
                            <Icon size={20} />
                            <span className="pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-lg border border-brand-500/25 bg-card px-2.5 py-1 text-xs font-semibold text-foreground opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{s.label}</span>
                        </Link>
                    );
                })}
                <div className="mt-auto flex flex-col items-center gap-2">
                    <Link href="/notifications" aria-label="Notifikasi" className={`relative ${iconBtn} border-transparent text-muted-foreground hover:text-foreground`}>
                        <Bell size={19} /><span className="absolute -right-0.5 -top-0.5"><NotificationPopover isBadgeOnly /></span>
                    </Link>
                    <button type="button" onClick={toggleTheme} aria-label={effectiveMode === 'dark' ? 'Mode terang' : 'Mode gelap'} className={`${iconBtn} border-transparent text-muted-foreground hover:text-foreground`}>
                        {effectiveMode === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
                    </button>
                    {role !== 'customer' && (
                        <Link href="/app-settings" aria-label="Pengaturan" className={`${iconBtn} ${pathname.startsWith('/app-settings') ? 'border-brand-500/45 bg-brand-500/15 text-brand-800 dark:text-brand-300' : 'border-transparent text-muted-foreground hover:text-foreground'}`}><Settings size={19} /></Link>
                    )}
                    <button type="button" onClick={logout} aria-label="Keluar" className={`${iconBtn} border-transparent text-muted-foreground hover:text-danger-500`}><LogOut size={19} /></button>
                </div>
            </nav>

            {/* Bar atas (HP) */}
            <header className="fixed inset-x-0 top-0 z-50 flex h-14 items-center gap-3 border-b border-brand-500/20 bg-background/90 px-3 backdrop-blur-md md:hidden print:hidden"
                style={{ paddingTop: 'env(safe-area-inset-top)', boxSizing: 'content-box' }}>
                <Wordmark className="h-10" />
                <span className="flex-1" />
                <Link href="/notifications" aria-label="Notifikasi" className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-brand-500/25"><Bell size={19} /><span className="absolute -right-1 -top-1"><NotificationPopover isBadgeOnly /></span></Link>
                <button type="button" onClick={() => setOpen(true)} aria-label="Buka menu" className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand-500/25"><Menu size={20} /></button>
            </header>

            {open && (
                <div className="fixed inset-0 z-[60] md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
                    <button type="button" aria-label="Tutup menu" className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
                    <div className="absolute inset-y-0 right-0 flex w-[82%] max-w-xs flex-col gap-1 overflow-y-auto border-l border-brand-500/25 bg-background p-4" style={{ paddingTop: 'max(16px, env(safe-area-inset-top))' }}>
                        <div className="mb-3 flex items-center justify-between"><Wordmark className="h-9" />
                            <button type="button" onClick={() => setOpen(false)} aria-label="Tutup" className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand-500/25"><X size={18} /></button></div>
                        {sections.map((s) => {
                            const Icon = s.icon;
                            return (
                                <Link key={s.id} href={s.href} className={`flex items-center gap-3 rounded-xl px-3 py-3 font-semibold ${active?.id === s.id ? 'bg-brand-500/15 text-brand-800 dark:text-brand-300' : 'text-foreground'}`}><Icon size={18} />{s.label}</Link>
                            );
                        })}
                        <div className="mt-auto flex gap-2 pt-4">
                            <button type="button" onClick={toggleTheme} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-brand-500/25 text-sm">{effectiveMode === 'dark' ? <Sun size={16} /> : <Moon size={16} />}Tema</button>
                            <button type="button" onClick={logout} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-danger-500/40 text-sm text-danger-500"><LogOut size={16} />Keluar</button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
