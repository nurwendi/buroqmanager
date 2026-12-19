'use client';

import { cachedFetch } from '@/lib/cached-fetch';
import { useState, useEffect } from 'react';
import { DollarSign, Users, ArrowLeft, Printer, Download, Calendar, TrendingUp, AlertCircle, FileText } from 'lucide-react';
import { motion } from '@/lib/motion';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';

import HeaderBanner from '@/components/HeaderBanner';
import Select from '@/components/ui/form-select';

export default function FinancialReportPage() {
    const { t, resolvedLanguage } = useLanguage();
    const [loading, setLoading] = useState(true);
    const [data, setData] = useState(null);
    const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
    const [appSettings, setAppSettings] = useState({ appName: 'Buroq Manager', logoUrl: '' });

    const months = resolvedLanguage === 'id' ?
        ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'] :
        ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

    useEffect(() => {
        fetchReport();
        fetchAppSettings();
    }, [selectedMonth, selectedYear]);

    const fetchAppSettings = async () => {
        try {
            const res = await cachedFetch('/api/app-settings');
            if (res.ok) {
                setAppSettings(await res.json());
            }
        } catch (error) {
            console.error('Failed to fetch app settings');
        }
    };

    const fetchReport = async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/reports/financial?month=${selectedMonth}&year=${selectedYear}`);
            if (res.ok) {
                setData(await res.json());
            }
        } catch (error) {
            console.error('Failed to fetch report:', error);
        } finally {
            setLoading(false);
        }
    };

    const formatCurrency = (amount) => {
        return new Intl.NumberFormat(resolvedLanguage === 'id' ? 'id-ID' : 'en-US', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0
        }).format(amount || 0).replace('IDR', 'Rp').replace('Rp ', 'Rp');
    };

    const formatDate = (dateString) => {
        return new Date(dateString).toLocaleDateString(resolvedLanguage === 'id' ? 'id-ID' : 'en-GB', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    };

    const handlePrint = () => {
        const yy = selectedYear.toString().slice(-2);
        const mm = (selectedMonth + 1).toString().padStart(2, '0');
        const monthName = months[selectedMonth];
        const ownerName = data?.ownerName || 'Owner';

        const originalTitle = document.title;
        document.title = `${yy}${mm} ${monthName} ${ownerName} Buroq Sarana Informatika`;
        window.print();
        document.title = originalTitle;
    };

    return (
        <div className="space-y-6 pb-20 print:p-0 print:m-0 print:space-y-0 w-full">
            {/* Global Header Banner */}
            <HeaderBanner
                title={t('billing.reports.title')}
                description={data?.isAgentView 
                    ? `${resolvedLanguage === 'id' ? 'Laporan Teknisi:' : 'Technician Report:'} ${data.ownerName}` 
                    : 'Pantau analisis arus kas, pendapatan penagihan, insentif teknisi, dan laba bersih.'
                }
                icon={() => (
                    <Link href="/billing" className="text-white hover:opacity-80 transition-opacity">
                        <ArrowLeft size={24} />
                    </Link>
                )}
            >
                <Select
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(parseInt(e.target.value))}
                    className="px-3 py-1.5 border border-white/30 rounded-lg bg-black/40 backdrop-blur-md text-white font-semibold focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm outline-none cursor-pointer"
                >
                    {months.map((m, i) => (
                        <option key={i} value={i} className="text-gray-900 bg-white">{m}</option>
                    ))}
                </Select>
                <Select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(parseInt(e.target.value))}
                    className="px-3 py-1.5 border border-white/30 rounded-lg bg-black/40 backdrop-blur-md text-white font-semibold focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm outline-none cursor-pointer"
                >
                    {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map(y => (
                        <option key={y} value={y} className="text-gray-900 bg-white">{y}</option>
                    ))}
                </Select>
                <button
                    onClick={handlePrint}
                    className="bg-primary/80 backdrop-blur-sm text-white px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 hover:opacity-90 transition-all shadow-md text-xs sm:text-sm font-semibold border border-accent-500/30"
                >
                    <Printer size={16} />
                    <span>{t('billing.reports.printReport')}</span>
                </button>
            </HeaderBanner>

            {/* Mobile Controls Section (Visible only on mobile) */}
            <div className="flex flex-wrap items-center gap-2 p-4 bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-xl border border-white/20 dark:border-white/5 md:hidden mb-6 print:hidden">
                <div className="w-full text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-0.5">
                    {t('common.actions') || 'Aksi Cepat'}
                </div>
                <div className="grid grid-cols-2 gap-2 w-full mb-2">
                    <Select
                        value={selectedMonth}
                        onChange={(e) => setSelectedMonth(parseInt(e.target.value))}
                        className="w-full px-3 py-2 border border-gray-300 dark:border-slate-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-xs font-semibold outline-none cursor-pointer"
                    >
                        {months.map((m, i) => (
                            <option key={i} value={i} className="text-gray-900 bg-white">{m}</option>
                        ))}
                    </Select>
                    <Select
                        value={selectedYear}
                        onChange={(e) => setSelectedYear(parseInt(e.target.value))}
                        className="w-full px-3 py-2 border border-gray-300 dark:border-slate-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-xs font-semibold outline-none cursor-pointer"
                    >
                        {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map(y => (
                            <option key={y} value={y} className="text-gray-900 bg-white">{y}</option>
                        ))}
                    </Select>
                </div>
                <button
                    onClick={handlePrint}
                    className="w-full bg-accent text-white px-3 py-2.5 rounded-lg flex items-center justify-center gap-1.5 hover:opacity-90 transition-all shadow-md text-xs font-semibold"
                >
                    <Printer size={16} />
                    <span>{t('billing.reports.printReport') || 'Cetak Laporan'}</span>
                </button>
            </div>

            {/* Print Header (Only visible on print) */}
            <div className="hidden print:block mb-8">
                <div className="flex justify-between items-start border-b-2 border-black pb-4">
                    <div className="flex items-center gap-6">
                        {appSettings.logoUrl && (
                            <img loading="lazy" decoding="async" 
                                src={appSettings.logoUrl} 
                                alt="Logo" 
                                className="h-20 w-auto object-contain print:!grayscale-0" 
                            />
                        )}
                        <div className="space-y-1">
                            <h1 className="text-2xl font-serif font-bold uppercase tracking-tight leading-none text-black">
                                {appSettings.appName}
                            </h1>
                            <p className="text-xs font-serif uppercase tracking-[0.2em] text-gray-700">
                                {t('billing.reports.title')}
                            </p>
                        </div>
                    </div>
                    <div className="text-right font-serif">
                        <div className="text-sm font-bold uppercase">{months[selectedMonth]} {selectedYear}</div>
                        <div className="text-xs text-gray-600 space-y-0.5 mt-1 text-black">
                            <p>{data?.isAgentView ? (resolvedLanguage === 'id' ? 'STATUS: DRAFT' : 'STATUS: DRAFT') : t('billing.reports.statusFinal')}</p>
                            <p>{t('common.date')}: {new Date().toLocaleDateString(resolvedLanguage === 'id' ? 'id-ID' : 'en-GB')}</p>
                            {data?.isAgentView && <p>{resolvedLanguage === 'id' ? 'TEKNISI' : 'TECHNICIAN'}: {data.ownerName}</p>}
                        </div>
                    </div>
                </div>
            </div>

            {loading ? (
                <div className="flex justify-center py-20">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent"></div>
                </div>
            ) : data ? (
                <div className="space-y-6 print:space-y-4">
                    {/* Summary Row */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 print:grid-cols-4 print:gap-0 print:border-t print:border-l print:border-black">
                        <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl p-3 rounded-lg shadow border border-white/20 dark:border-white/5 print:shadow-none print:bg-white print:border-b print:border-r print:border-black print:rounded-none">
                            <p className="text-xs font-medium text-gray-500 uppercase print:text-black print:font-bold">
                                {data.isAgentView ? (resolvedLanguage === 'id' ? 'TOTAL PENAGIHAN' : 'TOTAL BILLING') : t('billing.reports.revenue')}
                            </p>
                            <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100 print:text-black">{formatCurrency(data.summary.totalRevenue)}</h3>
                        </div>
                        <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl p-3 rounded-lg shadow border border-white/20 dark:border-white/5 print:shadow-none print:bg-white print:border-b print:border-r print:border-black print:rounded-none">
                            <p className="text-xs font-medium text-gray-500 uppercase print:text-black print:font-bold">{t('billing.reports.unpaid')}</p>
                            <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100 print:text-black">{formatCurrency(data.summary.totalUnpaid)}</h3>
                        </div>
                        <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl p-3 rounded-lg shadow border border-white/20 dark:border-white/5 print:shadow-none print:bg-white print:border-b print:border-r print:border-black print:rounded-none">
                            <p className="text-xs font-medium text-gray-500 uppercase print:text-black print:font-bold">
                                {data.isAgentView ? (resolvedLanguage === 'id' ? 'STATUS LAPORAN' : 'REPORT STATUS') : t('billing.reports.expenses')}
                            </p>
                            <h3 className="text-lg font-bold text-gray-800 dark:text-gray-200 print:text-black">
                                {data.isAgentView ? (resolvedLanguage === 'id' ? 'DRAFT' : 'DRAFT') : formatCurrency(data.summary.totalCommissions)}
                            </h3>
                        </div>
                        <div className="bg-primary/10 dark:bg-primary/20 backdrop-blur-xl p-3 rounded-lg shadow border border-primary/20 dark:border-primary/10 print:shadow-none print:bg-white print:border-b print:border-r print:border-black print:rounded-none">
                            <p className="text-xs font-medium text-gray-700 dark:text-gray-300 uppercase print:text-black print:font-bold">
                                {data.isAgentView ? (resolvedLanguage === 'id' ? 'PENDAPATAN SAYA' : 'MY EARNINGS') : t('billing.reports.netIncome')}
                            </p>
                            <h3 className="text-lg text-gray-900 dark:text-white print:text-black" style={{ fontWeight: '700' }}>{formatCurrency(data.summary.netIncome)}</h3>
                        </div>
                    </div>

                    {/* Staff Performance Table (Compact) - Hide for Agents */}
                    {!data.isAgentView && data.staffBreakdown && data.staffBreakdown.length > 0 && (
                        <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow border border-white/20 dark:border-white/5 overflow-hidden print:shadow-none print:border-black print:rounded-none print:overflow-visible">
                            <div className="bg-black/5 dark:bg-white/5 px-4 py-2 border-b border-white/20 dark:border-white/5">
                                <h3 className="text-xs font-bold uppercase tracking-wider">{t('billing.reports.staffPerformance')}</h3>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="min-w-full text-xs">
                                    <thead className="bg-black/5 dark:bg-white/5">
                                        <tr>
                                            <th className="px-4 py-2 text-left text-gray-500">{t('billing.reports.staff')}</th>
                                            <th className="px-4 py-2 text-center text-gray-500">{t('billing.reports.transactionsCount')}</th>
                                            <th className="px-4 py-2 text-right text-gray-500">{t('billing.reports.gross')}</th>
                                            <th className="px-4 py-2 text-right text-gray-500">{t('billing.reports.commission')}</th>
                                            <th className="px-4 py-2 text-right text-gray-500">{t('billing.reports.netProfit')}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-200/50 dark:divide-white/10">
                                        {data.staffBreakdown.map((s, i) => (
                                            <tr key={i}>
                                                <td className="px-4 py-1.5 font-medium">{s.name}</td>
                                                <td className="px-4 py-1.5 text-center">{s.count}</td>
                                                <td className="px-4 py-1.5 text-right">{formatCurrency(s.revenue)}</td>
                                                <td className="px-4 py-1.5 text-right text-gray-600 dark:text-gray-400">-{formatCurrency(s.commission)}</td>
                                                <td className="px-4 py-1.5 text-right font-bold text-gray-800 dark:text-white print:text-black">{formatCurrency(s.revenue - s.commission)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* All Payments Table (Detail) */}
                    <div className="space-y-6 print:space-y-4">
                        {/* Paid Payments */}
                        <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow border border-white/20 dark:border-white/5 overflow-hidden print:shadow-none print:border-black print:rounded-none print:overflow-visible">
                            <div className="bg-green-500/10 dark:bg-green-500/20 px-4 py-2 border-b border-green-500/20 dark:border-green-500/10 flex justify-between items-center">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-green-700 dark:text-green-400">
                                    {resolvedLanguage === 'id' ? 'PENDAPATAN (LUNAS)' : 'REVENUE (PAID)'}
                                </h3>
                                <span className="text-xs font-bold text-green-700 dark:text-green-400">
                                    {formatCurrency(data.summary.totalRevenue)}
                                </span>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="min-w-full text-xs print:text-xs">
                                    <thead className="bg-black/5 dark:bg-white/5">
                                        <tr>
                                            <th className="px-3 py-2 text-left text-gray-500">{t('billing.reports.no')}</th>
                                            <th className="px-3 py-2 text-left text-gray-500">{t('billing.reports.customerId')}</th>
                                            <th className="px-3 py-2 text-left text-gray-500">{t('billing.reports.customerName')}</th>
                                            <th className="px-3 py-2 text-left text-gray-500 font-bold">{t('billing.reports.agent')}</th>
                                            <th className="px-3 py-2 text-left text-gray-500">{t('billing.reports.paymentDate')}</th>
                                            <th className="px-3 py-2 text-right text-gray-500">{t('billing.reports.amount')}</th>
                                            <th className="px-3 py-2 text-left text-gray-500">{t('billing.reports.description')}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-200/50 dark:divide-white/10">
                                        {data.allPayments.filter(p => p.status === 'completed').map((p, i) => (
                                            <tr key={i}>
                                                <td className="px-3 py-1 font-mono text-gray-400 print:text-black">{i + 1}</td>
                                                <td className="px-3 py-1 text-accent print:text-black" style={{ fontWeight: '400' }}>{p.customerNumber}</td>
                                                <td className="px-3 py-1 font-medium">{p.customerName}</td>
                                                <td className="px-3 py-1 font-medium">{p.agentName}</td>
                                                <td className="px-3 py-1">{formatDate(p.date)}</td>
                                                <td className="px-3 py-1 text-right font-bold">{formatCurrency(p.amount)}</td>
                                                <td className="px-3 py-1 truncate max-w-[150px]">{p.description || '-'}</td>
                                            </tr>
                                        ))}
                                        {data.allPayments.filter(p => p.status === 'completed').length === 0 && (
                                            <tr>
                                                <td colSpan="7" className="px-6 py-10 text-center text-gray-400 italic font-medium">{t('billing.reports.noData')}</td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {/* Unpaid / Pending Payments */}
                        <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow border border-white/20 dark:border-white/5 overflow-hidden print:shadow-none print:border-black print:rounded-none print:overflow-visible">
                            <div className="bg-red-500/10 dark:bg-red-500/20 px-4 py-2 border-b border-red-500/20 dark:border-red-500/10 flex justify-between items-center">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-red-700 dark:text-red-400">
                                    {resolvedLanguage === 'id' ? 'BELUM BAYAR' : 'UNPAID'}
                                </h3>
                                <span className="text-xs font-bold text-red-700 dark:text-red-400">
                                    {formatCurrency(data.summary.totalUnpaid)}
                                </span>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="min-w-full text-xs print:text-xs">
                                    <thead className="bg-black/5 dark:bg-white/5">
                                        <tr>
                                            <th className="px-3 py-2 text-left text-gray-500">{t('billing.reports.no')}</th>
                                            <th className="px-3 py-2 text-left text-gray-500">{t('billing.reports.customerId')}</th>
                                            <th className="px-3 py-2 text-left text-gray-500">{t('billing.reports.customerName')}</th>
                                            <th className="px-3 py-2 text-left text-gray-500 font-bold">{t('billing.reports.agent')}</th>
                                            <th className="px-3 py-2 text-left text-gray-500">{t('billing.reports.paymentDate')}</th>
                                            <th className="px-3 py-2 text-right text-gray-500">{t('billing.reports.amount')}</th>
                                            <th className="px-3 py-2 text-left text-gray-500">{t('billing.reports.description')}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-200/50 dark:divide-white/10">
                                        {data.allPayments.filter(p => p.status !== 'completed').map((p, i) => (
                                            <tr key={i} className="bg-gray-50/50 dark:bg-gray-800/50 italic">
                                                <td className="px-3 py-1 font-mono text-gray-400 print:text-black">{i + 1}</td>
                                                <td className="px-3 py-1 font-medium">{p.customerNumber}</td>
                                                <td className="px-3 py-1 font-medium">{p.customerName}</td>
                                                <td className="px-3 py-1 font-medium">{p.agentName}</td>
                                                <td className="px-3 py-1">{formatDate(p.date)}</td>
                                                <td className="px-3 py-1 text-right font-bold text-red-600 dark:text-red-400">{formatCurrency(p.amount)}</td>
                                                <td className="px-3 py-1 truncate max-w-[150px]">{p.description || '-'}</td>
                                            </tr>
                                        ))}
                                        {data.allPayments.filter(p => p.status !== 'completed').length === 0 && (
                                            <tr>
                                                <td colSpan="7" className="px-6 py-10 text-center text-gray-400 italic font-medium">{t('billing.reports.noData')}</td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            ) : (
                <div className="bg-red-50 dark:bg-red-900/20 p-6 rounded-xl border border-red-200 flex items-center gap-3 text-red-600">
                    <AlertCircle size={20} />
                    <span>{t('messages.failedToLoadReport')}</span>
                </div>
            )}

            <style jsx global>{`
                @media print {
                    @page {
                        margin: 1cm;
                        size: portrait;
                    }
                    body {
                        background: white !important;
                        color: black !important;
                        font-family: 'Times New Roman', Times, serif !important;
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }

                    /* Formal B&W Reset, but exclude Logo */
                    * {
                        color: black !important;
                        background-color: transparent !important;
                        background-image: none !important;
                        text-shadow: none !important;
                        box-shadow: none !important;
                        backdrop-filter: none !important;
                        -webkit-backdrop-filter: none !important;
                        image-rendering: auto !important;
                    }

                    /* Allow color only for items marked with grayscale-0 */
                    img.print\\:!grayscale-0 {
                        filter: none !important;
                        -webkit-filter: none !important;
                    }

                    /* Border enforcement */
                    .border, .border-b, .border-t, .border-l, .border-r, .divide-y > * {
                        border-color: black !important;
                        border-width: 1px !important;
                    }
                    .border-b-2 { border-bottom-width: 2px !important; }
                    .border-b-[3px] { border-bottom-width: 3px !important; }

                    /* Table and formatting */
                    table {
                        width: 100% !important;
                        border-collapse: collapse !important;
                        border: 2px solid black !important;
                        table-layout: auto !important;
                        page-break-inside: auto !important;
                    }
                    tr {
                        page-break-inside: avoid !important;
                        page-break-after: auto !important;
                    }
                    th, td {
                        border: 1px solid black !important;
                        padding: 6px 10px !important;
                        color: black !important;
                        word-break: break-word !important;
                    }
                    th {
                        background-color: #eee !important;
                        font-weight: bold !important;
                        text-transform: uppercase !important;
                        letter-spacing: 0.05em !important;
                    }
                    
                    /* Summary Row Boxes */
                    .print\\:grid-cols-4 > div {
                        padding: 10px !important;
                        min-height: 60px !important;
                    }

                    .print\\:rounded-none { border-radius: 0 !important; }
                    .print\\:bg-gray-100 { background-color: #f9f9f9 !important; }
                    
                    /* Hide non-printable elements */
                    nav, footer, .fixed, .print\\:hidden, button, select, [role="status"], [class*="ArrowLeft"] {
                        display: none !important;
                    }

                    /* Ensure report starts on first page */
                    .w-full {
                        padding-top: 0 !important;
                        margin-top: 0 !important;
                    }
                }
            `}</style>
        </div>
    );
}
