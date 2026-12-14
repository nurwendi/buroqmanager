'use client';

import { cachedFetch, invalidateCachedFetch } from '@/lib/cached-fetch';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { MapPin, Home, Users, Settings, LogOut, Menu, X, Network, Share2, DollarSign, Wallet, FileText, Lock, Globe, Server, Cloud, Database, Palette, ClipboardList, ShieldAlert, Activity, ChevronDown, Router, Megaphone, Bell, MessageSquare, MessageCircle, CreditCard, WifiOff, UserCog, Shield, Sun, Moon } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTheme } from '@/contexts/ThemeContext';
import NotificationPopover from './NotificationPopover';

export default function Navbar() {
    const pathname = usePathname();
    const router = useRouter();
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [isPppoeOpen, setIsPppoeOpen] = useState(false);
    const [isBillingOpen, setIsBillingOpen] = useState(false);
    const [appSettings, setAppSettings] = useState({ appName: 'Mikrotik Manager', logoUrl: '' });
    const [userRole, setUserRole] = useState(null);
    const { t, resolvedLanguage, setLanguage } = useLanguage();
    const { updateTheme, effectiveMode } = useTheme();

    // Refs for dropdown containers — used to close dropdowns on outside click
    const billingDropdownRef = useRef(null);
    const pppoeDropdownRef = useRef(null);
    const mobileMenuRef = useRef(null);

    const toggleTheme = () => {
        const newMode = effectiveMode === 'dark' ? 'light' : 'dark';
        updateTheme({ mode: newMode });
    };

    useEffect(() => {
        fetchAppSettings();
        fetchUserRole();
    }, []);

    // Close dropdowns when clicking outside — use mousedown (fires before click) to avoid race condition
    useEffect(() => {
        const handleOutsideClick = (e) => {
            // Do not close if clicking inside the mobile menu wrapper
            if (mobileMenuRef.current && mobileMenuRef.current.contains(e.target)) {
                return;
            }
            if (billingDropdownRef.current && !billingDropdownRef.current.contains(e.target)) {
                setIsBillingOpen(false);
            }
            if (pppoeDropdownRef.current && !pppoeDropdownRef.current.contains(e.target)) {
                setIsPppoeOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutsideClick);
        return () => document.removeEventListener('mousedown', handleOutsideClick);
    }, []);

    const fetchUserRole = async () => {
        try {
            const res = await cachedFetch('/api/auth/me');
            if (res.ok) {
                const data = await res.json();
                setUserRole(data.user?.role?.toLowerCase());
            }
        } catch (error) {
            console.error('Failed to fetch user role', error);
        }
    };

    const fetchAppSettings = async () => {
        try {
            const res = await cachedFetch('/api/app-settings');
            if (res.ok) {
                const data = await res.json();
                setAppSettings(data);
            }
        } catch (error) {
            console.error('Failed to fetch app settings', error);
        }
    };

    const handleLogout = async () => {
        invalidateCachedFetch(); await fetch('/api/auth/logout', { method: 'POST' });
        router.push('/login');
    };

    const toggleMobileMenu = () => {
        setIsMobileMenuOpen(!isMobileMenuOpen);
    };

    const closeMobileMenu = () => {
        setIsMobileMenuOpen(false);
        setIsPppoeOpen(false);
        setIsBillingOpen(false);
    };

    const navItems = [
        { href: '/', icon: Home, label: t('sidebar.dashboard') },
        { href: '/tickets', icon: MessageSquare, label: t('sidebar.tickets') },
        { href: '/chat', icon: MessageCircle, label: 'Chat', roles: ['admin', 'superadmin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/maps', icon: MapPin, label: t('maps.navTitle') || 'Peta', roles: ['admin', 'superadmin', 'manager', 'agent', 'technician'] },
        { href: '/genieacs', icon: Router, label: t('sidebar.genieacs'), roles: ['superadmin'] },
    ].filter(item => !item.roles || (userRole && item.roles.includes(userRole)));

    const billingReportItems = [
        { href: '/billing', icon: CreditCard, label: t('sidebar.billing'), roles: ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/billing/summary', icon: FileText, label: 'Ringkasan Tagihan', roles: ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician', 'customer'] },
        { href: '/reports/financial', icon: FileText, label: t('sidebar.reports'), roles: ['admin', 'manager', 'partner', 'staff', 'agent', 'technician'] },
    ].filter(item => !item.roles || (userRole && item.roles.includes(userRole)));

    const pppoeItems = [
        { href: '/users', icon: Users, label: t('sidebar.users'), roles: ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/active', icon: Activity, label: t('sidebar.activeConnections'), roles: ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/offline', icon: WifiOff, label: t('sidebar.offline'), roles: ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'] },
        { href: '/profiles', icon: Settings, label: t('sidebar.profiles'), roles: ['admin', 'manager'] },
        { href: '/drop-users', icon: ShieldAlert, label: t('sidebar.dropIsolir'), roles: ['admin', 'manager'] },
        { href: '/olt', icon: FileText, label: t('sidebar.olt'), roles: ['admin', 'manager', 'staff', 'technician'] },
    ].filter(item => !item.roles || (userRole && item.roles.includes(userRole)));

    const settingsItems = [
        { href: '/routers', icon: Server, label: t('sidebar.routers'), roles: ['admin', 'manager'] },
        { href: '/system-users', icon: UserCog, label: t('sidebar.systemUsers'), roles: ['admin'] },
        { href: '/superadmin/users', icon: Users, label: t('sidebar.allUsers'), roles: ['superadmin'] },
        { href: '/system-admin', icon: Shield, label: t('sidebar.owners'), roles: ['superadmin'] },
    ].filter(item => {
        if (userRole === 'editor') {
            return !['/app-settings', '/routers', '/nat'].includes(item.href);
        }
        if (userRole === 'superadmin' && item.href === '/routers') {
            return false;
        }
        if (item.roles && userRole && !item.roles.includes(userRole)) return false;
        return true;
    });

    return (
        <nav className="fixed top-0 left-0 right-0 z-50 bg-card/90 backdrop-blur-md border-b border-border shadow-sm print:hidden" style={{ paddingTop: "env(safe-area-inset-top)" }}>
            <div className="mx-auto w-full max-w-[1440px] px-3 sm:px-4 md:px-8">
                <div className="flex items-center justify-between h-16">
                    {/* Logo */}
                    <Link href="/" className="flex shrink-0 items-center gap-3 mr-2">
                        {appSettings.logoUrl ? (
                            <img loading="lazy" decoding="async"
                                src={appSettings.logoUrl}
                                alt="Logo"
                                className="h-9 w-auto max-w-[160px] object-contain"
                                onError={(e) => {
                                    e.target.style.display = 'none';
                                    e.target.nextSibling.style.display = 'flex';
                                }}
                            />
                        ) : null}
                        <div className={`w-9 h-9 bg-primary rounded-lg flex items-center justify-center font-bold text-lg text-primary-foreground ${appSettings.logoUrl ? 'hidden' : ''}`}>
                            {appSettings.appName ? appSettings.appName.charAt(0).toUpperCase() : 'M'}
                        </div>
                        {!appSettings.logoUrl && (
                            <span className="text-lg font-bold tracking-tight whitespace-nowrap hidden sm:block lg:hidden xl:block text-foreground">{appSettings.appName}</span>
                        )}
                    </Link>


                    {/* Desktop Navigation */}
                    <div className="hidden lg:flex items-center gap-0.5 xl:gap-1">
                        {/* Dashboard */}
                        {navItems.filter(item => item.href === '/').map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                title={item.label}
                                className={`flex items-center gap-2 whitespace-nowrap px-3 py-2 rounded-lg transition-all duration-200 ${pathname === item.href
                                    ? 'bg-primary text-primary-foreground shadow-sm'
                                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                    }`}
                            >
                                <item.icon size={18} />
                                <span className="hidden xl:inline">{item.label}</span>
                            </Link>
                        ))}

                        {/* Billing & Reports Dropdown */}
                        {billingReportItems.length > 0 && (
                            <div className="relative" ref={billingDropdownRef}>
                                <button
                                    onClick={() => setIsBillingOpen(!isBillingOpen)}
                                    className={`flex items-center gap-2 whitespace-nowrap px-3 py-2 rounded-lg transition-all duration-200 ${billingReportItems.some(item => pathname === item.href)
                                        ? 'bg-primary text-primary-foreground shadow-sm'
                                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                        }`}
                                >
                                    <CreditCard size={18} />
                                    <span className="hidden xl:inline">{t('sidebar.billing') || 'Billing'}</span>
                                    <ChevronDown size={16} className={`transition-transform ${isBillingOpen ? 'rotate-180' : ''}`} />
                                </button>

                                {isBillingOpen && (
                                    <div className="absolute top-full mt-2 bg-popover text-popover-foreground rounded-xl shadow-lg py-1.5 min-w-[220px] border border-border">
                                        {billingReportItems.map((item) => (
                                            <Link
                                                key={item.href}
                                                href={item.href}
                                title={item.label}
                                                onClick={() => setIsBillingOpen(false)}
                                                className={`flex items-center gap-2 px-4 py-2 hover:bg-muted transition-colors rounded-lg mx-1.5 ${pathname === item.href
                                                    ? 'text-primary font-semibold bg-primary/10'
                                                    : 'text-foreground/80'
                                                    }`}
                                            >
                                                <item.icon size={16} />
                                                <span className="text-sm">{item.label}</span>
                                            </Link>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* PPPoE Dropdown */}
                        {userRole !== 'customer' && userRole !== 'superadmin' && (
                            <div className="relative" ref={pppoeDropdownRef}>
                                <button
                                    onClick={() => setIsPppoeOpen(!isPppoeOpen)}
                                    className={`flex items-center gap-2 whitespace-nowrap px-3 py-2 rounded-lg transition-all duration-200 ${pppoeItems.some(item => pathname === item.href)
                                        ? 'bg-primary text-primary-foreground shadow-sm'
                                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                        }`}
                                >
                                    <Network size={18} />
                                    <span className="hidden xl:inline">PPPoE</span>
                                    <ChevronDown size={16} className={`transition-transform ${isPppoeOpen ? 'rotate-180' : ''}`} />
                                </button>

                                {/* Dropdown Menu */}
                                {isPppoeOpen && (
                                    <div className="absolute top-full mt-2 bg-popover text-popover-foreground rounded-xl shadow-lg py-1.5 min-w-[220px] border border-border">
                                        {pppoeItems.map((item) => (
                                            <Link
                                                key={item.href}
                                                href={item.href}
                                title={item.label}
                                                onClick={() => setIsPppoeOpen(false)}
                                                className={`flex items-center gap-2 px-4 py-2 hover:bg-muted transition-colors rounded-lg mx-1.5 ${pathname === item.href
                                                    ? 'text-primary font-semibold bg-primary/10'
                                                    : 'text-foreground/80'
                                                    }`}
                                            >
                                                <item.icon size={16} />
                                                <span className="text-sm">{item.label}</span>
                                            </Link>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Rest of Desktop Nav Items */}
                        {navItems.filter(item => item.href !== '/').map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                title={item.label}
                                className={`flex items-center gap-2 whitespace-nowrap px-3 py-2 rounded-lg transition-all duration-200 ${pathname === item.href
                                    ? 'bg-primary text-primary-foreground shadow-sm'
                                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                    }`}
                            >
                                <item.icon size={18} />
                                <span className="hidden 2xl:inline">{item.label}</span>
                            </Link>
                        ))}

                        {/* Settings Items */}
                        {userRole !== 'customer' && settingsItems.map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                title={item.label}
                                className={`flex items-center gap-2 whitespace-nowrap px-3 py-2 rounded-lg transition-all duration-200 ${pathname === item.href
                                    ? 'bg-primary text-primary-foreground shadow-sm'
                                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                    }`}
                            >
                                <item.icon size={18} />
                                <span className="hidden 2xl:inline">{item.label}</span>
                            </Link>
                        ))}

                        {/* Language Toggle */}
                        <button
                            onClick={() => setLanguage(resolvedLanguage === 'id' ? 'en' : 'id')}
                            className="p-2 rounded-lg transition-colors relative text-muted-foreground hover:bg-muted hover:text-foreground flex items-center justify-center font-bold text-sm w-10 h-10"
                            title={resolvedLanguage === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}
                        >
                            {resolvedLanguage === 'id' ? 'ID' : 'EN'}
                        </button>

                        {/* Theme Toggle */}
                        <button
                            onClick={toggleTheme}
                            className="p-2 rounded-lg transition-colors relative text-muted-foreground hover:bg-muted hover:text-foreground"
                            title={effectiveMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                        >
                            {effectiveMode === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
                        </button>

                        {/* Notifications Link */}
                        <Link
                            href="/notifications"
                            className={`p-2 rounded-lg transition-colors relative mr-2 ${pathname === '/notifications'
                                ? 'bg-primary text-primary-foreground shadow-sm'
                                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                }`}
                            title={t('sidebar.notification')}
                        >
                            <Bell size={20} />
                            <div className="absolute top-1 right-1">
                                <NotificationPopover isBadgeOnly={true} />
                            </div>
                        </Link>

                        {/* Logs */}
                        {userRole !== 'customer' && userRole !== 'superadmin' && (
                            <Link
                                href="/logs"
                                className={`p-2 rounded-lg transition-colors ${pathname === '/logs'
                                        ? 'bg-primary text-primary-foreground shadow-sm'
                                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                    }`}
                                title={t('sidebar.logs')}
                            >
                                <ClipboardList size={20} />
                            </Link>
                        )}

                        {/* Settings Icon Link */}
                        {userRole !== 'customer' && (
                            <Link
                                href="/app-settings"
                                className={`p-2 rounded-lg transition-colors ${pathname === '/app-settings'
                                        ? 'bg-primary text-primary-foreground shadow-sm'
                                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                    }`}
                                title={t('sidebar.appSettings')}
                            >
                                <Settings size={20} />
                            </Link>
                        )}

                        {/* Logout Button - Hide for customers as they have it in dashboard */}
                        {userRole !== 'customer' && (
                            <button
                                onClick={handleLogout}
                                className="flex items-center gap-2 px-3 py-2 rounded-lg text-destructive hover:bg-destructive/10 transition-colors ml-1"
                            >
                                <LogOut size={18} />
                                <span className="hidden 2xl:inline">{t('sidebar.logout')}</span>
                            </button>
                        )}
                    </div>

                    {/* Mobile Menu & Theme Toggle */}
                    <div className="flex lg:hidden items-center gap-1">
                        <button
                            onClick={() => setLanguage(resolvedLanguage === 'id' ? 'en' : 'id')}
                            className="p-2 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground font-bold text-sm w-10 h-10 flex items-center justify-center"
                            title={resolvedLanguage === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}
                        >
                            {resolvedLanguage === 'id' ? 'ID' : 'EN'}
                        </button>
                        <button
                            onClick={toggleTheme}
                            className="p-2 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground flex items-center justify-center w-10 h-10"
                            title={effectiveMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                        >
                            {effectiveMode === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
                        </button>
                        <button
                            onClick={toggleMobileMenu}
                            className="p-2 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground flex items-center justify-center w-10 h-10"
                        >
                            {isMobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
                        </button>
                    </div>
                </div>

                {/* Mobile Menu */}
                {isMobileMenuOpen && (
                    <div className="lg:hidden pb-4" ref={mobileMenuRef}>
                        {navItems.filter(item => item.href === '/').map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={closeMobileMenu}
                                className={`flex items-center gap-2 px-4 py-3 rounded-lg transition-colors ${pathname === item.href
                                    ? 'bg-primary text-primary-foreground shadow-sm'
                                    : 'text-foreground/80 hover:bg-muted hover:text-foreground'
                                    }`}
                            >
                                <item.icon size={18} />
                                <span>{item.label}</span>
                            </Link>
                        ))}

                        {/* Mobile Billing & Reports Dropdown */}
                        {billingReportItems.length > 0 && (
                            <div>
                                <button
                                    onClick={() => setIsBillingOpen(!isBillingOpen)}
                                    className="flex items-center justify-between w-full px-4 py-3 rounded-lg text-foreground/80 hover:bg-muted hover:text-foreground transition-colors"
                                >
                                    <div className="flex items-center gap-2">
                                        <CreditCard size={18} />
                                        <span>{t('sidebar.billing') || 'Billing'}</span>
                                    </div>
                                    <ChevronDown size={16} className={`transition-transform ${isBillingOpen ? 'rotate-180' : ''}`} />
                                </button>

                                {isBillingOpen && (
                                    <div className="ml-6 mt-1">
                                        {billingReportItems.map((item) => (
                                            <Link
                                                key={item.href}
                                                href={item.href}
                                                onClick={closeMobileMenu}
                                                className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${pathname === item.href
                                                    ? 'bg-primary text-primary-foreground shadow-sm'
                                                    : 'text-foreground/80 hover:bg-muted hover:text-foreground'
                                                    }`}
                                            >
                                                <item.icon size={16} />
                                                <span className="text-sm">{item.label}</span>
                                            </Link>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {navItems.filter(item => item.href !== '/').map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={closeMobileMenu}
                                className={`flex items-center gap-2 px-4 py-3 rounded-lg transition-colors ${pathname === item.href
                                    ? 'bg-primary text-primary-foreground shadow-sm'
                                    : 'text-foreground/80 hover:bg-muted hover:text-foreground'
                                    }`}
                            >
                                <item.icon size={18} />
                                <span>{item.label}</span>
                            </Link>
                        ))}

                        {/* PPPoE Section */}
                        {userRole !== 'customer' && userRole !== 'superadmin' && (
                            <div>
                            <button
                                onClick={() => setIsPppoeOpen(!isPppoeOpen)}
                                className="flex items-center justify-between w-full px-4 py-3 rounded-lg text-foreground/80 hover:bg-muted hover:text-foreground transition-colors"
                            >
                                <div className="flex items-center gap-2">
                                    <Network size={18} />
                                    <span>PPPoE</span>
                                </div>
                                <ChevronDown size={16} className={`transition-transform ${isPppoeOpen ? 'rotate-180' : ''}`} />
                            </button>

                            {isPppoeOpen && (
                                <div className="ml-6 mt-1">
                                    {pppoeItems.map((item) => (
                                        <Link
                                            key={item.href}
                                            href={item.href}
                                            onClick={closeMobileMenu}
                                            className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${pathname === item.href
                                                ? 'bg-primary text-primary-foreground shadow-sm'
                                                : 'text-foreground/80 hover:bg-muted hover:text-foreground'
                                                }`}
                                        >
                                            <item.icon size={16} />
                                            <span className="text-sm">{item.label}</span>
                                        </Link>
                                    ))}
                                </div>
                            )}
                            </div>
                        )}

                        {/* Settings Items */}
                        {userRole !== 'customer' && settingsItems.map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={closeMobileMenu}
                                className={`flex items-center gap-2 px-4 py-3 rounded-lg transition-colors ${pathname === item.href
                                    ? 'bg-primary text-primary-foreground shadow-sm'
                                    : 'text-foreground/80 hover:bg-muted hover:text-foreground'
                                    }`}
                            >
                                <item.icon size={18} />
                                <span>{item.label}</span>
                            </Link>
                        ))}

                        {/* Mobile Notifications and Settings */}
                        {userRole !== 'customer' && (
                            <>
                                <Link
                                    href="/notifications"
                                    onClick={closeMobileMenu}
                                    className={`flex items-center gap-2 px-4 py-3 rounded-lg transition-colors ${pathname === '/notifications'
                                        ? 'bg-primary text-primary-foreground shadow-sm'
                                        : 'text-foreground/80 hover:bg-muted hover:text-foreground'
                                        }`}
                                >
                                    <Bell size={18} />
                                    <span>{t('sidebar.notification')}</span>
                                </Link>
                                <Link
                                    href="/app-settings"
                                    onClick={closeMobileMenu}
                                    className={`flex items-center gap-2 px-4 py-3 rounded-lg transition-colors ${pathname === '/app-settings'
                                        ? 'bg-primary text-primary-foreground shadow-sm'
                                        : 'text-foreground/80 hover:bg-muted hover:text-foreground'
                                        }`}
                                >
                                    <Settings size={18} />
                                    <span>{t('sidebar.settings')}</span>
                                </Link>
                            </>
                        )}

                        {/* Mobile Logout */}
                        <button
                            onClick={() => {
                                handleLogout();
                                closeMobileMenu();
                            }}
                            className="flex items-center gap-2 px-4 py-3 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-500 transition-colors w-full mt-2"
                        >
                            <LogOut size={18} />
                            <span>{t('sidebar.logout')}</span>
                        </button>
                    </div>
                )}
            </div>
        </nav>
    );
}
