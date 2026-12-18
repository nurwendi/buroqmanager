'use client';

import { useEffect, useState } from 'react';
import { DashboardProvider } from '@/contexts/DashboardContext';
import DashboardContent from '@/components/dashboard/DashboardContent';
import AppDashboard from '@/components/dashboard/AppDashboard';
import { cachedFetch } from '@/lib/cached-fetch';

export default function DashboardPage() {
    // Admin, teknisi & superadmin: dashboard yang sama dengan aplikasi Android. Pelanggan: dashboard pelanggan.
    const [role, setRole] = useState(null);
    useEffect(() => {
        cachedFetch('/api/auth/me')
            .then((r) => r.json())
            .then((d) => setRole(d?.user?.role || 'unknown'))
            .catch(() => setRole('unknown'));
    }, []);
    // Silent background prefetch for PPPoE Users (warm up browser cache)
    useEffect(() => {
        const timer = setTimeout(() => {
            fetch('/api/pppoe/users').catch(() => {});
        }, 3000); // Wait 3 seconds so we don't block initial dashboard render
        return () => clearTimeout(timer);
    }, []);

    if (role === null) {
        return <div className="flex h-64 items-center justify-center text-muted-foreground">Memuat...</div>;
    }
    if (role !== 'customer') return <AppDashboard />;
    return (
        <DashboardProvider>
            <DashboardContent />
        </DashboardProvider>
    );
}
