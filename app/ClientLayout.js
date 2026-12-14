'use client';

import { cachedFetch } from '@/lib/cached-fetch';
import { usePathname } from 'next/navigation';
import { useState, useEffect } from 'react';
import Navbar from "@/components/Navbar";
import BottomDock from '@/components/BottomDock';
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
    const isIsolirPage = pathname.startsWith('/isolir');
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
                <div className="relative min-h-screen overflow-x-hidden bg-background text-foreground">
                    <SessionTimeoutHandler />
                    <ConfirmHost />
                    <ErrorReporter />

                    {!isPublicPage && (
                        <>
                            <Navbar />
                        </>
                    )}

                    {/* Transisi halaman: fade CSS singkat (tanpa pustaka animasi di setiap halaman) */}
                    <div
                        key={pathname}
                        className={`page-enter relative z-10 min-h-screen ${!isPublicPage ? 'mx-auto w-full max-w-[1440px] pt-20 px-3 sm:px-4 md:pt-24 md:px-8 pb-10 md:pb-12' : ''}`}
                    >
                        {children}
                    </div>
                </div>
            </DashboardProvider>
        </LanguageProvider>
    );
}
