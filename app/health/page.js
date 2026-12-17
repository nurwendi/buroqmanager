'use client';

import { useEffect, useState } from 'react';
import { Activity, Database, HardDrive, MessageCircle, Bell, Router, Server, RefreshCw, CheckCircle2, AlertTriangle, MinusCircle } from 'lucide-react';
import HeaderBanner from '@/components/HeaderBanner';

const fmtTime = (v) => (v ? new Date(v).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const fmtSize = (b) => (b ? `${(b / 1024 / 1024).toFixed(1)} MB` : '-');

function Status({ state }) {
    if (state === 'ok') return <span className="inline-flex items-center gap-1 text-sm font-medium text-green-700 dark:text-green-300"><CheckCircle2 size={16} /> Normal</span>;
    if (state === 'off') return <span className="inline-flex items-center gap-1 text-sm font-medium text-gray-500"><MinusCircle size={16} /> Belum diatur</span>;
    return <span className="inline-flex items-center gap-1 text-sm font-medium text-red-600 dark:text-red-400"><AlertTriangle size={16} /> Perlu dicek</span>;
}

function Card({ icon: Icon, title, state, children }) {
    return (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
            <div className="flex items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900 dark:text-white"><Icon size={18} /> {title}</h2>
                <Status state={state} />
            </div>
            <div className="mt-3 space-y-1 text-sm text-gray-600 dark:text-gray-300">{children}</div>
        </section>
    );
}

export default function HealthPage() {
    const [h, setH] = useState(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);

    const load = async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/system/health');
            const j = await res.json();
            if (!res.ok) throw new Error(j.error || 'Gagal memuat');
            setH(j);
            setError('');
        } catch (e) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
        const t = setInterval(() => { if (!document.hidden) load(); }, 30000);
        return () => clearInterval(t);
    }, []);

    const routerBad = h?.routers?.filter((r) => !r.ok).length || 0;
    const waState = !h ? 'ok' : !h.whatsapp.configured ? 'off' : (h.whatsapp.lastErrorAt || 0) > (h.whatsapp.lastOkAt || 0) ? 'bad' : 'ok';
    const pushState = !h ? 'ok' : !h.pushNotifications.configured ? 'off' : h.pushNotifications.lastErrorAt && Date.now() - h.pushNotifications.lastErrorAt < 86400000 ? 'bad' : 'ok';

    return (
        <div className="space-y-6">
            <HeaderBanner title="Kesehatan sistem" description="Ringkasan router, database, backup, dan layanan notifikasi. Diperbarui otomatis tiap 30 detik." icon={Activity} />

            <div className="flex items-center gap-3">
                <button type="button" onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60">
                    <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Periksa sekarang
                </button>
                {h && <span className="text-sm text-gray-500 dark:text-gray-400">Diperiksa {fmtTime(h.checkedAt)}</span>}
            </div>
            {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}

            {h && (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    <Card icon={Router} title={`Router (${h.routers.length})`} state={h.routers.length === 0 ? 'off' : routerBad ? 'bad' : 'ok'}>
                        {h.routers.length === 0 && <p>Belum ada router yang terhubung.</p>}
                        <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                            {h.routers.map((r) => (
                                <li key={r.name} className="flex items-start justify-between gap-3 py-2">
                                    <span>
                                        <span className="font-medium text-gray-900 dark:text-white">{r.name}</span>
                                        <span className="block text-xs text-gray-500">
                                            {r.ok ? `${r.activeSessions ?? '-'} sesi aktif · CPU ${r.cpuLoad ?? '-'}%` : r.lastError}
                                        </span>
                                    </span>
                                    <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${r.ok ? 'bg-green-500' : 'bg-red-500'}`} title={r.ok ? 'Terhubung' : 'Tidak terjangkau'} />
                                </li>
                            ))}
                        </ul>
                    </Card>

                    <Card icon={Database} title="Database" state={h.database.ok ? 'ok' : 'bad'}>
                        <p>{h.database.ok ? `Merespons dalam ${h.database.latencyMs} ms` : 'Tidak bisa dihubungi'}</p>
                    </Card>

                    <Card icon={HardDrive} title="Backup" state={h.backup.ok ? 'ok' : 'bad'}>
                        <p>Terakhir: {h.backup.last ? `${fmtTime(h.backup.last.date)} (${fmtSize(h.backup.last.size)})` : 'belum ada'}</p>
                        <p>Salinan Google Drive: {h.backup.drive ? 'aktif' : 'belum diatur'}</p>
                        {h.backup.lastError && <p className="text-red-600 dark:text-red-400">Gagal terakhir: {h.backup.lastError}</p>}
                        {!h.backup.ok && !h.backup.lastError && <p className="text-amber-600">Tidak ada backup dalam 36 jam terakhir.</p>}
                    </Card>

                    <Card icon={MessageCircle} title="WhatsApp" state={waState}>
                        {!h.whatsapp.configured ? <p>Isi WA_API_URL di .env untuk mengaktifkan.</p> : (
                            <>
                                <p>Terkirim terakhir: {fmtTime(h.whatsapp.lastOkAt)}</p>
                                {h.whatsapp.lastError && <p className={waState === 'bad' ? 'text-red-600 dark:text-red-400' : ''}>Gagal terakhir: {fmtTime(h.whatsapp.lastErrorAt)} — {h.whatsapp.lastError}</p>}
                            </>
                        )}
                    </Card>

                    <Card icon={Bell} title="Notifikasi aplikasi" state={pushState}>
                        {!h.pushNotifications.configured ? <p>File firebase-service-account.json belum ada.</p> : (
                            <p>{h.pushNotifications.lastError ? `Gagal terakhir: ${fmtTime(h.pushNotifications.lastErrorAt)} — ${h.pushNotifications.lastError}` : 'Tidak ada kegagalan tercatat.'}</p>
                        )}
                        <p>Laporan error (Sentry): {h.errorReporting.configured ? 'aktif' : 'belum diatur'}</p>
                    </Card>

                    {h.usage && (
                        <Card icon={Activity} title="Pencatatan pemakaian data" state={!h.usage.lastOkAt && !h.usage.lastErrorAt ? 'off' : (h.usage.lastErrorAt || 0) > (h.usage.lastOkAt || 0) ? 'bad' : 'ok'}>
                            {!h.usage.lastOkAt && !h.usage.lastErrorAt ? <p>Belum pernah berjalan. Pencatatan berjalan tiap 5 menit di proses utama server.</p> : (
                                <>
                                    <p>Berhasil terakhir: {fmtTime(h.usage.lastOkAt)}{h.usage.lastDetail ? ` — ${h.usage.lastDetail}` : ''}</p>
                                    {h.usage.lastError && <p className="text-red-600 dark:text-red-400">Masalah terakhir: {fmtTime(h.usage.lastErrorAt)} — {h.usage.lastError}</p>}
                                </>
                            )}
                        </Card>
                    )}

                    {h.server && (
                        <Card icon={Server} title="Server" state={h.server.memoryUsedPct > 92 ? 'bad' : 'ok'}>
                            <p>Berjalan: {Math.floor(h.server.uptimeSec / 3600)} jam {Math.floor((h.server.uptimeSec % 3600) / 60)} menit</p>
                            <p>Memori terpakai: {h.server.memoryUsedPct}%</p>
                            <p>Beban CPU (1 mnt): {h.server.loadAvg.toFixed(2)}</p>
                        </Card>
                    )}
                </div>
            )}
        </div>
    );
}
