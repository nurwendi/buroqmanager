'use client';

/**
 * Kepala halaman standar, ringkas seperti aplikasi Android (gaya hitam-emas):
 * label kecil keemasan, judul, deskripsi singkat, dan aksi di kanan (di HP turun ke bawah judul).
 * API lama (title, description, icon, children, showActionsOnMobile) tetap didukung.
 */
export default function HeaderBanner({ title, description, icon: Icon, children, eyebrow, showActionsOnMobile = false }) {
    return (
        <header className="mb-5 flex flex-wrap items-center gap-3.5 print:hidden">
            {Icon && (
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-brand-500/30 bg-brand-500/10 text-brand-600 dark:text-brand-300">
                    <Icon size={22} />
                </span>
            )}
            <div className="min-w-[220px] flex-1">
                {eyebrow && <p className="text-[11px] font-bold tracking-[0.24em] text-brand-600 dark:text-brand-400">{eyebrow}</p>}
                <h1 className="text-2xl font-semibold leading-tight text-foreground sm:text-[28px]">{title}</h1>
                {description && <p className="mt-1 line-clamp-2 text-[13px] text-muted-foreground">{description}</p>}
            </div>
            {children && (
                <div className={`${showActionsOnMobile ? 'flex' : 'hidden md:flex'} w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end`}>
                    {children}
                </div>
            )}
        </header>
    );
}
