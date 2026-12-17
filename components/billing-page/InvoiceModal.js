'use client';

import Link from 'next/link';
import { Calendar, DollarSign, MessageCircle, Printer, X } from 'lucide-react';
import { confirmDialog, notify } from '@/lib/notify';
import { motion } from '@/lib/motion';

/** Dipisah dari app/billing/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function InvoiceModal({ customersData, fetchData, formData, formatCurrency, formatDate, getWhatsAppFormattedUrl, invoiceSettings, loading, printFormat, selectedInvoice, setFormData, setPrintFormat, setShowInvoiceModal, setShowModal, showInvoiceModal, t, userRole }) {
    return (
        <>
        {/* Invoice Modal */}
        {
            showInvoiceModal && selectedInvoice && (
                <div className="fixed inset-0 z-50 overflow-y-auto popup-overlay print:p-0 print:bg-white print:static print:block">
                    <div className="flex min-h-full items-center justify-center p-4 text-center sm:p-0">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className={`popup-panel w-full max-w-2xl print:shadow-none print:w-full print:max-w-none print:rounded-none print:!bg-white print:!text-black ${printFormat === 'thermal' ? 'max-w-[350px] mx-auto print:max-w-[80mm] print:mx-0' : 'p-8'}`}
                        >
                            {/* Print Controls */}
                            <div className="flex justify-between items-center mb-6 print:hidden p-6 pb-0">
                                <h2 className="text-xl font-bold text-gray-800 dark:text-gray-200">{t('billing.invoicePreview')}</h2>
                                <div className="flex bg-gray-100 dark:bg-gray-700 rounded-lg p-1">
                                    <button
                                        onClick={() => setPrintFormat('a4')}
                                        className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${printFormat === 'a4' ? 'bg-white dark:bg-gray-600 shadow text-blue-600 dark:text-blue-300' : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'}`}
                                    >
                                        A4
                                    </button>
                                    <button
                                        onClick={() => setPrintFormat('thermal')}
                                        className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${printFormat === 'thermal' ? 'bg-white dark:bg-gray-600 shadow text-blue-600 dark:text-blue-300' : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'}`}
                                    >
                                        {t('billing.thermalMini')}
                                    </button>
                                </div>
                            </div>

                            {/* Invoice Content */}
                            <div className={`print:p-0 ${printFormat === 'thermal' ? 'p-6 text-sm' : ''}`}>
                                {/* Header */}
                                <div className={`flex ${printFormat === 'thermal' ? 'flex-col text-center' : 'justify-between items-start'} mb-8 border-b border-gray-200 dark:border-gray-700 pb-6`}>
                                    <div className={`flex ${printFormat === 'thermal' ? 'flex-col justify-center' : 'items-center gap-4'}`}>
                                        <div>
                                            <h2 className={`${printFormat === 'thermal' ? 'text-xl' : 'text-3xl'} font-bold text-gray-900 dark:text-white`}>{t('billing.invoice').toUpperCase()}</h2>
                                            <p className="text-gray-500 dark:text-gray-400">#{selectedInvoice.invoiceNumber || selectedInvoice.id}</p>
                                        </div>
                                    </div>
                                    <div className={`${printFormat === 'thermal' ? 'mt-4 text-center' : 'text-right'}`}>
                                        {invoiceSettings.logoUrl && (
                                            <div className={`flex ${printFormat === 'thermal' ? 'justify-center' : 'justify-end'} mb-3`}>
                                                <img loading="lazy" decoding="async" src={invoiceSettings.logoUrl} alt="Company Logo" className="h-16 object-contain" />
                                            </div>
                                        )}
                                        <h3 className="font-bold text-xl text-gray-800 dark:text-gray-200">{invoiceSettings.companyName}</h3>
                                        <p className="text-sm text-gray-500 dark:text-gray-400 whitespace-pre-line">{invoiceSettings.companyAddress}</p>
                                        {invoiceSettings.companyContact && <p className="text-sm text-gray-500 dark:text-gray-400">{invoiceSettings.companyContact}</p>}
                                    </div>
                                </div>

                                {/* Details */}
                                <div className={`${printFormat === 'thermal' ? 'space-y-4' : 'grid grid-cols-2 gap-8'} mb-8`}>
                                    <div className={printFormat === 'thermal' ? 'text-center' : ''}>
                                        <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">{t('billing.billTo')}</p>
                                        <p className="text-lg font-bold text-gray-900 dark:text-white">
                                            {customersData[selectedInvoice.username]?.name || selectedInvoice.username}
                                        </p>
                                        {customersData[selectedInvoice.username]?.address && (
                                            <p className="text-sm text-gray-600 dark:text-gray-300 mt-1 whitespace-pre-line">{customersData[selectedInvoice.username].address}</p>
                                        )}
                                        {customersData[selectedInvoice.username]?.phone && (
                                            <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">{customersData[selectedInvoice.username].phone}</p>
                                        )}

                                    </div>
                                    <div className={printFormat === 'thermal' ? 'text-center' : 'text-right'}>
                                        <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">{t('common.date')}:</p>
                                        <p className="text-gray-900 dark:text-gray-300">{formatDate(selectedInvoice.date)}</p>
                                        <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-2 mb-1">{t('common.status')}:</p>
                                        <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${selectedInvoice.status === 'completed' ? 'bg-green-100 text-green-800 print:bg-transparent print:text-black print:border print:border-black' :
                                            selectedInvoice.status === 'postponed' ? 'bg-orange-100 text-orange-800 print:bg-transparent print:text-black print:border print:border-black' :
                                                selectedInvoice.status === 'merged' ? 'bg-gray-100 text-gray-500 print:bg-transparent print:text-black print:border print:border-black' :
                                                    'bg-red-100 text-red-800 print:bg-transparent print:text-black print:border print:border-black'
                                            }`}>
                                            {selectedInvoice.status === 'completed' ? t('billing.paid').toUpperCase() :
                                                selectedInvoice.status === 'postponed' ? t('billing.postponed').toUpperCase() :
                                                    selectedInvoice.status === 'merged' ? t('billing.merged').toUpperCase() :
                                                        t('billing.unpaid').toUpperCase()}
                                        </span>
                                    </div>
                                </div>

                                {/* Items */}
                                <div className={`${printFormat === 'thermal' ? 'border-t border-b border-dashed py-4' : 'bg-gray-50 dark:bg-gray-700/50 rounded-lg p-6 print:bg-transparent print:border print:border-gray-200'} mb-8`}>
                                    <div className="flex justify-between items-center mb-4">
                                        <span className="text-gray-600 dark:text-gray-400">{t('billing.description')}</span>
                                        <span className="text-gray-600 dark:text-gray-400 font-medium">{t('billing.amount')}</span>
                                    </div>
                                    <div className="flex justify-between items-center py-4 border-t border-gray-200 dark:border-gray-750">
                                        <span className="text-gray-900 dark:text-gray-200 font-medium">{t('billing.internetService')}</span>
                                        <span className="text-gray-900 dark:text-white font-bold">{formatCurrency(selectedInvoice.amount)}</span>
                                    </div>
                                    <div className="flex justify-between items-center pt-4 border-t border-gray-200 dark:border-gray-750">
                                        <span className="text-lg font-bold text-gray-900 dark:text-white">{t('common.total')}</span>
                                        <span className="text-lg font-bold text-blue-600 dark:text-blue-400 print:text-black">{formatCurrency(selectedInvoice.amount)}</span>
                                    </div>
                                </div>

                                {/* Footer */}
                                {invoiceSettings.invoiceFooter && (
                                    <div className="text-center text-sm text-gray-500 dark:text-gray-400 mt-8 pt-4 border-t border-gray-100 dark:border-gray-700">
                                        <p>{invoiceSettings.invoiceFooter}</p>
                                    </div>
                                )}
                            </div>



                            {/* Actions */}
                            <div className={`flex ${printFormat === 'thermal' ? 'flex-col gap-2 pb-24' : 'flex-col md:flex-row flex-wrap justify-center w-full gap-3'} print:hidden p-6 pt-0`}>

                                <Link href={`/billing/summary?username=${encodeURIComponent(selectedInvoice?.username || '')}`} className={`px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center justify-center gap-2 ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}>
                                    Ringkasan Tagihan
                                </Link>
                                <button
                                    onClick={() => window.print()}
                                    className={`px-4 py-2 bg-accent text-white rounded-lg hover:opacity-90 flex items-center justify-center gap-2 ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}
                                >
                                    <Printer size={18} /> {t('billing.printInvoiceBtn')}
                                </button>
                                {selectedInvoice.status !== 'completed' && selectedInvoice.status !== 'paid' && (
                                    <>
                                        <button
                                            onClick={() => {
                                                setFormData({
                                                    ...formData,
                                                    username: selectedInvoice.username,
                                                    amount: selectedInvoice.amount,
                                                    month: selectedInvoice.month,
                                                    year: selectedInvoice.year,
                                                    method: 'cash',
                                                    notes: selectedInvoice.notes || ''
                                                });

                                                setShowInvoiceModal(false);
                                                setShowModal(true);
                                            }}
                                            className={`px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center justify-center gap-2 ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}
                                        >
                                            <DollarSign size={18} /> {t('billing.payNow')}
                                        </button>
                                        {selectedInvoice.status === 'postponed' ? (
                                            <button
                                                onClick={async () => {
                                                    if (!await confirmDialog('Batalkan tunda bayar dan kembalikan ke status Belum Bayar?')) return;
                                                    try {
                                                        const res = await fetch(`/api/billing/payments/${selectedInvoice.id}`, {
                                                            method: 'PUT',
                                                            headers: { 'Content-Type': 'application/json' },
                                                            body: JSON.stringify({ status: 'pending' }),
                                                        });
                                                        const data = await res.json();
                                                        if (res.ok) {
                                                            notify('Status tunda bayar dibatalkan.');
                                                            setShowInvoiceModal(false);
                                                            fetchData();
                                                        } else {
                                                            notify((data.error || 'Gagal membatalkan tunda bayar'));
                                                        }
                                                    } catch (error) {
                                                        notify('Error: ' + error.message);
                                                    }
                                                }}
                                                className={`px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 flex items-center justify-center gap-2 ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}
                                            >
                                                <Calendar size={18} /> Batalkan Tunda
                                            </button>
                                        ) : (
                                            <button
                                                onClick={async () => {
                                                    if (!await confirmDialog(t('billing.postponeConfirm') || 'Tunda pembayaran tagihan ini agar tidak terisolir otomatis?')) return;
                                                    try {
                                                        const res = await fetch(`/api/billing/payments/${selectedInvoice.id}`, {
                                                            method: 'PUT',
                                                            headers: { 'Content-Type': 'application/json' },
                                                            body: JSON.stringify({ status: 'postponed' }),
                                                        });
                                                        const data = await res.json();
                                                        if (res.ok) {
                                                            notify(t('billing.postponeSuccess'));
                                                            setShowInvoiceModal(false);
                                                            fetchData();
                                                        } else {
                                                            notify(t('billing.postponeError') + ': ' + (data.error || 'Unknown error'));
                                                        }
                                                    } catch (error) {
                                                        console.error('Failed to postpone payment', error);
                                                        notify('Error: ' + error.message);
                                                    }
                                                }}
                                                className={`px-4 py-2 bg-orange-500 text-white rounded-lg hover:bg-orange-600 flex items-center justify-center gap-2 ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}
                                            >
                                                <Calendar size={18} /> {t('billing.postponePay')}
                                            </button>
                                        )}
                                    </>
                                )}
                                {selectedInvoice.status === 'completed' && (
                                    <>
                                        <a
                                            href={getWhatsAppFormattedUrl(selectedInvoice).url || '#'}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(e) => {
                                                const res = getWhatsAppFormattedUrl(selectedInvoice);
                                                if (res.error) {
                                                    e.preventDefault();
                                                    notify(res.error);
                                                }
                                            }}
                                            className={`px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 flex items-center justify-center gap-2 cursor-pointer ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}
                                        >
                                            <MessageCircle size={18} /> {t('billing.sendWhatsApp')}
                                        </a>
                                        {(userRole === 'admin' || userRole === 'superadmin') && (
                                            <button
                                                onClick={async () => {
                                                    if (!await confirmDialog('Batalkan status LUNAS pada tagihan ini dan kembalikan ke Belum Bayar (pending)? Komisi terkait juga akan dihapus.')) return;
                                                    try {
                                                        const res = await fetch('/api/billing/payments', {
                                                            method: 'PATCH',
                                                            headers: { 'Content-Type': 'application/json' },
                                                            body: JSON.stringify({ ids: [selectedInvoice.id], status: 'pending', revertPaid: true }),
                                                        });
                                                        const data = await res.json();
                                                        if (res.ok) {
                                                            notify('Status tagihan dikembalikan ke Belum Bayar.');
                                                            setShowInvoiceModal(false);
                                                            fetchData();
                                                        } else {
                                                            notify(data.error || 'Gagal membatalkan status lunas.');
                                                        }
                                                    } catch (error) {
                                                        notify('Error: ' + error.message);
                                                    }
                                                }}
                                                className={`px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 flex items-center justify-center gap-2 ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}
                                            >
                                                Batalkan Lunas
                                            </button>
                                        )}
                                    </>
                                )}
                                <button
                                    onClick={() => setShowInvoiceModal(false)}
                                    className={`px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors flex items-center justify-center gap-2 ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}
                                >
                                    <X size={18} /> {t('billing.close')}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                </div >
            )
        }

        </>
    );
}
