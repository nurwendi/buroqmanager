'use client';

import { notify, confirmDialog } from '@/lib/notify';
/**
 * ============================================================================
 * HALAMAN MANAJEMEN ROUTER NAS FREERADIUS (app/radius/nas/page.js)
 * ============================================================================
 * Halaman ini digunakan untuk menambah, melihat, dan menghapus daftar router
 * NAS (Network Access Server) yang terhubung ke server autentikasi FreeRADIUS.
 * ============================================================================
 */

import { useState, useEffect } from 'react';
import { Plus, Trash2, Server } from 'lucide-react';
import HeaderBanner from '@/components/HeaderBanner';
import { useLanguage } from '@/contexts/LanguageContext';

export default function NasPage() {
    const { t } = useLanguage();
    const [nasList, setNasList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [form, setForm] = useState({ nasname: '', secret: '', shortname: '', description: '' });

    useEffect(() => {
        fetchNas();
    }, []);

    const fetchNas = async () => {
        const res = await fetch('/api/radius/nas');
        if (res.ok) setNasList(await res.json());
        setLoading(false);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const res = await fetch('/api/radius/nas', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(form)
        });
        if (res.ok) {
            setShowModal(false);
            setForm({ nasname: '', secret: '', shortname: '', description: '' });
            fetchNas();
        } else {
            notify(t('routers.failedToAddNas'));
        }
    };

    const handleDeleteNas = async (id) => {
        if (!await confirmDialog(t('radius.confirmDeleteNas'))) return;
        try {
            const res = await fetch(`/api/radius/nas?id=${id}`, {
                method: 'DELETE'
            });
            if (res.ok) {
                fetchNas();
            } else {
                const err = await res.json().catch(() => ({}));
                notify('Gagal menghapus NAS: ' + (err.error || 'Unknown error'));
            }
        } catch (error) {
            notify('Gagal menghapus NAS: ' + error.message);
        }
    };

    return (
        <div className="space-y-6">
            {/* Global Header Banner */}
            <HeaderBanner
                title={t('radius.nasTitle')}
                description={t('radius.nasDesc')}
                icon={Server}
            >
                <button
                    onClick={() => setShowModal(true)}
                    className="bg-primary/80 backdrop-blur-sm text-white px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 hover:opacity-90 transition-all shadow-md text-xs sm:text-sm font-semibold border border-accent-500/30"
                >
                    <Plus size={16} /> {t('radius.addNas')}
                </button>
            </HeaderBanner>

            {/* Mobile Controls Section */}
            <div className="flex flex-col gap-3 p-4 bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-xl border border-white/20 dark:border-white/5 md:hidden mb-6 print:hidden">
                <button
                    onClick={() => setShowModal(true)}
                    className="w-full bg-accent text-white px-3 py-2 rounded-lg flex items-center justify-center gap-1.5 hover:opacity-90 transition-all shadow-md text-xs font-semibold"
                >
                    <Plus size={14} />
                    <span>{t('radius.addNas')}</span>
                </button>
            </div>

            <div className="card overflow-hidden">
                <div className="overflow-x-auto">
                <table className="w-full text-left">
                    <thead className="bg-gray-50 dark:bg-gray-800/60 border-b border-border">
                        <tr>
                            <th className="p-4 font-semibold text-gray-700 dark:text-gray-200">{t('radius.nasIp')}</th>
                            <th className="p-4 font-semibold text-gray-700 dark:text-gray-200">{t('radius.shortname')}</th>
                            <th className="p-4 font-semibold text-gray-700 dark:text-gray-200">{t('radius.secret')}</th>
                            <th className="p-4 font-semibold text-gray-700 dark:text-gray-200">{t('common.description')}</th>
                            <th className="p-4 font-semibold text-gray-700 dark:text-gray-200">{t('common.actions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr><td colSpan="5" className="p-4 text-center">{t('common.loading')}</td></tr>
                        ) : nasList.length === 0 ? (
                            <tr><td colSpan="5" className="p-4 text-center text-gray-500 dark:text-gray-400">{t('radius.noNas')}</td></tr>
                        ) : (
                            nasList.map(nas => (
                                <tr key={nas.id} className="border-b border-border hover:bg-gray-50 dark:hover:bg-white/5">
                                    <td className="p-4 font-mono text-blue-600 dark:text-blue-400">{nas.nasname}</td>
                                    <td className="p-4">{nas.shortname || '-'}</td>
                                    <td className="p-4"><span className="font-mono bg-gray-100 dark:bg-gray-800 rounded px-2 py-1 text-sm">{nas.secret}</span></td>
                                    <td className="p-4 text-gray-500 dark:text-gray-400">{nas.description || '-'}</td>
                                    <td className="p-4">
                                        <button
                                            onClick={() => handleDeleteNas(nas.id)}
                                            className="text-red-500 hover:text-red-700 transition-colors"
                                            title={t('common.delete')}
                                        >
                                            <Trash2 size={18} />
                                        </button>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
                </div>
            </div>

            {showModal && (
                <div className="fixed inset-0 flex items-center justify-center z-50 p-4 popup-overlay">
                    <div className="popup-panel p-6 w-full max-w-md">
                        <h2 className="text-xl font-bold mb-4 text-gray-900 dark:text-white">{t('radius.addNewNas')}</h2>
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">{t('radius.nasIp')}</label>
                                <input
                                    required
                                    className="w-full border rounded-lg px-3 py-2"
                                    placeholder="192.168.1.1"
                                    value={form.nasname}
                                    onChange={e => setForm({ ...form, nasname: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">{t('radius.secret')}</label>
                                <input
                                    required
                                    className="w-full border rounded-lg px-3 py-2"
                                    placeholder="radius-secret"
                                    value={form.secret}
                                    onChange={e => setForm({ ...form, secret: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">{t('radius.shortnameOpt')}</label>
                                <input
                                    className="w-full border rounded-lg px-3 py-2"
                                    placeholder="mikrotik-pusat"
                                    value={form.shortname}
                                    onChange={e => setForm({ ...form, shortname: e.target.value })}
                                />
                            </div>
                            <div className="flex justify-end gap-2 mt-6">
                                <button
                                    type="button"
                                    onClick={() => setShowModal(false)}
                                    className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 rounded-lg transition-colors"
                                >
                                    {t('common.cancel')}
                                </button>
                                <button
                                    type="submit"
                                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                                >
                                    {t('radius.saveNas')}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
