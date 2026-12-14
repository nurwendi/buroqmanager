'use client';

import { cachedFetch } from '@/lib/cached-fetch';
import { AnimatePresence, motion } from 'framer-motion';
import { usePathname } from 'next/navigation';
import { useState, useEffect } from 'react';
import Navbar from "@/components/Navbar";
import BottomDock from '@/components/BottomDock';
import SessionTimeoutHandler from "@/components/SessionTimeoutHandler";
import ConfirmHost from '@/components/ConfirmHost';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { DashboardProvider } from '@/contexts/DashboardContext';

export default function ClientLayout({ children }) {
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

    // Transisi halaman ringan: fade singkat (tanpa geser) agar terasa cepat
    const variants = {
        hidden: { opacity: 0 },
        enter: { opacity: 1 },
        exit: { opacity: 0 },
    };

    return (
        <LanguageProvider>
            <DashboardProvider>
                <div className="relative min-h-screen overflow-x-hidden bg-background text-foreground">
                    <SessionTimeoutHandler />
                    <ConfirmHost />

                    {!isPublicPage && (
                        <>
                            <Navbar />
                        </>
                    )}

                    <AnimatePresence mode="wait">
                        <motion.div
                            key={pathname}
                            variants={variants}
                            initial="hidden"
                            animate="enter"
                            exit="exit"
                            transition={{ type: "tween", ease: "easeOut", duration: 0.15 }}
                            className={`relative z-10 min-h-screen ${!isPublicPage ? 'mx-auto w-full max-w-[1440px] pt-20 px-3 sm:px-4 md:pt-24 md:px-8 pb-10 md:pb-12' : ''}`}
                        >
                            {children}
                        </motion.div>
                    </AnimatePresence>
                </div>
            </DashboardProvider>
        </LanguageProvider>
    );
}
