'use client';

import { AnimatePresence, motion } from '@/lib/motion';
import { Wifi } from 'lucide-react';

/** Dipisah dari app/(pppoe)/users/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function EditWifiModal({ editingDevice, handleSaveWifi, setEditingDevice, setWifiForm, t, wifiForm }) {
    return (
        <>
        <AnimatePresence>
            {editingDevice && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm p-4 modal-overlay">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-sm border border-gray-100 dark:border-gray-700"
                    >
                        <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                            <Wifi className="text-blue-500" /> {t('users.editWifi')}
                        </h3>
                        <form onSubmit={handleSaveWifi} className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('device.ssid')}</label>
                                <input
                                    type="text"
                                    required
                                    value={wifiForm.ssid}
                                    onChange={(e) => setWifiForm({ ...wifiForm, ssid: e.target.value })}
                                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('users.password')}</label>
                                <input
                                    type="text"
                                    value={wifiForm.password}
                                    onChange={(e) => setWifiForm({ ...wifiForm, password: e.target.value })}
                                    placeholder={t('device.leaveBlank')}
                                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                                />
                                <p className="text-xs text-gray-500 mt-1">{t('device.leaveBlank')}</p>
                            </div>
                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setEditingDevice(null)}
                                    className="px-4 py-2 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded-lg transition-colors"
                                >
                                    {t('common.cancel')}
                                </button>
                                <button
                                    type="submit"
                                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                                >
                                    {t('common.save')}
                                </button>
                            </div>
                        </form>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>

        </>
    );
}
