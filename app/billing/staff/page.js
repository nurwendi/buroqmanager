'use client';

import { cachedFetch } from '@/lib/cached-fetch';
import { useState, useEffect } from 'react';
import { DollarSign, Users, UserCheck, UserX, Calendar, TrendingUp, Wallet, ShieldCheck, BarChart2, FileText, Search, Smartphone, Download } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { motion } from '@/lib/motion';
import dynamic from 'next/dynamic';

// Grafik dimuat terpisah (recharts besar) agar halaman & dashboard staf tampil lebih cepat
const StaffPerformanceChart = dynamic(() => import('@/components/billing/StaffPerformanceChart'), {
    ssr: false,
    loading: () => <div className="h-full w-full rounded-xl bg-muted animate-pulse" />,
});

import HeaderBanner from '@/components/HeaderBanner';
import Select from '@/components/ui/form-select';

export default function StaffBillingPage() {
    const { t, resolvedLanguage } = useLanguage();
    const [stats, setStats] = useState(null);
    const [yearlyStats, setYearlyStats] = useState([]);
    const [loading, setLoading] = useState(true);
    const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
    const [payments, setPayments] = useState([]);
    const [filteredPayments, setFilteredPayments] = useState([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [user, setUser] = useState({ name: '', avatar: '', role: '' });

    useEffect(() => {
        // Fetch User Info
        cachedFetch('/api/auth/me')
            .then(res => res.json())
            .then(data => {
                setUser({
                    name: data.user.fullName || data.user.username,
                    avatar: data.user.avatar || '',
                    role: data.user.role
                });
            })
            .catch(err => console.error('Failed to fetch user', err));

        fetchStats();
        fetchYearlyStats();
        fetchPayments();
    }, [selectedMonth, selectedYear]);

    useEffect(() => {
        if (payments) {
            const lowerTerm = searchTerm.toLowerCase();
            const filtered = payments.filter(p =>
                (p.username || '').toLowerCase().includes(lowerTerm) ||
                (p.invoiceNumber || '').toLowerCase().includes(lowerTerm)
            );
            setFilteredPayments(filtered);
        }
    }, [payments, searchTerm]);

    const fetchStats = async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/billing/stats/agent?month=${selectedMonth}&year=${selectedYear}`);
            if (res.ok) {
                const data = await res.json();
                setStats(data.stats);
            }
        } catch (error) {
            console.error('Failed to fetch stats', error);
        } finally {
            setLoading(false);
        }
    };

    const fetchYearlyStats = async () => {
        try {
            const res = await fetch(`/api/billing/stats/agent?type=yearly&year=${selectedYear}`);
            if (res.ok) {
                const data = await res.json();
                setYearlyStats(data.yearlyStats);
            }
        } catch (error) {
            console.error('Failed to fetch yearly stats', error);
        }
    };

    const fetchPayments = async () => {
        try {
            const res = await fetch(`/api/billing/payments?month=${selectedMonth}&year=${selectedYear}`);
            if (res.ok) {
                const data = await res.json();
                setPayments(data);
                setFilteredPayments(data);
            }
        } catch (error) {
            console.error('Failed to fetch payments', error);
        }
    };

    const formatCurrency = (amount) => {
        return new Intl.NumberFormat(resolvedLanguage === 'id' ? 'id-ID' : 'en-US', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(amount || 0);
    };

    const months = resolvedLanguage === 'id' ?
        ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'] :
        ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

    const containerVariants = {
        hidden: { opacity: 0 },
        visible: {
            opacity: 1,
            transition: {
                staggerChildren: 0.1
            }
        }
    };

    const itemVariants = {
        hidden: { y: 20, opacity: 0 },
        visible: {
            y: 0,
            opacity: 1
        }
    };

    // Calculate dynamic year range (e.g. current year - 2 to current year + 1)
    const currentYear = new Date().getFullYear();
    const availableYears = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1];

    if (loading && !stats) {
        return (
            <div className="flex h-64 items-center justify-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            </div>
        );
    }

    return (
        <div className="space-y-8 pb-12">
            {/* Global Header Banner */}
            <HeaderBanner showActionsOnMobile
                title={t('billing.staffDashboardTitle')}
                description="Dashboard penagihan staf dan monitoring performa koleksi insentif."
            >
                <div className="flex items-center gap-3 bg-white/20 backdrop-blur-md border border-white/30 text-white p-2 rounded-xl shadow-lg">
                    <div className="p-1 px-2 text-xs font-bold uppercase tracking-widest opacity-80 border-r border-white/20">
                        {selectedYear}
                    </div>
                    <Select
                        value={selectedMonth}
                        onChange={(e) => setSelectedMonth(parseInt(e.target.value))}
                        className="bg-transparent outline-none font-bold cursor-pointer text-sm appearance-none pr-1"
                    >
                        {months.map((m, i) => (
                            <option key={i} value={i} className="text-gray-900 dark:text-white dark:bg-gray-800">{m}</option>
                        ))}
                    </Select>
                </div>
            </HeaderBanner>

            {/* Profile Section Wrapper for positioning adjustment */}
            <div className="relative mb-12 sm:mb-14">
                {/* Overlapping Profile Section */}
                <div className="relative -mt-24 sm:-mt-28 flex flex-col items-center z-10 px-4">
                    <div className="relative group">
                        <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-full border-[6px] border-white dark:border-gray-900 shadow-xl bg-gradient-to-br from-indigo-500 to-blue-700 flex items-center justify-center overflow-hidden transition-all duration-500">
                            {user.avatar ? (
                                <img loading="lazy" decoding="async" src={user.avatar} alt={user.name} className="w-full h-full object-cover rounded-full" />
                            ) : (
                                <span className="text-5xl sm:text-7xl font-bold text-white uppercase drop-shadow-lg">
                                    {user.name ? user.name.charAt(0) : 'S'}
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="mt-4 text-center">
                        <h1 className="text-xs sm:text-xs tracking-[0.4em] uppercase text-indigo-600 dark:text-indigo-400 font-bold mb-1 opacity-70">
                            {t('billing.staffDashboardTitle')}
                        </h1>
                        <h2 className="text-xl sm:text-2xl font-bold text-gray-800 dark:text-white tracking-tight">
                            {t('dashboard.welcome') || 'Selamat Datang'},{' '}
                            <span className="text-indigo-600 dark:text-indigo-400 capitalize">
                                {user.name}
                            </span>
                            !
                        </h2>
                        <div className="mt-2 flex items-center justify-center gap-2">
                           <span className="px-3 py-0.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 rounded-full text-xs font-bold uppercase tracking-widest border border-indigo-100 dark:border-indigo-800">
                              {({ technician: 'Teknisi', staff: 'Teknisi', agent: 'Teknisi', editor: 'Editor' })[user.role] || user.role}
                           </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Download Aplikasi Buroq Manager (Android) */}
            <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-blue-600 via-indigo-600 to-indigo-800 p-6 sm:p-7 text-white shadow-xl shadow-indigo-500/20"
            >
                <div className="absolute -right-8 -bottom-8 opacity-10 pointer-events-none">
                    <Smartphone size={200} />
                </div>
                <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
                    <div className="flex items-center gap-4">
                        <div className="p-3.5 bg-white/10 backdrop-blur-md rounded-2xl border border-white/20 text-white shrink-0">
                            <Smartphone size={30} />
                        </div>
                        <div>
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-xs font-bold tracking-wider uppercase mb-1">
                                {t('apk.badge') || 'Aplikasi Android'}
                            </div>
                            <h3 className="text-lg sm:text-xl font-bold tracking-tight">Aplikasi Android Buroq</h3>
                            <p className="text-sm text-indigo-100 max-w-xl mt-0.5">
                                Unduh aplikasi resmi untuk staf/teknisi (Buroq Manager) atau bagikan aplikasi pelanggan (Buroq Portal).
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto shrink-0">
                        <a
                            href="/billing-app.apk"
                            download="billing-app.apk"
                            className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-white text-indigo-700 hover:bg-indigo-50 font-bold rounded-2xl shadow-lg shadow-black/10 transition-all hover:scale-[1.02] active:scale-[0.98] text-sm w-full sm:w-auto"
                        >
                            <Download size={18} className="text-indigo-600" />
                            <span>App Staf / Teknisi</span>
                        </a>
                        <a
                            href="/portal-app.apk"
                            download="portal-app.apk"
                            className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-white/15 hover:bg-white/25 text-white border border-white/30 font-bold rounded-2xl shadow-lg shadow-black/10 transition-all hover:scale-[1.02] active:scale-[0.98] text-sm w-full sm:w-auto"
                        >
                            <Download size={18} />
                            <span>App Pelanggan</span>
                        </a>
                    </div>
                </div>
            </motion.div>

            {stats && (
                <motion.div
                    variants={containerVariants}
                    initial="hidden"
                    animate="visible"
                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6"
                >
                    {/* Total Generated (Revenue) */}
                    <motion.div
                        variants={itemVariants}
                        className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 p-6 text-white shadow-lg hover:shadow-xl transition-shadow"
                    >
                        <div className="absolute right-0 top-0 -mt-4 -mr-4 h-32 w-32 rounded-full bg-white/10 blur-2xl"></div>
                        <div className="absolute bottom-0 left-0 -mb-4 -ml-4 h-24 w-24 rounded-full bg-black/10 blur-xl"></div>

                        <div className="relative z-10">
                            <div className="flex items-center justify-between mb-6">
                                <div className="p-3 bg-white/20 rounded-xl backdrop-blur-sm">
                                    <TrendingUp size={24} className="text-white" />
                                </div>
                                <span className="text-xs font-bold uppercase tracking-wider text-blue-100 bg-blue-800/30 px-2 py-1 rounded-lg">{t('common.revenue')}</span>
                            </div>
                            <div className="space-y-1">
                                <p className="text-blue-100 text-sm font-medium">{t('billing.totalGross')}</p>
                                <h3 className="text-3xl font-bold tracking-tight">{formatCurrency(stats.totalRevenue)}</h3>
                            </div>
                        </div>
                    </motion.div>

                    {/* Partner Commission */}
                    <motion.div
                        variants={itemVariants}
                        className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 p-6 text-white shadow-lg hover:shadow-xl transition-shadow"
                    >
                        <div className="absolute right-0 top-0 -mt-4 -mr-4 h-32 w-32 rounded-full bg-white/10 blur-2xl"></div>
                        <div className="relative z-10">
                            <div className="flex items-center justify-between mb-6">
                                <div className="p-3 bg-white/20 rounded-xl backdrop-blur-sm">
                                    <Wallet size={24} className="text-white" />
                                </div>
                                <span className="text-xs font-bold uppercase tracking-wider text-emerald-100 bg-emerald-800/30 px-2 py-1 rounded-lg">{t('billing.earnings')}</span>
                            </div>
                            <div className="space-y-1">
                                <p className="text-emerald-100 text-sm font-medium">{t('billing.partnerCommission')}</p>
                                <h3 className="text-3xl font-bold tracking-tight">{formatCurrency(stats.commission)}</h3>
                            </div>
                        </div>
                    </motion.div>

                    {/* Paid Customers */}
                    <motion.div
                        variants={itemVariants}
                        className="relative overflow-hidden rounded-2xl bg-white dark:bg-gray-800 p-6 shadow-md border border-gray-100 dark:border-gray-700 group hover:border-violet-200 dark:hover:border-violet-800 transition-colors"
                    >
                        <div className="flex items-center justify-between mb-6">
                            <div className="p-3 bg-violet-50 dark:bg-violet-900/30 text-violet-600 dark:text-violet-400 rounded-xl group-hover:bg-violet-100 transition-colors">
                                <UserCheck size={24} />
                            </div>
                            <span className="text-xs font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">{t('billing.paid')}</span>
                        </div>
                        <div className="space-y-1">
                            <p className="text-gray-500 dark:text-gray-400 text-sm font-medium">{t('billing.paid')} {t('billing.customer')}</p>
                            <h3 className="text-3xl font-bold text-gray-900 dark:text-white">{stats.paidCount}</h3>
                        </div>
                        <div className="absolute bottom-0 right-0 h-1 w-full bg-gradient-to-r from-violet-500 to-purple-500 transform scale-x-0 group-hover:scale-x-100 transition-transform origin-left"></div>
                    </motion.div>

                    {/* Unpaid Customers */}
                    <motion.div
                        variants={itemVariants}
                        className="relative overflow-hidden rounded-2xl bg-white dark:bg-gray-800 p-6 shadow-md border border-gray-100 dark:border-gray-700 group hover:border-rose-200 dark:hover:border-rose-800 transition-colors"
                    >
                        <div className="flex items-center justify-between mb-6">
                            <div className="p-3 bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 rounded-xl group-hover:bg-rose-100 transition-colors">
                                <UserX size={24} />
                            </div>
                            <span className="text-xs font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">{t('billing.unpaid')}</span>
                        </div>
                        <div className="space-y-1">
                            <p className="text-gray-500 dark:text-gray-400 text-sm font-medium">{t('billing.unpaid')}</p>
                            <h3 className="text-3xl font-bold text-gray-900 dark:text-white">{stats.unpaidCount}</h3>
                        </div>
                        <div className="absolute bottom-0 right-0 h-1 w-full bg-gradient-to-r from-rose-500 to-red-500 transform scale-x-0 group-hover:scale-x-100 transition-transform origin-left"></div>
                    </motion.div>
                </motion.div>
            )}

            {/* Performance Graph Section */}
            <motion.div
                variants={itemVariants}
                initial="hidden"
                animate="visible"
                className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-700"
            >
                <div className="flex items-center justify-between mb-6">
                    <div>
                        <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                            <BarChart2 size={20} className="text-blue-600" />
                            {t('billing.performance')} {selectedYear}
                        </h2>
                        <p className="text-sm text-gray-500 dark:text-gray-400">{t('billing.performanceSub')}</p>
                    </div>
                </div>

                <div className="h-80 w-full">
                    <StaffPerformanceChart
                        data={yearlyStats}
                        formatCurrency={formatCurrency}
                        labels={{ revenue: t('common.revenue'), commission: t('billing.commission') }}
                    />
                </div>
            </motion.div>

            {/* Invoices Table Section */}
            <motion.div
                variants={itemVariants}
                initial="hidden"
                animate="visible"
                className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-700"
            >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                    <div>
                        <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                            <FileText size={20} className="text-blue-600" />
                            {t('billing.invoiceList')}
                        </h2>
                        <p className="text-sm text-gray-500 dark:text-gray-400">{t('billing.invoiceListSub')}</p>
                    </div>
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
                        <input
                            type="text"
                            placeholder={t('billing.searchPlaceholder')}
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="pl-10 pr-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 w-full md:w-64"
                        />
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-gray-100 dark:border-gray-700">
                                <th className="p-4 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{t('billing.invoice')}</th>
                                <th className="p-4 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{t('billing.customer')}</th>
                                <th className="p-4 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{t('common.date')}</th>
                                <th className="p-4 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{t('common.status')}</th>
                                <th className="p-4 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider text-right">{t('common.amount')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
                            {filteredPayments.length > 0 ? (
                                filteredPayments.map((payment) => (
                                    <tr key={payment.id} className="hover:bg-gray-50/50 dark:hover:bg-gray-800/30 transition-colors">
                                        <td className="p-4">
                                            <span className="font-mono text-sm text-gray-600 dark:text-gray-400">{payment.invoiceNumber}</span>
                                        </td>
                                        <td className="p-4">
                                            <div className="font-medium text-gray-900 dark:text-white">{payment.username}</div>
                                        </td>
                                        <td className="p-4 text-sm text-gray-500 dark:text-gray-400">
                                            {new Date(payment.date).toLocaleDateString(resolvedLanguage === 'id' ? 'id-ID' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                                        </td>
                                        <td className="p-4">
                                            <span className={`px-2 py-1 text-xs font-semibold rounded-full ${payment.status === 'completed'
                                                ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                                                : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'
                                                }`}>
                                                {payment.status === 'completed' ? t('billing.paid') : t('billing.unpaid')}
                                            </span>
                                        </td>
                                        <td className="p-4 text-right font-medium text-gray-900 dark:text-white">
                                            {formatCurrency(payment.amount)}
                                        </td>
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan="5" className="p-8 text-center text-gray-500 dark:text-gray-400">
                                        {t('billing.noCommissions')}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </motion.div>

            {/* Additional Info / Instructions */}
            <motion.div
                variants={itemVariants}
                initial="hidden"
                animate="visible"
                className="bg-indigo-900 rounded-2xl p-6 md:p-8 text-white shadow-xl relative overflow-hidden"
            >
                <div className="absolute top-0 right-0 p-12 opacity-10 transform rotate-12">
                    <ShieldCheck size={120} />
                </div>
                <div className="relative z-10 max-w-2xl">
                    <h3 className="text-xl font-bold mb-2">{t('billing.infoPartner')}</h3>
                    <p className="text-indigo-200 mb-6">
                        {t('billing.infoPartnerDesc')}
                    </p>
                    <div className="flex gap-4">
                        <div className="px-4 py-2 bg-white/10 rounded-lg backdrop-blur-sm border border-white/10">
                            <span className="block text-xs text-indigo-300 uppercase tracking-widest">{t('billing.agentRate')}</span>
                            <span className="text-lg font-bold">Variable</span>
                        </div>
                        <div className="px-4 py-2 bg-white/10 rounded-lg backdrop-blur-sm border border-white/10">
                            <span className="block text-xs text-indigo-300 uppercase tracking-widest">{t('common.status')}</span>
                            <span className="text-lg font-bold text-green-400 flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse"></span>
                                {t('billing.active')}
                            </span>
                        </div>
                    </div>
                </div>
            </motion.div>

        </div>
    );
}
