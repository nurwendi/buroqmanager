import { describe, it, expect, vi, beforeEach } from 'vitest';
import bcrypt from 'bcryptjs';
import { makeDb, jsonRequest } from './helpers';

const h = vi.hoisted(() => ({ db: null, store: new Map() }));
vi.mock('@/lib/db', () => ({ default: new Proxy({}, { get: (_, k) => h.db[k] }) }));
vi.mock('@/lib/auth', () => ({ verifyPassword: async () => false }));
vi.mock('@/lib/rate-limit', () => ({
    rlGet: async (k) => h.store.get(k), rlSet: async (k, v) => { h.store.set(k, v); }, rlDelete: async (k) => { h.store.delete(k); },
}));

const { POST } = await import('@/app/api/auth/login/route.js');
const login = (username, password, ip = '1.1.1.1') => POST(jsonRequest('http://x', { username, password }, { 'x-real-ip': ip }));

let buroqHash;
beforeEach(async () => {
    h.db = makeDb(); h.store = new Map();
    buroqHash = buroqHash || await bcrypt.hash('buroq', 4);
    h.db.registration.findFirst.mockResolvedValue(null);
    h.db.user.findMany.mockResolvedValue([]);
});

const newCustomer = (over = {}) => ({
    id: 'c1', customerId: 'C001', username: 'budi', name: 'budi', phone: '', address: '', ownerId: 'own1',
    password: buroqHash, activationCode: 'K7MP-Q4XZ', activationCodeExpiresAt: new Date(Date.now() + 60_000), ...over,
});

describe('login pelanggan', () => {
    it('akun belum aktif: "buroq" DITOLAK', async () => {
        h.db.customer.findFirst.mockResolvedValue(newCustomer());
        expect((await login('C001', 'buroq')).status).toBe(401);
    });

    it('akun belum aktif: kode aktivasi diterima -> lanjut ke form aktivasi', async () => {
        h.db.customer.findFirst.mockResolvedValue(newCustomer());
        const res = await login('C001', 'k7mp-q4xz');
        const body = await res.json();
        expect(body.needsActivation).toBe(true);
        expect(body.activationToken).toBeTruthy();
    });

    it('kode aktivasi kedaluwarsa ditolak', async () => {
        h.db.customer.findFirst.mockResolvedValue(newCustomer({ activationCodeExpiresAt: new Date(Date.now() - 1) }));
        expect((await login('C001', 'K7MP-Q4XZ')).status).toBe(401);
    });

    it('akun aktif: password benar dapat token sesi berisi sidik jari password', async () => {
        const hash = await bcrypt.hash('rahasia123', 4);
        h.db.customer.findFirst.mockResolvedValue(newCustomer({ password: hash, name: 'Budi', phone: '0812', address: 'Jl. A', agentId: 'a1' }));
        const body = await (await login('C001', 'rahasia123')).json();
        expect(body.success).toBe(true);
        const payload = JSON.parse(Buffer.from(body.token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
        expect(payload.pv).toHaveLength(16);
        expect(body.user._passwordFingerprint).toBeUndefined();
    });

    it('rate limit: percobaan ke-6 untuk akun yang sama diblokir', async () => {
        h.db.customer.findFirst.mockResolvedValue(null);
        for (let i = 0; i < 5; i++) expect((await login('C001', 'salah')).status).toBe(401);
        expect((await login('C001', 'salah')).status).toBe(429);
    });
});
