'use client';

import { toast } from 'sonner';

/**
 * Notifikasi & konfirmasi seragam untuk seluruh web (pengganti alert()/confirm() bawaan browser).
 *
 *   notify('Data tersimpan')                 -> toast, jenis ditebak dari isi pesan
 *   notify('Gagal menyimpan', 'error')       -> jenis eksplisit: success | error | warning | info
 *   if (!(await confirmDialog('Hapus data?'))) return;
 *   await confirmDialog('Hapus?', { danger: true, confirmText: 'Hapus' })
 */

const ERROR_WORDS = /(gagal|error|failed|tidak (bisa|dapat|valid|ditemukan)|invalid|ditolak|denied|forbidden|unauthorized|wajib|harus|peringatan|warning)/i;
const SUCCESS_WORDS = /(berhasil|sukses|success|tersimpan|saved|updated|deleted|terhapus|diperbarui|disetujui|approved|selesai|done)/i;

export function notify(message, type) {
    const text = message === undefined || message === null ? '' : String(message);
    const kind = type || (ERROR_WORDS.test(text) ? 'error' : SUCCESS_WORDS.test(text) ? 'success' : 'info');
    // Pesan panjang/multi-baris tampil lebih lama agar sempat dibaca
    const duration = Math.min(12000, 3500 + text.length * 40);
    const opts = { duration };
    if (kind === 'error') return toast.error(text, opts);
    if (kind === 'success') return toast.success(text, opts);
    if (kind === 'warning') return toast.warning(text, opts);
    return toast(text, opts);
}

const DANGER_WORDS = /(hapus|delete|remove|reset|blokir|isolir|putus|disconnect|reject|tolak|batalkan|cancel|drop|restore)/i;

export function confirmDialog(message, options = {}) {
    const text = String(message ?? '');
    return new Promise((resolve) => {
        if (typeof window === 'undefined') return resolve(false);
        window.dispatchEvent(new CustomEvent('app:confirm', {
            detail: {
                message: text,
                title: options.title,
                confirmText: options.confirmText,
                cancelText: options.cancelText,
                danger: options.danger ?? DANGER_WORDS.test(text),
                resolve,
            },
        }));
    });
}
