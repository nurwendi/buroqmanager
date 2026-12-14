import { describe, it, expect } from 'vitest';
import bcrypt from 'bcryptjs';
import { generateActivationCode, isValidActivationCode, isUnactivatedPassword } from '@/lib/activation-code';

describe('kode aktivasi', () => {
    it('format XXXX-XXXX tanpa karakter ambigu (0, O, 1, I, L)', () => {
        for (let i = 0; i < 200; i++) {
            const c = generateActivationCode();
            expect(c).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
        }
    });

    it('kode acak (tidak berulang dalam 1000 percobaan)', () => {
        const set = new Set(Array.from({ length: 1000 }, generateActivationCode));
        expect(set.size).toBe(1000);
    });

    const fresh = (code) => ({ activationCode: code, activationCodeExpiresAt: new Date(Date.now() + 60_000) });

    it('diterima tanpa peduli huruf besar/kecil & tanda "-"', () => {
        expect(isValidActivationCode(fresh('K7MP-Q4XZ'), 'k7mpq4xz')).toBe(true);
        expect(isValidActivationCode(fresh('K7MP-Q4XZ'), ' K7MP-Q4XZ ')).toBe(true);
    });

    it('ditolak jika salah, kosong, atau kedaluwarsa', () => {
        expect(isValidActivationCode(fresh('K7MP-Q4XZ'), 'K7MP-Q4XY')).toBe(false);
        expect(isValidActivationCode(fresh('K7MP-Q4XZ'), '')).toBe(false);
        expect(isValidActivationCode({ activationCode: 'K7MP-Q4XZ', activationCodeExpiresAt: new Date(Date.now() - 1) }, 'K7MP-Q4XZ')).toBe(false);
        expect(isValidActivationCode({ activationCode: null }, 'K7MP-Q4XZ')).toBe(false);
    });

    it('"buroq" tidak pernah dianggap kode aktivasi', () => {
        expect(isValidActivationCode(fresh('K7MP-Q4XZ'), 'buroq')).toBe(false);
    });

    it('akun belum aktif = password kosong atau masih "buroq"', async () => {
        expect(await isUnactivatedPassword('')).toBe(true);
        expect(await isUnactivatedPassword(null)).toBe(true);
        expect(await isUnactivatedPassword('buroq')).toBe(true);
        expect(await isUnactivatedPassword(await bcrypt.hash('buroq', 4))).toBe(true);
        expect(await isUnactivatedPassword(await bcrypt.hash('rahasia123', 4))).toBe(false);
        expect(await isUnactivatedPassword('rahasia123')).toBe(false);
    });
});
