import { describe, it, expect } from 'vitest';
import {
    signToken, verifyToken, isValidSessionPayload, passwordFingerprint,
    encryptSecret, decryptSecret, createWebhookSignature, verifyWebhookSignature,
} from '@/lib/security';

describe('token sesi', () => {
    it('token valid bisa diverifikasi dan isinya utuh', async () => {
        const t = await signToken({ purpose: 'session', id: 'u1', username: 'a', role: 'admin' });
        const p = await verifyToken(t);
        expect(p).toMatchObject({ id: 'u1', role: 'admin', purpose: 'session' });
    });

    it('token yang diubah isinya ditolak (mis. role dinaikkan)', async () => {
        const t = await signToken({ purpose: 'session', id: 'u1', username: 'a', role: 'staff' });
        const [data, sig] = t.split('.');
        const json = JSON.parse(Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
        json.role = 'superadmin';
        const forged = Buffer.from(JSON.stringify(json)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        expect(await verifyToken(`${forged}.${sig}`)).toBeNull();
    });

    it('token kedaluwarsa ditolak', async () => {
        const t = await signToken({ purpose: 'session', id: 'u1', role: 'admin' }, -1000);
        expect(await verifyToken(t)).toBeNull();
    });

    it('token aktivasi tidak bisa dipakai sebagai sesi', () => {
        expect(isValidSessionPayload({ purpose: 'customer_activation', id: 'c1', role: 'customer' })).toBe(false);
        expect(isValidSessionPayload({ purpose: 'session', id: 'c1', role: 'customer' })).toBe(true);
        expect(isValidSessionPayload({ purpose: 'session', id: 'c1', role: 'hacker' })).toBe(false);
    });

    it('sidik jari password berubah jika hash berubah', () => {
        expect(passwordFingerprint('$2a$10$abc')).toBe(passwordFingerprint('$2a$10$abc'));
        expect(passwordFingerprint('$2a$10$abc')).not.toBe(passwordFingerprint('$2a$10$abd'));
        expect(passwordFingerprint('$2a$10$abc')).toHaveLength(16);
    });
});

describe('enkripsi secret gateway', () => {
    it('enkripsi bolak-balik & nilai lama (plaintext) tetap terbaca', () => {
        const enc = encryptSecret('SB-Mid-server-123');
        expect(enc.startsWith('enc:v1:')).toBe(true);
        expect(decryptSecret(enc)).toBe('SB-Mid-server-123');
        expect(decryptSecret('plain-lama')).toBe('plain-lama');
    });

    it('ciphertext yang dirusak menghasilkan string kosong', () => {
        const enc = encryptSecret('rahasia');
        expect(decryptSecret(enc.slice(0, -3) + 'AAA')).toBe('');
    });
});

describe('signature webhook ppp-notify', () => {
    it('signature per owner valid & tidak bisa dipakai owner lain', () => {
        const sig = createWebhookSignature('budi');
        expect(verifyWebhookSignature('budi', sig)).toBe(true);
        expect(verifyWebhookSignature('BUDI ', sig)).toBe(true);
        expect(verifyWebhookSignature('ani', sig)).toBe(false);
        expect(verifyWebhookSignature('budi', 'x'.repeat(32))).toBe(false);
    });
});
