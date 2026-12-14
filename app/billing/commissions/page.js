'use client';

import { useState, useEffect } from 'react';
import { DollarSign, Calendar, Users, ArrowLeft } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import Link from 'next/link';
import HeaderBanner from '@/components/HeaderBanner';
import Select from '@/components/ui/form-select';

export default function CommissionsPage() {
    const { t, resolvedLanguage } = useLanguage();
    const [payments, setPayments] = useState([]);
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [paymentsRes, usersRes] = await Promise.all([
                fetch('/api/billing/payments'),
                fetch('/api/admin/users')
            ]);

            if (paymentsRes.ok) setPayments(await paymentsRes.json());
            if (usersRes.ok) setUsers(await usersRes.json());
        } catch (error) {
            console.error('Failed to fetch data', error);
        } finally {
            setLoading(false);
        }
    };

    const getAvailableMonths = () => {
        const months = new Set();
        payments.forEach(p => {
            const date = new Date(p.date);
            months.add(`${date.getFullYear()}-${date.getMonth()}`);
        });
        // Ensure current month is always available
        const current = new Date();
        months.add(`${current.getFullYear()}-${current.getMonth()}`);

        return Array.from(months).sort().reverse().map(m => {
            const [year, month] = m.split('-');
            return { year: parseInt(year), month: parseInt(month) };
        });
    };

    const calculateCommissions = () => {
        const report = {};

        // Filter payments by month/year and status
        const filteredPayments = payments.filter(p => {
            const pDate = new Date(p.date);
            return pDate.getMonth() === selectedMonth &&
                pDate.getFullYear() === selectedYear &&
                p.status === 'completed';
        });

        filteredPayments.forEach(payment => {
            if (payment.commissions && Array.isArray(payment.commissions)) {
                payment.commissions.forEach(comm => {
                    if (!report[comm.userId]) {
                        report[comm.userId] = {
                            userId: comm.userId,
                            username: comm.username,
                            role: comm.role,
                            totalSales: 0,
                            totalCommission: 0,
                            transactionCount: 0
                        };
                    }
                    report[comm.userId].totalSales += parseFloat(payment.amount);
                    report[comm.userId].totalCommission += parseFloat(comm.amount);
                    report[comm.userId].transactionCount += 1;
                });
            }
        });

        return Object.values(report);
    };

    const formatCurrency = (amount) => {
        return new Intl.NumberFormat(resolvedLanguage === 'id' ? 'id-ID' : 'en-US', { style: 'currency', currency: 'IDR' }).format(amount);
    };

    const commissionData = calculateCommissions();
    const totalCommissionPayout = commissionData.reduce((sum, item) => sum + item.totalCommission, 0);

    return (
        <div className="space-y-6">
            <HeaderBanner
                title={t('billing.commissionReports')}
                description="View and analyze commission details for agents and technicians based on successful collections."
                icon={DollarSign}
            />

            <div className="flex items-center justify-between">
                <Link href="/billing" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors">
                    <ArrowLeft size={16} /> Back to Billing
                </Link>
            </div>

            <div className="flex justify-between items-center bg-white dark:bg-gray-900/30 backdrop-blur-xl p-4 rounded-lg shadow-sm border border-transparent dark:border-white/5">
                <div className="flex items-center gap-2">
                    <Calendar className="text-gray-500" />
                    <Select
                        value={`${selectedYear}-${selectedMonth}`}
                        onChange={(e) => {
                            const [year, month] = e.target.value.split('-');
                            setSelectedYear(parseInt(year));
                            setSelectedMonth(parseInt(month));
                        }}
                        className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                    >
                        {getAvailableMonths().map(({ year, month }) => (
                            <option key={`${year}-${month}`} value={`${year}-${month}`}>
                                {new Date(year, month, 1).toLocaleDateString(resolvedLanguage === 'id' ? 'id-ID' : 'en-US', { month: 'long', year: 'numeric' })}
                            </option>
                        ))}
                    </Select>
                </div>
                <div className="text-right">
                    <p className="text-sm text-gray-500">{t('billing.totalPayout')}</p>
                    <p className="text-2xl font-bold text-green-600">{formatCurrency(totalCommissionPayout)}</p>
                </div>
            </div>

            <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-md overflow-hidden border border-white/20 dark:border-white/5">
                <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                    <thead className="bg-gray-50/50 dark:bg-black/20">
                        <tr>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('billing.agentTechnician')}</th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('common.role')}</th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('billing.transactions')}</th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('billing.totalSales')}</th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('billing.commission')}</th>
                        </tr>
                    </thead>
                    <tbody className="bg-transparent divide-y divide-gray-200/50 dark:divide-white/10">
                        {loading ? (
                            <tr><td colSpan="5" className="px-6 py-4 text-center text-gray-500 dark:text-gray-400">{t('common.loading')}</td></tr>
                        ) : commissionData.length === 0 ? (
                            <tr><td colSpan="5" className="px-6 py-4 text-center text-gray-500 dark:text-gray-400">{t('billing.noCommissions')}</td></tr>
                        ) : (
                            commissionData.map((item) => (
                                <tr key={item.userId} className="hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                                    <td className="px-6 py-4 whitespace-nowrap">
                                        <div className="flex items-center gap-3">
                                            <div className="bg-gray-100 dark:bg-gray-800 p-2 rounded-full">
                                                <Users size={20} className="text-gray-600 dark:text-gray-300" />
                                            </div>
                                            <span className="font-medium text-gray-900 dark:text-white">{item.username}</span>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap">
                                        <span className={`px-2 py-1 text-xs font-semibold rounded-full ${item.role === 'agent' ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300' : 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300'
                                            }`}>
                                            {item.role}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                                        {item.transactionCount}
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                                        {formatCurrency(item.totalSales)}
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-green-600 dark:text-green-400">
                                        {formatCurrency(item.totalCommission)}
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
                </div>
            </div>
        </div>
    );
}
