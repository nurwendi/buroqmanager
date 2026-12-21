/** Aturan harga tagihan bulanan (tanpa ketergantungan DB, dipakai juga oleh skrip). */
// Batas wajar tagihan bulanan. Angka di luar rentang ini (mis. NIK, ID pelanggan, no. HP di komentar) diabaikan.
export const MIN_MONTHLY_PRICE = 5000;
export const MAX_MONTHLY_PRICE = 5000000;

const inRange = (n) => Number.isFinite(n) && n >= MIN_MONTHLY_PRICE && n <= MAX_MONTHLY_PRICE;

/** Harga dari teks komentar. Jika requireMarker, harus ada penanda (Rp/IDR/harga/tarif) tepat sebelum angka. */
export function parsePriceFromComment(comment, requireMarker = false) {
    if (!comment) return 0;
    const re = requireMarker
        ? /(?:Rp\.?|IDR|harga|tarif|price|rate)\s*:?\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?!\d)/i
        : /(?:Rp\.?|IDR|harga|tarif|price|rate)?\s*:?\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?!\d)/i;
    const m = String(comment).match(re);
    if (!m) return 0;
    const n = parseInt(m[1].replace(/[.,]/g, ''), 10);
    return inRange(n) ? n : 0;
}

/**
 * Harga paket dari komentar profil Mikrotik.
 * Utama: format "price:100000" yang ditulis halaman Paket PPPoE (web & aplikasi).
 * Cadangan: angka lain di komentar profil (format lama, mis. "100000" / "Rp 100.000").
 */
export function profilePriceFromComment(comment) {
    if (!comment) return 0;
    const m = String(comment).match(/price\s*:\s*(\d+)/i);
    if (m) { const n = parseInt(m[1], 10); return inRange(n) ? n : 0; }
    return parsePriceFromComment(comment, false);
}

/**
 * Harga bulanan pelanggan = harga paket (profil PPPoE) pelanggan.
 * Komentar secret pelanggan TIDAK dipakai (sering berisi NIK/ID/no. HP).
 * Tanpa harga -> 0 (tagihan tidak dibuat).
 */
export function resolveMonthlyPrice({ customer, secret, profilePriceMap = {} }) {
    const mkProfile = secret?.profile || customer?.profile?.name;
    if (mkProfile && inRange(profilePriceMap[mkProfile])) return { amount: profilePriceMap[mkProfile], profileName: mkProfile };
    if (customer?.profile && inRange(customer.profile.price)) return { amount: customer.profile.price, profileName: customer.profile.name };
    return { amount: 0, profileName: mkProfile || 'None' };
}

