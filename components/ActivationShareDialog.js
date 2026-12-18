'use client';

import { useState } from 'react';
import { Copy, Check, MessageCircle, KeyRound, X } from 'lucide-react';

/** Pesan untuk pelanggan berisi ID & kode aktivasi + cara memakainya (sama dengan aplikasi). */
export function activationMessage(a) {
    return [
        `Halo ${a.name || 'Pelanggan'},`,
        '',
        'Berikut data untuk masuk ke aplikasi Buroq Portal:',
        `ID Pelanggan: ${a.customerId}`,
        `Kode Aktivasi: ${a.code}`,
        ...(a.expiresText ? [`Berlaku sampai: ${a.expiresText}`] : []),
        '',
        'Cara memakai: buka aplikasi Buroq Portal, masukkan ID Pelanggan, lalu Kode Aktivasi sebagai password, kemudian buat password baru.',
        'Jangan bagikan kode ini kepada orang lain.',
    ].join('\n');
}

const toWa = (phone) => {
    const raw = String(phone || '').replace(/[^0-9]/g, '');
    if (!raw) return '';
    return raw.startsWith('0') ? `62${raw.slice(1)}` : raw;
};

/** Jendela setelah kode aktivasi dibuat: salin atau kirim lewat WhatsApp. */
export default function ActivationShareDialog({ data, onClose }) {
    const [copied, setCopied] = useState('');
    if (!data) return null;
    const text = activationMessage(data);
    const wa = toWa(data.phone);
    const waUrl = `https://wa.me/${wa}?text=${encodeURIComponent(text)}`;

    const copy = async (value, what) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopied(what);
            setTimeout(() => setCopied(''), 1800);
        } catch {
            setCopied('');
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 popup-overlay" role="dialog" aria-modal="true" aria-labelledby="act-title">
            <div className="popup-panel w-full max-w-md p-6">
                <div className="flex items-center gap-2 mb-1">
                    <KeyRound size={20} className="text-brand-600 dark:text-brand-300" />
                    <h2 id="act-title" className="flex-1 text-lg font-bold text-gray-900 dark:text-white">Kode aktivasi dibuat</h2>
                    <button type="button" onClick={onClose} aria-label="Tutup" className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700">
                        <X size={18} />
                    </button>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-300">{data.name}</p>

                <dl className="mt-4 rounded-lg border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-700">
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                        <dt className="text-sm text-gray-600 dark:text-gray-300">ID Pelanggan</dt>
                        <dd className="font-semibold text-gray-900 dark:text-white">{data.customerId}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                        <dt className="text-sm text-gray-600 dark:text-gray-300">Kode Aktivasi</dt>
                        <dd className="flex items-center gap-2">
                            <span className="font-mono text-lg font-bold tracking-widest text-brand-700 dark:text-brand-300">{data.code}</span>
                            <button type="button" onClick={() => copy(data.code, 'code')} aria-label="Salin kode aktivasi" className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700">
                                {copied === 'code' ? <Check size={16} className="text-green-600" /> : <Copy size={16} />}
                            </button>
                        </dd>
                    </div>
                    {data.expiresText && (
                        <div className="flex items-center justify-between gap-3 px-4 py-3">
                            <dt className="text-sm text-gray-600 dark:text-gray-300">Berlaku sampai</dt>
                            <dd className="text-sm font-medium text-gray-900 dark:text-white">{data.expiresText}</dd>
                        </div>
                    )}
                </dl>

                <div className="mt-5 flex flex-col gap-2.5">
                    <a href={waUrl} target="_blank" rel="noopener noreferrer"
                        className="w-full px-4 py-3 rounded-lg bg-green-700 hover:bg-green-800 text-white font-semibold flex items-center justify-center gap-2">
                        <MessageCircle size={18} /> {wa ? `Kirim WhatsApp ke ${data.phone}` : 'Kirim lewat WhatsApp'}
                    </a>
                    <button type="button" onClick={() => copy(text, 'msg')}
                        className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 font-semibold flex items-center justify-center gap-2 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700">
                        {copied === 'msg' ? <Check size={18} className="text-green-600" /> : <Copy size={18} />}
                        {copied === 'msg' ? 'Pesan tersalin' : 'Salin pesan lengkap'}
                    </button>
                </div>
            </div>
        </div>
    );
}
