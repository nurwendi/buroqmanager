import { createHash, timingSafeEqual } from 'crypto';

/**
 * Validasi secret cron secara constant-time.
 * Disarankan mengirim lewat header `x-cron-secret` (query `?key=` ikut tercatat di log akses).
 */
export function hasValidCronSecret(request) {
    const expected = process.env.CRON_SECRET;
    if (!expected) return false;

    const { searchParams } = new URL(request.url);
    const provided =
        request.headers.get('x-cron-secret') ||
        request.headers.get('authorization')?.replace('Bearer ', '') ||
        searchParams.get('key') ||
        '';
    if (!provided) return false;

    const a = createHash('sha256').update(String(provided)).digest();
    const b = createHash('sha256').update(String(expected)).digest();
    return timingSafeEqual(a, b);
}
