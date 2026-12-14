import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeDb } from './helpers';
import { signToken, passwordFingerprint } from '@/lib/security';

const h = vi.hoisted(() => ({ db: null }));
vi.mock('@/lib/db', () => ({ default: new Proxy({}, { get: (_, k) => h.db[k] }) }));

const { getUserFromRequest, invalidateUserAuthCache } = await import('@/lib/api-auth');
const reqWith = (token) => ({ headers: new Headers({ authorization: `Bearer ${token}` }), cookies: { get: () => undefined } });

beforeEach(() => { h.db = makeDb(); invalidateUserAuthCache(); });

describe('validasi sesi', () => {
    const dbUser = { id: 'u1', username: 'admin', role: 'admin', ownerId: null, fullName: 'A', isAgent: false, isTechnician: false, prefix: '', passwordHash: 'HASH-A' };

    it('token dengan password terkini diterima', async () => {
        h.db.user.findUnique.mockResolvedValue(dbUser);
        const t = await signToken({ purpose: 'session', id: 'u1', username: 'admin', role: 'admin', pv: passwordFingerprint('HASH-A') });
        expect(await getUserFromRequest(reqWith(t))).toMatchObject({ id: 'u1', role: 'admin' });
    });

    it('password diganti: token lama otomatis ditolak', async () => {
        h.db.user.findUnique.mockResolvedValue({ ...dbUser, passwordHash: 'HASH-BARU' });
        const t = await signToken({ purpose: 'session', id: 'u1', username: 'admin', role: 'admin', pv: passwordFingerprint('HASH-A') });
        expect(await getUserFromRequest(reqWith(t))).toBeNull();
    });

    it('role terbaru diambil dari database (bukan dari token)', async () => {
        h.db.user.findUnique.mockResolvedValue({ ...dbUser, role: 'manager' });
        const t = await signToken({ purpose: 'session', id: 'u1', username: 'admin', role: 'admin', pv: passwordFingerprint('HASH-A') });
        expect((await getUserFromRequest(reqWith(t))).role).toBe('manager');
    });

    it('sales/staff lama otomatis menjadi Teknisi dengan hak gabungan', async () => {
        for (const legacy of ['staff', 'agent']) {
            h.db.user.findUnique.mockResolvedValue({ ...dbUser, role: legacy, isAgent: false, isTechnician: false });
            const t = await signToken({ purpose: 'session', id: 'u1', username: 'admin', role: legacy, pv: passwordFingerprint('HASH-A') });
            const u = await getUserFromRequest(reqWith(t));
            expect(u.role).toBe('technician');
            expect(u.isAgent && u.isTechnician).toBe(true);
        }
    });

    it('akun dihapus: token ditolak', async () => {
        h.db.user.findUnique.mockResolvedValue(null);
        const t = await signToken({ purpose: 'session', id: 'u1', username: 'admin', role: 'admin' });
        expect(await getUserFromRequest(reqWith(t))).toBeNull();
    });

    it('database error: akses DITOLAK (fail-closed)', async () => {
        h.db.user.findUnique.mockRejectedValue(new Error('db down'));
        const t = await signToken({ purpose: 'session', id: 'u1', username: 'admin', role: 'admin' });
        expect(await getUserFromRequest(reqWith(t))).toBeNull();
    });

    it('token aktivasi tidak bisa dipakai sebagai sesi', async () => {
        const t = await signToken({ purpose: 'customer_activation', customerId: 'c1', username: 'budi' });
        expect(await getUserFromRequest(reqWith(t))).toBeNull();
    });
});
