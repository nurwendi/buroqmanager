'use client';

import { DollarSign, MessageCircle, Printer } from 'lucide-react';
import { motion } from '@/lib/motion';

/** Dipisah dari app/billing/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function AddPaymentModal({ fetchCustomerDetails, formData, formatCurrency, handleSendWhatsApp, handleSubmit, lastRecordedPayment, profiles, setFormData, setLastRecordedPayment, setPrintFormat, setSelectedInvoice, setShowInvoiceModal, setShowModal, setShowUserDropdown, setUserSearchTerm, showModal, showUserDropdown, t, userSearchTerm, users }) {
    return (
        <>
        {/* Add Payment Modal */}
        {
            showModal && (
                <div className="fixed inset-0 flex items-center justify-center z-50 p-4 popup-overlay">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="popup-panel p-6 w-full max-w-md"
                    >
                        <h2 className="text-xl font-bold mb-4 text-gray-800 dark:text-gray-100">
                            {lastRecordedPayment ? t('billing.paymentRecorded') : t('billing.recordPayment')}
                        </h2>

                        {lastRecordedPayment ? (
                            <div className="space-y-6 text-center py-4">
                                <div className="flex justify-center">
                                    <div className="bg-green-100 p-4 rounded-full">
                                        <DollarSign size={48} className="text-green-600" />
                                    </div>
                                </div>
                                <div>
                                    <p className="text-lg font-semibold text-gray-800 dark:text-gray-100">{t('billing.successMessage')}</p>
                                    <p className="text-gray-500 dark:text-gray-400 mt-1">
                                        {formatCurrency(lastRecordedPayment.amount)} - {lastRecordedPayment.username}
                                    </p>
                                </div>
                                <div className="flex flex-col gap-3">
                                    <button
                                        onClick={() => handleSendWhatsApp(lastRecordedPayment)}
                                        className="w-full px-4 py-3 bg-green-500 text-white rounded-lg hover:bg-green-600 flex items-center justify-center gap-2 font-medium transition-colors"
                                    >
                                        <MessageCircle size={20} /> {t('billing.sendWhatsApp')}
                                    </button>
                                    <button
                                        onClick={() => {
                                            setSelectedInvoice(lastRecordedPayment);
                                            setPrintFormat('thermal');
                                            fetchCustomerDetails(lastRecordedPayment.username);
                                            setShowInvoiceModal(true);
                                        }}
                                        className="w-full px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center justify-center gap-2 font-medium transition-colors"
                                    >
                                        <Printer size={20} /> {t('billing.print')}
                                    </button>
                                    <button
                                        onClick={() => {
                                            setLastRecordedPayment(null);
                                            setShowModal(false);
                                        }}
                                        className="w-full px-4 py-3 bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 rounded-lg hover:bg-red-200 dark:hover:bg-red-900/50 font-medium transition-colors"
                                    >
                                        {t('billing.close')}
                                    </button>
                                    <button
                                        onClick={() => setLastRecordedPayment(null)}
                                        className="w-full px-4 py-2 text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 text-sm font-medium"
                                    >
                                        {t('billing.inputAnother')}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <form onSubmit={handleSubmit} className="space-y-4">
                                {users.length === 0 && (
                                    <div className="bg-yellow-50/30 dark:bg-yellow-900/30 backdrop-blur-xl text-yellow-800 dark:text-yellow-300 p-3 rounded-lg text-sm mb-4 border border-yellow-200/50 dark:border-yellow-800/50 shadow-lg">
                                        Warning: No users found. Please check Mikrotik connection or add users first.
                                    </div>
                                )}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('billing.user')}</label>
                                    <div className="relative">
                                        <input
                                            type="text"
                                            value={userSearchTerm}
                                            onChange={(e) => {
                                                setUserSearchTerm(e.target.value);
                                                setShowUserDropdown(true);
                                                setFormData({ ...formData, username: '' }); // Reset username on type until selected? Or keep?
                                            }}
                                            onFocus={() => {
                                                setShowUserDropdown(true);
                                                // Initialize search term if empty but formData has value?
                                                if (!userSearchTerm && formData.username) {
                                                    setUserSearchTerm(formData.username);
                                                }
                                            }}
                                            placeholder={t('billing.searchUser')}
                                            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                                        />
                                        {showUserDropdown && (
                                            <div className="popup-dropdown absolute z-10 w-full mt-1 max-h-60 overflow-auto">
                                                {users.filter(u => (u.name || '').toLowerCase().includes(userSearchTerm.toLowerCase())).length === 0 ? (
                                                    <div className="px-4 py-2 text-gray-500 dark:text-gray-400 text-sm">{t('billing.noUsersFound')}</div>
                                                ) : (
                                                    users.filter(u => (u.name || '').toLowerCase().includes(userSearchTerm.toLowerCase())).map(user => (
                                                        <div
                                                            key={user['.id']}
                                                            className="px-4 py-2 hover:bg-blue-50 dark:hover:bg-blue-900/40 cursor-pointer text-gray-900 dark:text-gray-100"
                                                            onClick={async () => {
                                                                // Selection Logic
                                                                const selectedUser = user;
                                                                let amount = formData.amount;
                                                                let period = {};
                                                                let outstanding = [];

                                                                if (selectedUser && selectedUser.profile) {
                                                                    const userProfile = profiles.find(p => p.name === selectedUser.profile);
                                                                    if (userProfile && userProfile.comment && userProfile.comment.includes('price:')) {
                                                                        const match = userProfile.comment.match(/price:(\d+)/);
                                                                        if (match) {
                                                                            amount = match[1];
                                                                        }
                                                                    } else if (userProfile && userProfile.price) {
                                                                        amount = userProfile.price;
                                                                    }
                                                                }


                                                                // Nominal resmi: tagihan PALING LAMA yang belum lunas (server tetap memakai nominal tagihan)
                                                                try {
                                                                    const sRes = await fetch(`/api/billing/summary?username=${encodeURIComponent(selectedUser.name)}`);
                                                                    if (sRes.ok) {
                                                                        const sData = await sRes.json();
                                                                        outstanding = sData.outstandingInvoices || [];
                                                                        const oldest = outstanding[0];
                                                                        if (oldest) {
                                                                            amount = oldest.amount;
                                                                            period = { month: oldest.month, year: oldest.year };
                                                                        }
                                                                    }
                                                                } catch (_) { }

                                                                setFormData({
                                                                    ...formData,
                                                                    month: undefined,
                                                                    year: undefined,
                                                                    ...period,
                                                                    outstanding,
                                                                    periods: outstanding[0] ? [{ month: outstanding[0].month, year: outstanding[0].year }] : undefined,
                                                                    username: selectedUser.name,
                                                                    amount: amount,
                                                                    notes: ''
                                                                });
                                                                setUserSearchTerm(selectedUser.name);
                                                                setShowUserDropdown(false);
                                                            }}
                                                        >
                                                            <div className="font-medium">{user.name}</div>
                                                            {user.profile && <div className="text-xs text-gray-500 dark:text-gray-400">{user.profile}</div>}
                                                        </div>
                                                    ))
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    {/* Overlay to close dropdown when clicking outside */}
                                    {showUserDropdown && (
                                        <div
                                            className="fixed inset-0 z-0"
                                            onClick={() => setShowUserDropdown(false)}
                                        ></div>
                                    )}
                                </div>

                                {/* Advance Payment Checkbox */}


                                {Array.isArray(formData.outstanding) && formData.outstanding.length > 0 && (() => {
                                    const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
                                    const picked = formData.periods || [];
                                    const isOn = (i) => picked.some((p) => p.month === i.month && p.year === i.year);
                                    const total = formData.outstanding.filter(isOn).reduce((t, i) => t + (Number(i.amount) || 0), 0);
                                    const toggle = (i) => {
                                        const next = isOn(i) ? picked.filter((p) => !(p.month === i.month && p.year === i.year)) : [...picked, { month: i.month, year: i.year }];
                                        const nextTotal = formData.outstanding.filter((x) => next.some((p) => p.month === x.month && p.year === x.year)).reduce((t, x) => t + (Number(x.amount) || 0), 0);
                                        setFormData({ ...formData, periods: next.length ? next : undefined, amount: nextTotal || formData.amount });
                                    };
                                    return (
                                        <fieldset>
                                            <legend className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Tagihan belum lunas — pilih bulan yang dibayar</legend>
                                            <div className="max-h-56 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-700">
                                                {formData.outstanding.map((i) => (
                                                    <label key={`${i.year}-${i.month}`} className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800">
                                                        <input type="checkbox" checked={isOn(i)} onChange={() => toggle(i)} className="h-4 w-4" />
                                                        <span className="flex-1">
                                                            <span className="block text-sm font-medium text-gray-900 dark:text-white">{MONTHS[i.month]} {i.year}</span>
                                                            <span className="block text-xs text-gray-500 dark:text-gray-400">{i.invoiceNumber}{i.status === 'postponed' ? ' · ditunda' : ''}</span>
                                                        </span>
                                                        <span className="text-sm font-semibold text-gray-900 dark:text-white">Rp {Number(i.amount || 0).toLocaleString('id-ID')}</span>
                                                    </label>
                                                ))}
                                            </div>
                                            <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">{picked.length} dari {formData.outstanding.length} bulan dipilih · Total Rp {total.toLocaleString('id-ID')}</p>
                                        </fieldset>
                                    );
                                })()}

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('billing.amountIdr')}</label>
                                    <input
                                        type="text"
                                        value={formData.amount ? `Rp ${Number(formData.amount).toLocaleString('id-ID')}` : ''}
                                        readOnly
                                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white cursor-not-allowed"
                                        placeholder="Otomatis dari tagihan"
                                    />
                                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                        Nominal otomatis sesuai tagihan{formData.month !== undefined && formData.year ? ` periode ${formData.month + 1}/${formData.year}` : ''} dan tidak bisa diubah.
                                    </p>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('billing.notes')}</label>
                                    <textarea
                                        value={formData.notes}
                                        onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                                        rows="3"
                                        placeholder={t('billing.optionalNotes')}
                                    />
                                </div>
                                <div className="flex justify-end gap-3 pt-4">
                                    <button
                                        type="button"
                                        onClick={() => setShowModal(false)}
                                        className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
                                    >
                                        {t('common.cancel')}
                                    </button>
                                    <button
                                        type="submit"
                                        className="px-4 py-2 bg-accent text-white rounded-lg hover:opacity-90"
                                    >
                                        {t('billing.savePayment')}
                                    </button>
                                </div>
                            </form>
                        )}
                    </motion.div>
                </div>
            )
        }

        </>
    );
}
