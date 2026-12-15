'use client';

import { AnimatePresence, motion } from '@/lib/motion';
import { KeyRound, RotateCcw, X } from 'lucide-react';

/** Dipisah dari app/(pppoe)/users/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function ResetCustomerPasswordModal({ getCustomerName, handleResetCustomerPassword, isResettingPass, newCustomerPass, resetCustomerTarget, setNewCustomerPass, setResetCustomerTarget, t }) {
    return (
        <>
        <AnimatePresence>
            {resetCustomerTarget && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm p-4 modal-overlay">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl p-6 w-full max-w-md border border-gray-100 dark:border-gray-700"
                    >
                        <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-700 mb-4">
                            <div className="flex items-center gap-2">
                                <div className="p-2 bg-amber-50 dark:bg-amber-900/30 rounded-lg text-amber-600 dark:text-amber-400">
                                    <KeyRound size={20} />
                                </div>
                                <div>
                                    <h3 className="text-lg font-bold text-gray-900 dark:text-white leading-tight">
                                        {t('users.resetPasswordTitle') || 'Reset Password Akun Pelanggan'}
                                    </h3>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                        {resetCustomerTarget.name} ({getCustomerName(resetCustomerTarget.name)})
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={() => setResetCustomerTarget(null)}
                                className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl p-3 mb-4">
                            <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                                {t('users.resetPasswordDesc') || 'Ganti atau reset password login aplikasi pelanggan ini jika pelanggan lupa.'}
                            </p>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                                    {t('users.enterNewPassword') || 'Password Baru'} (Min. 4 karakter)
                                </label>
                                <input
                                    type="text"
                                    value={newCustomerPass}
                                    onChange={(e) => setNewCustomerPass(e.target.value)}
                                    placeholder="Masukkan password baru..."
                                    className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-xl text-gray-900 dark:text-white focus:ring-2 focus:ring-amber-500 text-sm"
                                />
                            </div>

                            <button
                                type="button"
                                onClick={() => handleResetCustomerPassword(false)}
                                disabled={isResettingPass || !newCustomerPass}
                                className="w-full py-2.5 px-4 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-gray-900 font-medium rounded-xl text-sm transition-colors flex items-center justify-center gap-2 shadow-sm"
                            >
                                <KeyRound size={16} />
                                {isResettingPass ? (t('common.saving') || 'Menyimpan...') : (t('users.setCustomPassword') || 'Simpan Password Baru')}
                            </button>

                            <div className="relative flex items-center justify-center my-2">
                                <div className="border-t border-gray-200 dark:border-gray-700 w-full" />
                                <span className="bg-white dark:bg-gray-800 px-2 text-xs text-gray-400 uppercase tracking-wider font-semibold">
                                    atau
                                </span>
                            </div>

                            <button
                                type="button"
                                onClick={() => handleResetCustomerPassword(true)}
                                disabled={isResettingPass}
                                className="w-full py-2.5 px-4 bg-gray-100 dark:bg-gray-700/60 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 font-medium rounded-xl text-sm transition-colors flex items-center justify-center gap-2 border border-gray-200 dark:border-gray-600"
                            >
                                <RotateCcw size={16} />
                                {t('users.resetToDefaultBuroq') || 'Buat Kode Aktivasi Baru'}
                            </button>
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>

        </>
    );
}
