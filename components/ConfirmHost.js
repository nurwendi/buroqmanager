'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';

/**
 * Dialog konfirmasi global. Dipasang sekali di ClientLayout, dipanggil lewat confirmDialog() di lib/notify.js.
 */
export default function ConfirmHost() {
    const [queue, setQueue] = useState([]);
    const current = queue[0];
    const confirmBtnRef = useRef(null);

    useEffect(() => {
        const onConfirm = (e) => setQueue((q) => [...q, e.detail]);
        window.addEventListener('app:confirm', onConfirm);
        return () => window.removeEventListener('app:confirm', onConfirm);
    }, []);

    useEffect(() => {
        if (!current) return;
        confirmBtnRef.current?.focus();
        const onKey = (e) => {
            if (e.key === 'Escape') close(false);
            if (e.key === 'Enter') close(true);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [current]);

    const close = (result) => {
        if (!current) return;
        current.resolve(result);
        setQueue((q) => q.slice(1));
    };

    if (!current) return null;

    const Icon = current.danger ? AlertTriangle : HelpCircle;

    return (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4 print:hidden" role="dialog" aria-modal="true">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={() => close(false)} />
            <div className="relative w-full max-w-md rounded-2xl border border-border bg-popover text-popover-foreground shadow-xl p-5 sm:p-6">
                <div className="flex gap-4">
                    <div className={`shrink-0 w-11 h-11 rounded-full flex items-center justify-center ${current.danger ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary'}`}>
                        <Icon size={22} />
                    </div>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-base font-semibold text-foreground">
                            {current.title || (current.danger ? 'Konfirmasi tindakan' : 'Konfirmasi')}
                        </h2>
                        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground whitespace-pre-line break-words">
                            {current.message}
                        </p>
                    </div>
                </div>
                <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                    <button
                        type="button"
                        onClick={() => close(false)}
                        className="h-10 px-4 rounded-lg border border-border bg-card text-sm font-medium text-foreground hover:bg-muted transition-colors"
                    >
                        {current.cancelText || 'Batal'}
                    </button>
                    <button
                        ref={confirmBtnRef}
                        type="button"
                        onClick={() => close(true)}
                        className={`h-10 px-4 rounded-lg text-sm font-semibold text-white transition-colors ${current.danger ? 'bg-destructive hover:opacity-90' : 'bg-primary hover:opacity-90'}`}
                    >
                        {current.confirmText || (current.danger ? 'Ya, lanjutkan' : 'Ya')}
                    </button>
                </div>
            </div>
        </div>
    );
}
