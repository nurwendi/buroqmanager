'use client';

import { AnimatePresence, motion } from '@/lib/motion';
import { Smartphone, XCircle } from 'lucide-react';

/** Dipisah dari app/(pppoe)/users/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function DeviceDetailsModal({ resolvedLanguage, selectedDevice, setShowDeviceModal, showDeviceModal, t }) {
    return (
        <>
        <AnimatePresence>
            {showDeviceModal && selectedDevice && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm p-4 modal-overlay">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-sm border border-gray-100 dark:border-gray-700"
                    >
                        <div className="flex justify-between items-start mb-4">
                            <h3 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                                <Smartphone className="text-teal-500" /> {t('users.deviceDetails')}
                            </h3>
                            <button
                                onClick={() => setShowDeviceModal(false)}
                                className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                            >
                                <XCircle size={24} />
                            </button>
                        </div>

                        <div className="space-y-4">
                            <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg space-y-3">
                                <div>
                                    <p className="text-xs text-gray-500 dark:text-gray-400 uppercase font-semibold">{t('device.model')}</p>
                                    <p className="text-sm font-medium text-gray-900 dark:text-white">{selectedDevice.manufacturer} - {selectedDevice.model}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-gray-500 dark:text-gray-400 uppercase font-semibold">{t('device.sn')}</p>
                                    <p className="text-sm font-mono text-gray-900 dark:text-white bg-white dark:bg-gray-800 px-2 py-1 rounded border dark:border-gray-600 inline-block mt-1">
                                        {selectedDevice.serial}
                                    </p>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                                    <p className="text-xs text-blue-600 dark:text-blue-400 uppercase font-semibold mb-1">{t('device.ssid') || 'SSID'}</p>
                                    <p className="text-sm font-bold text-gray-900 dark:text-white truncate" title={selectedDevice.ssid}>
                                        {selectedDevice.ssid || '-'}
                                    </p>
                                </div>
                                <div className="p-3 bg-green-50 dark:bg-green-900/20 rounded-lg">
                                    <p className="text-xs text-green-600 dark:text-green-400 uppercase font-semibold mb-1">{t('device.signal') || 'Signal (Rx)'}</p>
                                    <p className="text-sm font-bold text-gray-900 dark:text-white">
                                        {selectedDevice.rx_power ? `${selectedDevice.rx_power}dBm` : '-'}
                                    </p>
                                </div>
                                <div className="p-3 bg-orange-50 dark:bg-orange-900/20 rounded-lg">
                                    <p className="text-xs text-orange-600 dark:text-orange-400 uppercase font-semibold mb-1">{t('device.temp') || 'Temperature'}</p>
                                    <p className="text-sm font-bold text-gray-900 dark:text-white">
                                        {selectedDevice.temp ? `${selectedDevice.temp}°C` : '-'}
                                    </p>
                                </div>
                                <div className="p-3 bg-purple-50 dark:bg-purple-900/20 rounded-lg">
                                    <p className="text-xs text-purple-600 dark:text-purple-400 uppercase font-semibold mb-1">{t('device.ip') || 'IP Address'}</p>
                                    <p className="text-sm font-mono font-bold text-gray-900 dark:text-white truncate">
                                        {selectedDevice.ip || '-'}
                                    </p>
                                </div>
                            </div>

                            <div className="text-xs text-gray-400 text-center pt-2">
                                {t('device.lastInform')}: {selectedDevice.lastInform ? new Date(selectedDevice.lastInform).toLocaleString(resolvedLanguage === 'id' ? 'id-ID' : 'en-US') : '-'}
                            </div>
                        </div>

                        <div className="mt-6">
                            <button
                                onClick={() => setShowDeviceModal(false)}
                                className="w-full py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors font-medium"
                            >
                                {t('common.close')}
                            </button>
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
        </>
    );
}
