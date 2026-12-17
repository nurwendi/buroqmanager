'use client';

import { AnimatePresence } from '@/lib/motion';
import { Edit2, ExternalLink, KeyRound, Power, RotateCcw, Trash2, Wifi, X } from 'lucide-react';

/** Dipisah dari app/(pppoe)/users/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function MobileDetailsModal({ detailsModal, formatBytes, formatUptime, handleDelete, handleDisconnect, handleEdit, handleReboot, openEditWifi, setDetailsModal, setNewCustomerPass, setResetCustomerTarget, t }) {
    return (
        <>
        <AnimatePresence>
            {detailsModal && (
                <div className="fixed inset-0 flex items-center justify-center z-50 p-4 popup-overlay">
                    <div className="popup-panel w-full max-w-sm overflow-hidden flex flex-col max-h-[90vh]">
                        {/* Header */}
                        <div className="popup-header p-4 flex justify-between items-center">
                            <div>
                                <h3 className="font-bold text-lg text-gray-900 dark:text-white">{detailsModal.name}</h3>
                                <p className="text-xs text-gray-500 dark:text-gray-400 font-mono">
                                    {detailsModal.active?.address || 'Offline'}
                                </p>
                            </div>
                            <button
                                onClick={() => setDetailsModal(null)}
                                className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                            >
                                <X size={20} className="text-gray-500" />
                            </button>
                        </div>

                        {/* Body Scroller */}
                        <div className="p-5 overflow-y-auto space-y-4">
                            {/* Connection Stats */}
                            <div className="grid grid-cols-2 gap-3">
                                <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded-xl">
                                    <span className="text-xs text-blue-600 dark:text-blue-400 block mb-1">{t('pppoe.download')}</span>
                                    <span className="font-bold text-gray-800 dark:text-white">
                                        {formatBytes(detailsModal.usage?.rx || 0)}
                                    </span>
                                </div>
                                <div className="p-3 bg-green-50 dark:bg-green-900/20 rounded-xl">
                                    <span className="text-xs text-green-600 dark:text-green-400 block mb-1">{t('pppoe.upload')}</span>
                                    <span className="font-bold text-gray-800 dark:text-white">
                                        {formatBytes(detailsModal.usage?.tx || 0)}
                                    </span>
                                </div>
                                <div className="p-3 bg-purple-50 dark:bg-purple-900/20 rounded-xl col-span-2 text-center">
                                    <span className="text-xs text-purple-600 dark:text-purple-400 block mb-1">{t('common.total')}</span>
                                    <span className="font-bold text-gray-800 dark:text-white">
                                        {formatBytes((detailsModal.usage?.rx || 0) + (detailsModal.usage?.tx || 0))}
                                    </span>
                                </div>
                            </div>

                            <div className="space-y-3">
                                <div className="flex justify-between py-2 border-b border-gray-100 dark:border-gray-700">
                                    <span className="text-sm text-gray-500">{t('common.profile')}</span>
                                    <span className="text-sm font-medium dark:text-gray-200">{detailsModal.profile}</span>
                                </div>
                                <div className="flex justify-between py-2 border-b border-gray-100 dark:border-gray-700">
                                    <span className="text-sm text-gray-500">{t('common.uptime')}</span>
                                    <span className="text-sm font-medium dark:text-gray-200">
                                        {detailsModal.active ? formatUptime(detailsModal.active.uptime) : '-'}
                                    </span>
                                </div>
                                <div className="flex justify-between py-2 border-b border-gray-100 dark:border-gray-700">
                                    <span className="text-sm text-gray-500">{t('common.callerId')}</span>
                                    <span className="text-sm font-medium dark:text-gray-200">
                                        {detailsModal.active ? detailsModal.active['caller-id'] : '-'}
                                    </span>
                                </div>

                                {/* ACS Details Section */}
                                {detailsModal.acs ? (
                                    <div className="pt-2">
                                        <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-2">{t('pppoe.deviceDetailsTitle')}</span>
                                        <div className="bg-gray-50 dark:bg-gray-700/30 rounded-lg p-3 space-y-2 text-sm">
                                            <div className="flex justify-between">
                                                <span className="text-gray-500">{t('device.ssid')}</span>
                                                <span className="font-medium dark:text-gray-200">{detailsModal.acs.ssid || '-'}</span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-gray-500">{t('device.signal')}</span>
                                                <span className={`font-bold ${parseFloat(detailsModal.acs.rx_power) < -25 ? 'text-red-500' : 'text-green-500'}`}>
                                                    {detailsModal.acs.rx_power} dBm
                                                </span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-gray-500">{t('device.temp')}</span>
                                                <span className="font-medium dark:text-gray-200">{detailsModal.acs.temp}°C</span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-gray-500">{t('device.sn')}</span>
                                                <span className="font-mono text-xs dark:text-gray-200">{detailsModal.acs.serial}</span>
                                            </div>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="p-3 bg-gray-50 dark:bg-gray-700/30 rounded-lg text-center text-sm text-gray-500 italic">
                                        {t('users.noAcsDevice')}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Actions Footer */}
                        <div className="popup-footer p-4 space-y-3">
                            <div>
                                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block mb-2">
                                    Aksi Akun & PPPoE
                                </span>
                                <div className="grid grid-cols-2 gap-2.5">
                                    <button
                                        onClick={() => {
                                            const user = detailsModal;
                                            setDetailsModal(null);
                                            handleEdit(user);
                                        }}
                                        className="flex items-center justify-center gap-2 px-3 py-2.5 bg-blue-100 text-blue-700 rounded-xl text-sm font-medium hover:bg-blue-200 transition-colors"
                                    >
                                        <Edit2 size={16} /> {t('common.edit')}
                                    </button>
                                    <button
                                        onClick={() => {
                                            const user = detailsModal;
                                            setDetailsModal(null);
                                            setResetCustomerTarget(user);
                                            setNewCustomerPass('');
                                        }}
                                        className="flex items-center justify-center gap-2 px-3 py-2.5 bg-amber-100 text-amber-800 rounded-xl text-sm font-medium hover:bg-amber-200 transition-colors"
                                    >
                                        <KeyRound size={16} /> {t('users.resetCustomerPassword') || 'Reset Password'}
                                    </button>

                                    {detailsModal.active?.address && (
                                        <a
                                            href={`http://${detailsModal.active.address}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="flex items-center justify-center gap-2 px-3 py-2.5 bg-teal-100 text-teal-700 rounded-xl text-sm font-medium hover:bg-teal-200 transition-colors"
                                        >
                                            <ExternalLink size={16} /> {t('users.manage') || 'Buka Router'}
                                        </a>
                                    )}

                                    {detailsModal.active ? (
                                        <button
                                            onClick={() => {
                                                const id = detailsModal.active['.id'];
                                                const name = detailsModal.name;
                                                setDetailsModal(null);
                                                handleDisconnect(id, name);
                                            }}
                                            className="flex items-center justify-center gap-2 px-3 py-2.5 bg-rose-100 text-rose-700 rounded-xl text-sm font-medium hover:bg-rose-200 transition-colors"
                                        >
                                            <Power size={16} /> {t('users.disconnect')}
                                        </button>
                                    ) : (
                                        <button
                                            onClick={() => {
                                                const user = detailsModal;
                                                setDetailsModal(null);
                                                handleDelete(user);
                                            }}
                                            className="flex items-center justify-center gap-2 px-3 py-2.5 bg-red-100 text-red-700 rounded-xl text-sm font-medium hover:bg-red-200 transition-colors col-span-2"
                                        >
                                            <Trash2 size={16} /> {t('common.delete')}
                                        </button>
                                    )}
                                </div>
                            </div>

                            {detailsModal.acs && (
                                <div className="pt-2.5 border-t border-gray-200/70 dark:border-white/10">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400 block mb-2">
                                        Aksi Modem (Buroq ACS)
                                    </span>
                                    <div className="grid grid-cols-2 gap-2.5">
                                        <button
                                            onClick={() => {
                                                const acs = detailsModal.acs;
                                                setDetailsModal(null);
                                                openEditWifi(acs);
                                            }}
                                            className="flex items-center justify-center gap-2 px-3 py-2.5 bg-indigo-100 text-indigo-700 rounded-xl text-sm font-medium hover:bg-indigo-200 transition-colors"
                                        >
                                            <Wifi size={16} /> {t('users.wifiSettingsShort') || 'WiFi'}
                                        </button>
                                        <button
                                            onClick={() => {
                                                const acs = detailsModal.acs;
                                                setDetailsModal(null);
                                                handleReboot(acs.id, acs.serial);
                                            }}
                                            className="flex items-center justify-center gap-2 px-3 py-2.5 bg-orange-100 text-orange-700 rounded-xl text-sm font-medium hover:bg-orange-200 transition-colors"
                                        >
                                            <RotateCcw size={16} /> {t('users.rebootShort') || 'Reboot'}
                                        </button>
                                        {!detailsModal.active?.address && detailsModal.acs?.ip && (
                                            <a
                                                href={`http://${detailsModal.acs.ip}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex items-center justify-center gap-2 px-3 py-2.5 bg-teal-100 text-teal-700 rounded-xl text-sm font-medium hover:bg-teal-200 transition-colors col-span-2"
                                            >
                                                <ExternalLink size={16} /> {t('users.manage') || 'Buka Web ONU'}
                                            </a>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </AnimatePresence>
        </>
    );
}
