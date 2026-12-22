'use client';

import { cachedFetch } from '@/lib/cached-fetch';
import { usePathname } from 'next/navigation';
import { useState, useEffect } from 'react';
import AppRail from "@/components/AppRail";
import SectionTabs from "@/components/SectionTabs";
import SessionTimeoutHandler from "@/components/SessionTimeoutHandler";
import ConfirmHost from '@/components/ConfirmHost';
import ErrorReporter from '@/components/ErrorReporter';
import { installFetchGuard } from '@/lib/api-client';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { DashboardProvider } from '@/contexts/DashboardContext';

export default function ClientLayout({ children }) {
    // Sesi habis (401) di halaman mana pun -> otomatis ke halaman login
    useEffect(() => { installFetchGuard(); }, []);

    const pathname = usePathname();
    const isLoginPage = pathname === '/login';
    const isInvoicePage = pathname.startsWith('/invoice') && !pathname.startsWith('/invoice-settings');
    const isIsolirPage = pathname.startsWith('/isolir') || pathname.startsWith('/v/'); // /v/ = verifikasi struk publik
    const isPublicPage = isLoginPage || isInvoicePage || isIsolirPage;

    useEffect(() => {
        // Sync Title from Settings
        cachedFetch('/api/app-settings')
            .then(res => res.json())
            .then(data => {
                if (data.appName) {
                    document.title = data.appName;
                }
            })
            .catch(err => console.error('Failed to load app settings', err));
    }, []);

    return (
        <LanguageProvider>
            <DashboardProvider>
                <div className={`relative min-h-screen overflow-x-hidden bg-background text-foreground ${!isPublicPage ? 'app-space-bg' : ''}`}>
                    <SessionTimeoutHandler />
                    <ConfirmHost />
                    <ErrorReporter />

                    {!isPublicPage && <AppRail />}

                    {/* Transisi halaman: fade CSS singkat (tanpa pustaka animasi di setiap halaman) */}
                    <div
                        key={pathname}
                        className={`page-enter relative z-10 min-h-screen ${!isPublicPage ? 'w-full max-w-none pt-[72px] px-3 pb-10 md:pl-[112px] md:pr-8 md:pt-7 md:pb-8' : ''}`}
                    >
                        {!isPublicPage && <SectionTabs />}
                        {children}
                    </div>
                </div>
            </DashboardProvider>
        </LanguageProvider>
    );
}
