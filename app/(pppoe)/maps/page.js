'use client';

import dynamic from 'next/dynamic';

// Peta penuh layar: filter, pencarian, dan ringkasan melayang di atas peta (lihat CustomerMap)
const CustomerMap = dynamic(() => import('@/components/CustomerMap'), {
    ssr: false,
    loading: () => (
        <div className="flex h-[calc(100dvh-112px)] md:h-[calc(100dvh-60px)] w-full items-center justify-center rounded-[20px] border border-brand-500/25 bg-card">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
        </div>
    ),
});

export default function MapsPage() {
    return (
        <div className="w-full">
            <h1 className="sr-only">Peta pelanggan</h1>
            <CustomerMap />
        </div>
    );
}
