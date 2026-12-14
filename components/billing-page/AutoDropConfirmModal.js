'use client';

import { UserX } from 'lucide-react';
import { motion } from '@/lib/motion';

/** Dipisah dari app/billing/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function AutoDropConfirmModal({ executeAutoDrop, setShowAutoDropConfirm, showAutoDropConfirm, t }) {
    return (
        <>
        {/* Auto Drop Confirmation Modal */}
        {showAutoDropConfirm && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm p-4 modal-overlay">
                <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-full max-w-md text-gray-900 dark:text-gray-100 border border-gray-100 dark:border-gray-700"
                >
                    <div className="flex items-center gap-3 text-red-650 dark:text-red-400 mb-4">
                        <div className="p-2 bg-red-100 dark:bg-red-950/40 rounded-full">
                            <UserX size={24} />
                        </div>
                        <h2 className="text-xl font-bold">{t('billing.autoDropUnpaid') || 'Jalankan Auto Drop'}</h2>
                    </div>
                    <p className="text-sm text-gray-600 dark:text-gray-300 mb-6">
                        {t('billing.confirmAutoDrop') || 'Apakah Anda yakin ingin menonaktifkan pengguna dengan tagihan jatuh tempo yang belum dibayar? Tindakan ini akan mengisolasi pengguna tersebut di sistem MikroTik.'}
                    </p>
                    <div className="flex justify-end gap-3">
                        <button
                            onClick={() => setShowAutoDropConfirm(false)}
                            className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                        >
                            {t('common.cancel') || 'Batal'}
                        </button>
                        <button
                            onClick={executeAutoDrop}
                            className="px-4 py-2 bg-red-600 dark:bg-red-700 text-white rounded-lg hover:opacity-90 transition-opacity font-semibold"
                        >
                            {t('billing.runAutoDrop') || 'Ya, Jalankan'}
                        </button>
                    </div>
                </motion.div>
            </div>
        )}

        </>
    );
}
