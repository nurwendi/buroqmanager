'use client';

import { cachedFetch } from '@/lib/cached-fetch';
import { notify } from '@/lib/notify';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Receipt, Search, Clock, PauseCircle, CheckCircle2, AlertTriangle } from 'lucide-react';
import HeaderBanner from '@/components/HeaderBanner';

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const rupiah = (n) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n) || 0);

const STATUS_INFO = {
    postponed: { label: 'Ditunda', cls: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300' },
    pending: { label: 'Belum Bayar', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' },
    unpaid: { label: 'Belum Bayar', cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' },
    failed: { label: 'Belum Bayar', cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' },
    challenge: { label: 'Diproses', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' },
};

function StatCard({ icon: Icon, color, label, count, amount }) {
    return (
        <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-600 dark:text-gray-300">
                <Icon size={18} className={color} /> {label}
            </div>
            <div className="mt-2 text-2xl font-black text-gray-900 dark:text-white">{count}</div>
            <div className="text-sm text-gray-500 dark:text-gray-400">{rupiah(amount)}</div>
        </div>
    );
}

function BillingSummaryContent() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const initialUsername = searchParams.get('username') || '';

    const [me, setMe] = useState(null);
    const [query, setQuery] = useState(initialUsername);
    const [summary, setSummary] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [payingId, setPayingId] = useState(null);

    const isCustomer = me?.role === 'customer';

    useEffect(() => {
        cachedFetch('/api/auth/me')
            .then(r => (r.ok ? r.json() : null))
            .then(d => setMe(d?.user || d || null))
            .catch(() => setMe(null));
    }, []);

    const load = useCallback(async (username) => {
        setLoading(true);
        setError('');
        try {
            const url = username ? `/api/billing/summary?username=${encodeURIComponent(username)}` : '/api/billing/summary';
            const res = await fetch(url);
            const data = await res.json();
            if (!res.ok) {
                setSummary(null);
                setError(data.error || 'Gagal memuat ringkasan tagihan.');
            } else {
                setSummary(data);
            }
        } catch (e) {
            setError('Gagal memuat ringkasan tagihan.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!me) return;
        if (me.role === 'customer') load('');
        else if (initialUsername) load(initialUsername);
    }, [me, initialUsername, load]);

    const onSearch = (e) => {
        e.preventDefault();
        const q = query.trim();
        if (!q) return;
        router.replace(`/billing/summary?username=${encodeURIComponent(q)}`);
        load(q);
    };

    const pay = async (inv) => {
        setPayingId(inv.id);
        try {
            const res = await fetch('/api/billing/pay', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ invoiceNumber: inv.invoiceNumber, amount: inv.amount }),
            });
            const data = await res.json();
            if (res.ok && data.redirect_url) {
                window.location.href = data.redirect_url;
            } else {
                notify(data.error || 'Pembayaran online belum tersedia. Silakan hubungi petugas.');
            }
        } catch (e) {
            notify('Gagal memulai pembayaran.');
        } finally {
            setPayingId(null);
        }
    };

    return (
        <div className="space-y-6">
            <HeaderBanner
                title="Ringkasan Tagihan"
                description={summary?.customer ? `${summary.customer.name || summary.customer.username} · ID ${summary.customer.customerId}` : 'Semua tagihan pelanggan per periode'}
                icon={Receipt}
            />

            {!isCustomer && (
                <form onSubmit={onSearch} className="flex gap-2">
                    <div className="relative flex-1">
                        <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Username PPPoE atau ID Pelanggan"
                            className="w-full pl-10 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                        />
                    </div>
                    <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-semibold">Tampilkan</button>
                </form>
            )}

            {loading && <div className="text-center text-gray-500 py-10">Memuat...</div>}

            {error && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 text-sm">
                    <AlertTriangle size={18} /> {error}
                </div>
            )}

            {summary && !loading && (
                <>
                    <div className={`rounded-2xl p-6 text-white ${summary.totalOutstanding > 0 ? 'bg-slate-800' : 'bg-emerald-700'}`}>
                        <div className="text-sm text-white/70 font-semibold">Total Tagihan Belum Lunas</div>
                        <div className="text-3xl font-black mt-1">{rupiah(summary.totalOutstanding)}</div>
                        <div className="text-sm text-white/80 mt-2">
                            {summary.totalOutstanding === 0
                                ? 'Semua tagihan sudah lunas.'
                                : summary.isolationRisk
                                    ? 'Ada tagihan belum dibayar yang tidak ditunda (bisa terkena isolir).'
                                    : 'Semua tagihan terbuka sedang ditunda (tidak diisolir).'}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <StatCard icon={Clock} color="text-amber-500" label="Belum Bayar" count={summary.unpaidCount} amount={summary.unpaidAmount} />
                        <StatCard icon={PauseCircle} color="text-indigo-500" label="Ditunda" count={summary.postponedCount} amount={summary.postponedAmount} />
                        <StatCard icon={CheckCircle2} color="text-emerald-500" label="Lunas" count={summary.paidCount} amount={summary.paidAmount} />
                    </div>

                    <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden">
                        <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-700 font-bold text-gray-900 dark:text-white">
                            Tagihan per Periode (paling lama di atas)
                        </div>
                        {summary.outstandingInvoices.length === 0 ? (
                            <div className="p-8 text-center text-gray-500 dark:text-gray-400">Tidak ada tagihan terbuka.</div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead className="bg-gray-50 dark:bg-gray-900/40 text-gray-600 dark:text-gray-300">
                                        <tr>
                                            <th className="text-left px-4 py-2">Periode</th>
                                            <th className="text-left px-4 py-2">No. Invoice</th>
                                            <th className="text-left px-4 py-2">Status</th>
                                            <th className="text-right px-4 py-2">Nominal</th>
                                            {isCustomer && <th className="px-4 py-2"></th>}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {summary.outstandingInvoices.map((inv) => {
                                            const info = STATUS_INFO[inv.status] || { label: inv.status, cls: 'bg-gray-100 text-gray-700' };
                                            return (
                                                <tr key={inv.id} className="border-t border-gray-100 dark:border-gray-700">
                                                    <td className="px-4 py-3 font-semibold text-gray-900 dark:text-white">{MONTHS[inv.month] || inv.period} {inv.year}</td>
                                                    <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{inv.invoiceNumber}</td>
                                                    <td className="px-4 py-3"><span className={`px-2 py-1 rounded-full text-xs font-bold ${info.cls}`}>{info.label}</span></td>
                                                    <td className="px-4 py-3 text-right font-bold text-gray-900 dark:text-white">{rupiah(inv.amount)}</td>
                                                    {isCustomer && (
                                                        <td className="px-4 py-3 text-right">
                                                            <button
                                                                onClick={() => pay(inv)}
                                                                disabled={payingId !== null}
                                                                className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700 disabled:opacity-50"
                                                            >
                                                                {payingId === inv.id ? '...' : 'Bayar'}
                                                            </button>
                                                        </td>
                                                    )}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                    <tfoot>
                                        <tr className="border-t-2 border-gray-200 dark:border-gray-600">
                                            <td colSpan={3} className="px-4 py-3 font-bold text-gray-900 dark:text-white">Total</td>
                                            <td className="px-4 py-3 text-right font-black text-gray-900 dark:text-white">{rupiah(summary.totalOutstanding)}</td>
                                            {isCustomer && <td></td>}
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}

export default function BillingSummaryPage() {
    return (
        <Suspense fallback={<div className="p-6 text-gray-500">Memuat...</div>}>
            <BillingSummaryContent />
        </Suspense>
    );
}
