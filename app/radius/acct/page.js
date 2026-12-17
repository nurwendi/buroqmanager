'use client';

import { useState, useEffect } from 'react';
import { Activity, RefreshCcw } from 'lucide-react';
import { formatBytes } from '@/lib/utils';
import HeaderBanner from '@/components/HeaderBanner';
import { useLanguage } from '@/contexts/LanguageContext';

export default function AccountingPage() {
    const { t } = useLanguage();
    const [sessions, setSessions] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchSessions();
    }, []);

    const fetchSessions = async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/radius/acct?type=online');
            if (res.ok) setSessions(await res.json());
        } catch (e) { console.error(e); }
        setLoading(false);
    };

    return (
        <div className="space-y-6">
            <HeaderBanner
                title={t('radius.acctTitle')}
                description={t('radius.acctDesc')}
                icon={Activity}
            >
                <button
                    onClick={fetchSessions}
                    className="bg-primary/80 backdrop-blur-sm text-white px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 hover:opacity-90 transition-all shadow-md text-xs sm:text-sm font-semibold border border-accent-500/30"
                    title={t('common.refresh')}
                >
                    <RefreshCcw size={16} className={loading ? 'animate-spin' : ''} />
                    <span>{t('common.refresh')}</span>
                </button>
            </HeaderBanner>

            {/* Mobile Controls Section */}
            <div className="flex flex-col gap-3 p-4 bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-xl border border-white/20 dark:border-white/5 md:hidden mb-6 print:hidden">
                <button
                    onClick={fetchSessions}
                    className="w-full bg-accent text-white px-3 py-2 rounded-lg flex items-center justify-center gap-1.5 hover:opacity-90 transition-all shadow-md text-xs font-semibold"
                >
                    <RefreshCcw size={14} className={loading ? 'animate-spin' : ''} />
                    <span>{t('common.refresh')}</span>
                </button>
            </div>

            <div className="card overflow-hidden">
                <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                    <thead className="bg-gray-50 dark:bg-gray-800/60 border-b border-border">
                        <tr>
                            <th className="p-3 font-semibold text-gray-700 dark:text-gray-200">{t('common.username')}</th>
                            <th className="p-3 font-semibold text-gray-700 dark:text-gray-200">{t('pppoe.ipAddress')}</th>
                            <th className="p-3 font-semibold text-gray-700 dark:text-gray-200">{t('radius.startTime')}</th>
                            <th className="p-3 font-semibold text-gray-700 dark:text-gray-200">{t('radius.nasIp')}</th>
                            <th className="p-3 font-semibold text-gray-700 dark:text-gray-200">{t('radius.usageUpDown')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr><td colSpan="5" className="p-4 text-center">{t('pppoe.loadingData')}</td></tr>
                        ) : sessions.length === 0 ? (
                            <tr><td colSpan="5" className="p-4 text-center text-gray-500 dark:text-gray-400">{t('radius.noOnlineUsers')}</td></tr>
                        ) : (
                            sessions.map((s) => (
                                <tr key={s.radacctid} className="border-b border-border hover:bg-gray-50 dark:hover:bg-white/5">
                                    <td className="p-3 font-semibold text-blue-600 dark:text-blue-400">{s.username}</td>
                                    <td className="p-3 font-mono text-gray-600 dark:text-gray-300">{s.framedipaddress}</td>
                                    <td className="p-3">{new Date(s.acctstarttime).toLocaleString()}</td>
                                    <td className="p-3 text-gray-500 dark:text-gray-400">{s.nasipaddress}</td>
                                    <td className="p-3">
                                        <span className="text-green-600 dark:text-green-400">↑ {formatBytes(s.acctinputoctets)}</span>
                                        <span className="mx-2 text-gray-300 dark:text-gray-600">|</span>
                                        <span className="text-blue-600 dark:text-blue-400">↓ {formatBytes(s.acctoutputoctets)}</span>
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
