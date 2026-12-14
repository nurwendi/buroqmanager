import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeDb, jsonRequest } from './helpers';

const h = vi.hoisted(() => ({ db: null, user: null, cache: {}, config: { connections: [] }, backups: [] }));
vi.mock('@/lib/db', () => ({ default: new Proxy({}, { get: (_, k) => h.db[k] }) }));
vi.mock('@/lib/api-auth', () => ({ getUserFromRequest: async () => h.user, unauthorizedResponse: () => new Response('', { status: 401 }) }));
vi.mock('@/lib/mikrotik', () => ({ getSharedRouterCache: (id) => h.cache[id] }));
vi.mock('@/lib/config', () => ({ getConfig: async () => h.config }));
vi.mock('@/lib/backup', () => ({ listBackups: async () => h.backups }));

const pushToken = await import('@/app/api/user/push-token/route.js');
const reconcile = await import('@/app/api/customers/reconcile/route.js');
const health = await import('@/app/api/system/health/route.js');

beforeEach(() => {
    h.db = makeDb();
    h.db.$queryRaw = vi.fn().mockResolvedValue([1]);
    h.cache = {};
    h.config = { connections: [] };
    h.backups = [];
});

describe('token push: satu HP = satu akun', () => {
    it('login akun B melepas token dari akun lain', async () => {
        h.user = { id: 'B', role: 'admin' };
        await pushToken.POST(jsonRequest('http://x', { expoPushToken: 'tok-1' }));
        const released = h.db.user.updateMany.mock.calls[0][0];
        expect(released.where).toMatchObject({ expoPushToken: 'tok-1', NOT: { id: 'B' } });
        expect(released.data).toEqual({ expoPushToken: null });
        expect(h.db.user.update.mock.calls[0][0]).toMatchObject({ where: { id: 'B' }, data: { expoPushToken: 'tok-1' } });
    });
    it('logout mengosongkan token tanpa menyentuh akun lain', async () => {
        h.user = { id: 'A', role: 'admin' };
        await pushToken.POST(jsonRequest('http://x', { expoPushToken: null }));
        expect(h.db.user.updateMany).not.toHaveBeenCalled();
        expect(h.db.user.update.mock.calls[0][0].data).toEqual({ expoPushToken: null });
    });
});

describe('cek selisih router vs billing', () => {
    it('menampilkan akun yang hanya ada di salah satu sisi', async () => {
        h.user = { id: 'own', role: 'admin' };
        h.config = { connections: [{ id: 'r1', name: 'R1', ownerId: 'own' }, { id: 'r2', name: 'Lain', ownerId: 'other' }] };
        h.cache = { r1: { secrets: [{ name: 'Budi' }, { name: 'liar' }] }, r2: { secrets: [{ name: 'rahasia-pemilik-lain' }] } };
        h.db.customer.findMany.mockResolvedValue([{ username: 'budi', name: 'Budi' }, { username: 'siti', name: 'Siti' }]);
        const j = await (await reconcile.GET(new Request('http://x'))).json();
        expect(j.routerOnly.map((a) => a.name)).toEqual(['liar']);
        expect(j.billingOnly.map((c) => c.username)).toEqual(['siti']);
        expect(JSON.stringify(j)).not.toContain('rahasia-pemilik-lain');
    });
    it('teknisi tidak boleh', async () => {
        h.user = { id: 't', role: 'technician', ownerId: 'own' };
        expect((await reconcile.GET(new Request('http://x'))).status).toBe(403);
    });
});

describe('kesehatan sistem', () => {
    it('router dianggap bermasalah bila data tidak segar', async () => {
        h.user = { id: 'own', role: 'admin' };
        h.config = { connections: [{ id: 'r1', name: 'Segar', ownerId: 'own' }, { id: 'r2', name: 'Mati', ownerId: 'own' }] };
        h.cache = { r1: { lastOkAt: Date.now(), active: [1, 2] }, r2: { lastOkAt: Date.now() - 10 * 60000, lastError: 'Timeout' } };
        const j = await (await health.GET(new Request('http://x'))).json();
        expect(j.routers).toEqual([
            expect.objectContaining({ name: 'Segar', ok: true, activeSessions: 2 }),
            expect.objectContaining({ name: 'Mati', ok: false, lastError: 'Timeout' }),
        ]);
        expect(j.database.ok).toBe(true);
        expect(j.backup.ok).toBe(false);
    });
});
