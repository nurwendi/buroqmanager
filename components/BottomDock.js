'use client';

import { cachedFetch, invalidateCachedFetch } from '@/lib/cached-fetch';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
    MapPin, Home, Users, Settings, Server, Activity, LogOut, Network, CreditCard, WifiOff, Database, Menu, X, Palette, ClipboardList, Wallet,
    LayoutGrid, UserCheck, Zap, Wifi, Route, ShieldCheck, HardDrive, Save, SlidersHorizontal, MessageSquare, MessageCircle, Shield, FileText, FileCheck, UserCog, Router, Radio, Gauge, Globe, TrendingUp, ArrowLeftRight, Bell, Megaphone
} from 'lucide-react';
import { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import AppLauncher from './AppLauncher';
import NotificationPopover from './NotificationPopover';

export default function BottomDock() {
    const pathname = usePathname();
    const router = useRouter();
    const { t } = useLanguage();
    const [userRole, setUserRole] = useState(null);
    const [userData, setUserData] = useState(null);
    const [isLauncherOpen, setIsLauncherOpen] = useState(false);
    const [isMobile, setIsMobile] = useState(false);

    useEffect(() => {
        cachedFetch('/api/auth/me')
            .then(res => {
                if (res.ok) return res.json();
                throw new Error('Failed to fetch user');
            })
            .then(data => {
                setUserRole(data.user.role?.toLowerCase());
                setUserData(data.user);
            })
            .catch(() => {
                setUserRole(null);
                setUserData(null);
            });
    }, []);

    const handleLogout = async () => {
        invalidateCachedFetch(); await fetch('/api/auth/logout', { method: 'POST' });
        router.push('/login');
    };

    // Desktop Navigation Items (Grouped)
    const desktopNavItems = [
        { href: '/', icon: Home, hoverIcon: LayoutGrid, label: t('sidebar.dashboard'), roles: ['superadmin', 'admin', 'manager', 'partner', 'customer', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/billing', icon: CreditCard, hoverIcon: Wallet, label: t('sidebar.billing'), roles: ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/billing/summary', icon: FileText, hoverIcon: FileCheck, label: 'Ringkasan Tagihan', roles: ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician', 'customer'] },
        { href: '/reports/financial', icon: Activity, hoverIcon: TrendingUp, label: t('sidebar.reports'), roles: ['admin', 'manager', 'partner', 'staff', 'agent', 'technician'] },

        { href: '/users', icon: Users, hoverIcon: Route, label: t('sidebar.users'), roles: ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/offline', icon: WifiOff, hoverIcon: Network, label: t('sidebar.offline'), roles: ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/profiles', icon: Gauge, hoverIcon: Settings, label: t('sidebar.profiles'), roles: ['admin', 'manager'] },
        { href: '/olt', icon: FileText, hoverIcon: Server, label: t('sidebar.olt'), roles: ['admin', 'manager', 'staff', 'technician'] },

        { href: '/system-users', icon: UserCog, hoverIcon: ShieldCheck, label: t('sidebar.systemUsers'), roles: ['admin'] },
        { href: '/superadmin/users', icon: Users, hoverIcon: Globe, label: t('sidebar.allUsers'), roles: ['superadmin'] },
        { href: '/system-admin', icon: Shield, hoverIcon: UserCheck, label: t('sidebar.owners'), roles: ['superadmin'] },
        { href: '/routers', icon: Server, hoverIcon: HardDrive, label: t('sidebar.routers'), roles: ['admin', 'manager'] },

        { href: '/genieacs', icon: Wifi, hoverIcon: Router, label: t('sidebar.genieacs'), roles: ['superadmin'] },
        { href: '/backup', icon: Database, hoverIcon: Save, label: t('sidebar.backup'), roles: ['superadmin'] },
        { href: '/invoice-settings', icon: FileText, hoverIcon: FileCheck, label: t('sidebar.invoiceSettings'), roles: ['superadmin'] },
        { href: '/notifications', icon: Bell, hoverIcon: Bell, label: t('sidebar.notification'), roles: ['superadmin', 'admin', 'manager', 'partner', 'customer', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/logs', icon: ClipboardList, hoverIcon: MessageSquare, label: t('sidebar.logs'), roles: ['admin', 'manager', 'partner', 'customer', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/app-settings', icon: Settings, hoverIcon: SlidersHorizontal, label: t('sidebar.appSettings'), roles: ['superadmin', 'admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
    ].filter(item => {
        return !item.roles || (userRole && item.roles.includes(userRole));
    });

    // Mobile/Launcher Navigation Items (Original Full List)
    const mobileLauncherItems = [
        { href: '/', icon: Home, label: t('sidebar.dashboard'), roles: ['superadmin', 'admin', 'manager', 'partner', 'customer', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/billing', icon: CreditCard, label: t('sidebar.billing'), roles: ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/billing/summary', icon: FileText, label: 'Ringkasan Tagihan', roles: ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician', 'customer'] },
        { href: '/reports/financial', icon: Activity, label: t('sidebar.reports'), roles: ['admin', 'manager', 'partner', 'staff', 'agent', 'technician'] },
        { href: '/users', icon: Users, label: t('sidebar.users'), roles: ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/logs', icon: ClipboardList, label: t('sidebar.logs'), roles: ['admin', 'manager', 'partner', 'customer', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/offline', icon: WifiOff, label: t('sidebar.offline'), roles: ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/profiles', icon: Network, label: t('sidebar.profiles'), roles: ['admin', 'manager'] },
        { href: '/olt', icon: FileText, label: t('sidebar.olt'), roles: ['admin', 'manager', 'staff', 'technician'] },
        { href: '/system-users', icon: UserCog, label: t('sidebar.systemUsers'), roles: ['admin'] },
        { href: '/superadmin/users', icon: Users, label: t('sidebar.allUsers'), roles: ['superadmin'] },
        { href: '/system-admin', icon: Shield, label: t('sidebar.owners'), roles: ['superadmin'] },
        { href: '/routers', icon: Server, label: t('sidebar.routers'), roles: ['admin', 'manager'] },

        { href: '/genieacs', icon: Wifi, label: t('sidebar.genieacs'), roles: ['superadmin'] },
        { href: '/tickets', icon: MessageSquare, label: t('sidebar.tickets') },
        { href: '/chat', icon: MessageCircle, label: 'Chat', roles: ['admin', 'superadmin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/maps', icon: MapPin, label: t('maps.title') || 'Peta Pelanggan', roles: ['admin', 'superadmin', 'manager', 'agent', 'technician'] },
        { href: '/backup', icon: Database, label: t('sidebar.backup'), roles: ['superadmin'] },
        { href: '/invoice-settings', icon: FileText, label: t('sidebar.invoiceSettings'), roles: ['superadmin'] },
        { href: '/app-settings', icon: Settings, label: t('sidebar.appSettings'), roles: ['superadmin', 'admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
    ].filter(item => {
        return !item.roles || (userRole && item.roles.includes(userRole));
    });

    // Select which list to use based on context
    const dockedNavItems = desktopNavItems;
    const launcherNavItems = mobileLauncherItems;

    // Mobile navigation items (Dynamic based on role)
    const mobileNavItems = userRole === 'superadmin' ? [
        { href: '/', icon: Home, label: t('sidebar.dashboard') },
        { href: '/system-admin', icon: Shield, label: t('sidebar.owners') },
        { href: '/tickets', icon: MessageSquare, label: t('sidebar.tickets') },
        { href: '/chat', icon: MessageCircle, label: 'Chat', roles: ['admin', 'superadmin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/app-settings', icon: Settings, label: t('sidebar.settings') || t('sidebar.appSettings') },
    ] : [
        { href: '/', icon: Home, label: t('sidebar.dashboard') },
        { href: '/users', icon: Users, label: t('sidebar.users'), roles: ['admin', 'manager', 'partner', 'staff', 'agent', 'technician'] },
        { href: '/tickets', icon: MessageSquare, label: t('sidebar.tickets') },
        { href: '/chat', icon: MessageCircle, label: 'Chat', roles: ['admin', 'superadmin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/notifications', icon: Bell, label: t('sidebar.notification'), roles: ['admin', 'manager', 'partner', 'staff', 'customer', 'agent', 'technician'] },
        { href: '/app-settings', icon: Settings, label: t('sidebar.settings') || "Settings" },
    ].filter(item => !item.roles || (userRole && item.roles.includes(userRole)));

    // if (userRole === 'customer') return null;

    return (
        <>
            {/* Gradient Definition - Available for both Mobile and Desktop */}
            <svg width="0" height="0" className="absolute block w-0 h-0 overflow-hidden">
                <defs>
                    <linearGradient id="icon-gradient" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="var(--brand-500)" />
                        <stop offset="100%" stopColor="var(--brand-300)" />
                    </linearGradient>
                </defs>
            </svg>

            {/* Desktop Dock - Hidden on Mobile or Mobile App */}
            {!isMobile && (
                <div className="hidden lg:flex fixed bottom-0 left-0 right-0 z-50 justify-center pb-4 print:hidden pointer-events-none">
                    {/* macOS-style Dock Container */}
                    <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 px-4 py-3 pointer-events-auto">
                        <div className="flex items-center gap-14">
                            {/* Menu / Launcher Button */}
                            <button
                                onClick={() => setIsLauncherOpen(!isLauncherOpen)}
                                className="group relative flex flex-col items-center justify-center transition-all duration-300 hover:scale-125 hover:-translate-y-2 w-10"
                            >
                                <div className={`
                                    relative flex flex-col items-center justify-center
                                    w-10 h-10 rounded-xl
                                    transition-all duration-300
                                    bg-gray-100 dark:bg-gray-800
                                    ${isLauncherOpen ? 'bg-accent !text-white' : ''}
                                `}>
                                    {isLauncherOpen ? (
                                        <X
                                            size={20}
                                            className={`
                                            transition-all duration-300
                                            ${isLauncherOpen ? 'text-white' : 'text-gray-600 dark:text-gray-300 group-hover:stroke-[url(#icon-gradient)]'}
                                        `}
                                        />
                                    ) : (
                                        <LayoutGrid
                                            size={20}
                                            className="text-gray-600 dark:text-gray-300 group-hover:stroke-[url(#icon-gradient)] transition-colors duration-300"
                                        />
                                    )}
                                </div>
                                <span className="text-xs font-medium mt-2 whitespace-nowrap px-2 rounded-md transition-all duration-300 text-gray-600 dark:text-gray-400 group-hover:text-gray-900 dark:group-hover:text-gray-200">
                                    {isLauncherOpen ? t('sidebar.close') : t('sidebar.app')}
                                </span>
                                {/* Hover glow effect */}
                                <div className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-primary/20 blur-xl" />
                            </button>

                            <div className="w-px h-8 bg-gray-300 dark:bg-gray-600 mx-2" />

                            {dockedNavItems.map((item) => {
                                const isActive = pathname === item.href || (item.label === 'PPPoE' && ['/users', '/active', '/offline', '/profiles', '/logs'].some(path => pathname.startsWith(path)));
                                const Icon = item.icon;

                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        className="group relative flex flex-col items-center justify-center transition-all duration-300 hover:scale-125 hover:-translate-y-2 w-10"
                                    >
                                        <div className={`
                                            relative flex flex-col items-center justify-center
                                            w-10 h-10 rounded-xl
                                            transition-all duration-300
                                            ${isActive
                                                ? 'bg-accent shadow-lg shadow-accent/50'
                                                : 'bg-gray-100 dark:bg-gray-800'
                                            }
                                        `}>
                                            <Icon
                                                size={20}
                                                className={`
                                                    transition-all duration-300
                                                    ${isActive
                                                        ? 'text-white'
                                                        : 'text-gray-600 dark:text-gray-300 group-hover:stroke-[url(#icon-gradient)]'
                                                    }
                                                `}
                                            />
                                            {item.href === '/notifications' && (
                                                <div className="absolute -top-1 -right-1">
                                                    <NotificationPopover isBadgeOnly={true} />
                                                </div>
                                            )}
                                        </div>

                                        <span className={`
                                            text-xs font-medium mt-2 whitespace-nowrap px-2 rounded-md
                                            transition-all duration-300
                                            ${isActive
                                                ? 'text-accent dark:text-blue-400'
                                                : 'text-gray-600 dark:text-gray-400 group-hover:text-gray-900 dark:group-hover:text-gray-200'
                                            }
                                        `}>
                                            {item.label}
                                        </span>

                                        <div className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-primary/20 blur-xl" />
                                    </Link>
                                );
                            })}

                            <div className="w-px h-8 bg-gray-300 dark:bg-gray-600 mx-2" />

                            {/* Logout Button */}
                            <button
                                onClick={handleLogout}
                                title={t('sidebar.logout')}
                                className="group relative flex flex-col items-center justify-center transition-all duration-300 hover:scale-125 hover:-translate-y-2 w-10"
                            >
                                <div className="relative flex flex-col items-center justify-center w-10 h-10 rounded-xl bg-gray-100 dark:bg-gray-800 group-hover:bg-white dark:group-hover:bg-gray-800 group-hover:text-red-500 group-hover:shadow-lg group-hover:shadow-red-400/20 transition-all duration-300">
                                    <LogOut
                                        size={20}
                                        className="text-gray-600 dark:text-gray-300 group-hover:stroke-[url(#icon-gradient)] transition-colors duration-300"
                                    />
                                </div>
                                <span className="text-xs font-medium mt-2 whitespace-nowrap px-2 rounded-md transition-all duration-300 text-gray-600 dark:text-gray-400 group-hover:text-gray-900 dark:group-hover:text-gray-200">
                                    {t('sidebar.logout')}
                                </span>
                                {/* Hover glow effect */}
                                <div className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-red-400/10 blur-xl" />
                            </button>
                        </div>
                    </div>
                </div>
            )}


            {/* Mobile Bottom Navigation - Visible on Mobile Only OR Mobile App Mode */}
            <div className={`${!isMobile ? 'lg:hidden' : ''} fixed bottom-0 left-0 right-0 z-[102] print:hidden`}>
                <div className="relative">
                    {/* Bottom Bar */}
                    <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl border-t border-white/20 dark:border-white/10 shadow-2xl">
                        <div className="flex items-center justify-between px-2 py-2">
                            {/* Left Items */}
                            {mobileNavItems.slice(0, 2).map((item) => {
                                const isActive = pathname === item.href;
                                const Icon = item.icon;

                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        className="flex flex-col items-center justify-center min-w-[60px]"
                                    >
                                        <div className={`
                                            p-1 rounded-xl transition-all duration-300
                                            ${isActive
                                                ? 'bg-blue-50 dark:bg-gray-800/50'
                                                : 'bg-transparent'
                                            }
                                        `}>
                                            <Icon
                                                size={24}
                                                className={`
                                                    ${isActive
                                                        ? 'stroke-[url(#icon-gradient)]'
                                                        : 'text-gray-600 dark:text-gray-400'
                                                    }
                                                `}
                                            />
                                        </div>
                                        <span className={`
                                            text-xs font-medium mt-1
                                            ${isActive
                                                ? 'text-accent'
                                                : 'text-gray-600 dark:text-gray-400'
                                            }
                                        `}>
                                            {item.label}
                                        </span>
                                    </Link>
                                );
                            })}

                            {/* Center Menu Button (Integrated) */}
                            <button
                                onClick={() => setIsLauncherOpen(!isLauncherOpen)}
                                className="flex flex-col items-center justify-center min-w-[60px]"
                            >
                                <div className={`
                                    p-1 rounded-xl transition-all duration-300
                                    ${isLauncherOpen
                                        ? 'bg-red-500 text-white shadow-lg shadow-red-500/30'
                                        : 'bg-accent text-white shadow-lg shadow-accent/30'
                                    }
                                `}>
                                    {isLauncherOpen ? (
                                        <X size={24} />
                                    ) : (
                                        <Menu size={24} />
                                    )}
                                </div>
                                <span className={`
                                    text-xs font-medium mt-1
                                    ${isLauncherOpen
                                        ? 'text-red-500'
                                        : 'text-accent'
                                    }
                                `}>
                                    {isLauncherOpen ? t('sidebar.close') : t('sidebar.app')}
                                </span>
                            </button>

                            {/* Right Items */}
                            {mobileNavItems.slice(2).map((item) => {
                                const isActive = pathname === item.href;
                                const Icon = item.icon;

                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        className="flex flex-col items-center justify-center min-w-[60px]"
                                    >
                                        <div className={`
                                            p-1 rounded-xl transition-all duration-300 relative
                                            ${isActive
                                                ? 'bg-blue-50 dark:bg-gray-800/50'
                                                : 'bg-transparent'
                                            }
                                        `}>
                                            <Icon
                                                size={24}
                                                className={`
                                                    ${isActive
                                                        ? 'stroke-[url(#icon-gradient)]'
                                                        : 'text-gray-600 dark:text-gray-400'
                                                    }
                                                `}
                                            />
                                            {item.href === '/notifications' && (
                                                <div className="absolute -top-2 -right-2">
                                                    <NotificationPopover isBadgeOnly={true} />
                                                </div>
                                            )}
                                        </div>
                                        <span className={`
                                            text-xs font-medium mt-1
                                            ${isActive
                                                ? 'text-accent'
                                                : 'text-gray-600 dark:text-gray-400'
                                            }
                                        `}>
                                            {item.label}
                                        </span>
                                    </Link>
                                );
                            })}

                            
                        </div>
                    </div>
                </div>
            </div>

            {/* App Launcher - Fullscreen on Mobile */}
            <AppLauncher
                isOpen={isLauncherOpen}
                onClose={() => setIsLauncherOpen(false)}
                navItems={launcherNavItems}
                currentPath={pathname}
            />
        </>
    );
}
