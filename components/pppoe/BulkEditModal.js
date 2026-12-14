'use client';

import Select from '@/components/ui/form-select';
import { AnimatePresence, motion } from '@/lib/motion';
import { Users as UsersIcon, XCircle } from 'lucide-react';

/** Dipisah dari app/(pppoe)/users/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function BulkEditModal({ bulkEditData, handleBulkEditSubmit, loading, selectedUsers, setBulkEditData, setShowBulkEditModal, showBulkEditModal, systemUsers, t }) {
    return (
        <>
        <AnimatePresence>
            {showBulkEditModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm modal-overlay">
                    <motion.div
                        initial={{ scale: 0.95, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.95, opacity: 0 }}
                        className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-md overflow-hidden"
                    >
                        <div className="p-6 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center bg-gray-50 dark:bg-gray-900/50">
                            <h3 className="text-xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
                                <UsersIcon className="text-purple-500" />
                                {t('pppoe.bulkEditStaff')}
                            </h3>
                            <button onClick={() => setShowBulkEditModal(false)} className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200">
                                <XCircle size={24} />
                            </button>
                        </div>

                        <form onSubmit={handleBulkEditSubmit} className="p-6 space-y-4">
                            <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg text-sm text-blue-800 dark:text-blue-200 mb-4">
                                {t('pppoe.bulkUpdateInfo', { count: selectedUsers.size })}
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Teknisi Penanggung Jawab
                                </label>
                                <Select
                                    value={bulkEditData.technicianId || bulkEditData.agentId || ''}
                                    onChange={(e) => setBulkEditData({
                                        ...bulkEditData,
                                        agentId: e.target.value,
                                        technicianId: e.target.value
                                    })}
                                    className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                                >
                                    <option value="">{t('pppoe.noChange')}</option>
                                    {systemUsers.filter(u => u.isTechnician || u.isAgent || ['staff', 'editor', 'manager', 'technician'].includes(u.role)).map(u => (
                                        <option key={u.id} value={u.id}>
                                            {u.agentNumber ? `[${u.agentNumber}] ` : ''}{u.fullName || u.username}
                                        </option>
                                    ))}
                                </Select>
                            </div>

                            <div className="flex justify-end gap-3 mt-6">
                                <button
                                    type="button"
                                    onClick={() => setShowBulkEditModal(false)}
                                    className="px-4 py-2 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded-lg transition-colors"
                                >
                                    {t('common.cancel')}
                                </button>
                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50"
                                >
                                    {loading ? t('common.saving') : t('pppoe.updateStaff')}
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
