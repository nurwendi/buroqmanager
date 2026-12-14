'use client';

import { motion } from '@/lib/motion';

/** Dipisah dari app/billing/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function InvoiceMonthModal({ handleGenerateForMonth, setShowMonthModal, showMonthModal, t }) {
    return (
        <>
        {/* Month Selection Modal for Invoice Generation */}
        {
            showMonthModal && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm p-4 modal-overlay">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-full max-w-md"
                    >
                        <h2 className="text-xl font-bold mb-4 text-gray-800 dark:text-gray-100">{t('billing.generateTitle')}</h2>
                        <div className="space-y-3">
                            <button
                                onClick={() => {
                                    const now = new Date();
                                    handleGenerateForMonth(now.getMonth(), now.getFullYear());
                                }}
                                className="w-full px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-left"
                            >
                                <div className="font-semibold">{t('billing.currentMonth')}</div>
                                <div className="text-sm opacity-90">{new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</div>
                            </button>
                            <button
                                onClick={() => {
                                    const next = new Date();
                                    next.setMonth(next.getMonth() + 1);
                                    handleGenerateForMonth(next.getMonth(), next.getFullYear());
                                }}
                                className="w-full px-4 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-left"
                            >
                                <div className="font-semibold">{t('billing.nextMonth')}</div>
                                <div className="text-sm opacity-90">{new Date(new Date().setMonth(new Date().getMonth() + 1)).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</div>
                            </button>
                            <button
                                onClick={() => {
                                    const prev = new Date();
                                    prev.setMonth(prev.getMonth() - 1);
                                    handleGenerateForMonth(prev.getMonth(), prev.getFullYear());
                                }}
                                className="w-full px-4 py-3 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors text-left"
                            >
                                <div className="font-semibold">{t('billing.prevMonth')}</div>
                                <div className="text-sm opacity-90">{new Date(new Date().setMonth(new Date().getMonth() - 1)).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</div>
                            </button>
                        </div>
                        <button
                            onClick={() => setShowMonthModal(false)}
                            className="w-full mt-4 px-4 py-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors"
                        >
                            {t('common.cancel')}
                        </button>
                    </motion.div>
                </div>
            )
        }
        </>
    );
}
