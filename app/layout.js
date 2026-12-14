import './globals.css'
export const dynamic = 'force-dynamic';

// Viewport standar Next.js (hindari duplikasi meta manual)
export const viewport = {
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
    themeColor: [
        { media: '(prefers-color-scheme: light)', color: '#f6f8fb' },
        { media: '(prefers-color-scheme: dark)', color: '#0b1220' },
    ],
};

import { Plus_Jakarta_Sans } from 'next/font/google'
import ClientLayout from './ClientLayout';
import { ThemeProvider } from '@/contexts/ThemeContext';

// Font utama: Plus Jakarta Sans (terbaca baik di layar kecil, karakter khas & profesional)
const appFont = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--font-app', display: 'swap' });


import db from '@/lib/db';

export async function generateMetadata() {
    if (process.env.BUILD_MODE === 'mobile') {
        return {
            title: {
                default: 'Buroq Billing',
                template: '%s | Buroq Billing',
            },
            description: 'Professional MikroTik PPPoE Management System (Mobile)',
        };
    }

    try {
        const setting = await db.systemSetting.findUnique({
            where: { key: 'app_settings' }
        });

        if (setting) {
            const data = JSON.parse(setting.value);
            const appName = data.appName || 'Mikrotik Manager';
            const settings = JSON.parse(setting.value);
            return {
                title: {
                    default: appName,
                    template: `%s | ${appName}`,
                },
                description: 'Professional MikroTik PPPoE Management System',
                manifest: '/manifest.json',
                icons: {
                    icon: data.faviconUrl || '/favicon.ico',
                    shortcut: data.faviconUrl || '/favicon.ico',
                    apple: data.logoUrl || '/apple-touch-icon.png', // Keep logo for apple touch icon
                },
            };
        }
    } catch (error) {
        console.error('Error reading app settings:', error);
    }
    return {
        title: {
            default: 'Buroq Billing',
            template: '%s | Buroq Billing',
        },
        description: 'Professional MikroTik PPPoE Management System',
    };
}

import { Toaster } from "@/components/ui/sonner";

export default function RootLayout({ children }) {
    return (
        <html lang="id" suppressHydrationWarning>
            <body className={`${appFont.variable} ${appFont.className}`}>

                <ThemeProvider>
                    <ClientLayout>
                        {children}
                    </ClientLayout>
                    <Toaster />
                </ThemeProvider>
            </body>
        </html>
    );
}
