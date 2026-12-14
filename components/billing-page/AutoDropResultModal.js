'use client';

import { DollarSign, X } from 'lucide-react';
import { motion } from '@/lib/motion';

/** Dipisah dari app/billing/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function AutoDropResultModal({ autoDropResult, setAutoDropResult, t }) {
    return (
        <>
        {/* Auto Drop Result Modal */}
        {autoDropResult && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm p-4 modal-overlay">
                <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-full max-w-md text-gray-900 dark:text-gray-100 border border-gray-100 dark:border-gray-700"
                >
                    {autoDropResult.success ? (
                        <div className="space-y-4">
                            <div className="flex items-center gap-3 text-green-650 dark:text-green-400">
                                <div className="p-2 bg-green-100 dark:bg-green-950/40 rounded-full">
                                    <DollarSign size={24} />
                                </div>
                                <h2 className="text-xl font-bold">{t('billing.autoDropSuccess') || 'Auto Drop Selesai'}</h2>
                            </div>
                            <p className="text-sm text-gray-600 dark:text-gray-300">
                                {autoDropResult.message}
                            </p>
                            <div className="border-t border-gray-100 dark:border-gray-700 pt-3">
                                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider block mb-2">
                                    {t('billing.droppedUsers') || 'Pelanggan Terisolir:'}
                                </span>
                                {autoDropResult.droppedUsers.length > 0 ? (
                                    <div className="max-h-36 overflow-y-auto space-y-1.5 pr-2">
                                        {autoDropResult.droppedUsers.map((user, idx) => (
                                            <div key={idx} className="flex items-center justify-between text-xs bg-red-50 dark:bg-red-950/20 text-red-700 dark:text-red-300 px-2.5 py-1.5 rounded border border-red-100 dark:border-red-900/30">
                                                <span className="font-mono">{user}</span>
                                                <span className="text-xs bg-red-150 dark:bg-red-900 text-red-800 dark:text-red-200 px-1.5 py-0.5 rounded uppercase font-semibold">Isolir</span>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-gray-500 dark:text-gray-400 italic">
                                        {t('billing.noUsersDropped') || 'Tidak ada pelanggan yang diisolasi.'}
                                    </p>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div className="flex items-center gap-3 text-red-655 dark:text-red-400">
                                <div className="p-2 bg-red-100 dark:bg-red-950/40 rounded-full">
                                    <X size={24} />
                                </div>
                                <h2 className="text-xl font-bold">{t('common.error') || 'Kesalahan'}</h2>
                            </div>
                            <p className="text-sm text-gray-600 dark:text-gray-300">
                                {autoDropResult.error}
                            </p>
                        </div>
                    )}
                    <div className="flex justify-end pt-4">
                        <button
                            onClick={() => setAutoDropResult(null)}
                            className="px-4 py-2 bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors font-semibold text-sm"
                        >
                            {t('common.close') || 'Tutup'}
                        </button>
                    </div>
                </motion.div>
            </div>
        )}
        </>
    );
}
