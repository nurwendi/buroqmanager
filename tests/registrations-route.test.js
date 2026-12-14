import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeDb, jsonRequest } from './helpers';

const h = vi.hoisted(() => ({ db: null, user: null, calls: [] }));
vi.mock('@/lib/db', () => ({ default: new Proxy({}, { get: (_, k) => h.db[k] }) }));
vi.mock('@/lib/api-auth', () => ({ getUserFromRequest: async () => h.user }));
vi.mock('@/lib/mikrotik', () => ({ getMikrotikClient: vi.fn() }));
vi.mock('@/lib/notifications-db', () => ({ sendNotification: vi.fn() }));
const ok = (name) => async (ctx) => { h.calls.push([name, ctx]); return new Response(JSON.stringify({ ok: name }), { status: 200 }); };
vi.mock('@/lib/registrations/approve-register', () => ({ approveRegister: (c) => ok('register')(c) }));
vi.mock('@/lib/registrations/approve-edit', () => ({ approveEdit: (c) => ok('edit')(c) }));
vi.mock('@/lib/registrations/approve-activation', () => ({ approveActivation: (c) => ok('activation')(c) }));
vi.mock('@/lib/registrations/approve-delete', () => ({ approveDelete: async () => { throw new Error('router mati'); } }));

const { POST } = await import('@/app/api/registrations/route.js');
const reg = (type, extra = {}) => ({ id: 'r1', username: 'req-1', status: 'pending', type, ownerId: 'own', ...extra });

beforeEach(() => {
    h.db = makeDb();
    h.calls = [];
    h.user = { id: 'own', role: 'admin', username: 'admin' };
});

describe('persetujuan pendaftaran', () => {
    for (const type of ['register', 'edit', 'activation']) {
        it(`jenis ${type} diteruskan ke fungsi yang tepat beserta datanya`, async () => {
            h.db.registration.findFirst.mockResolvedValue(reg(type));
            const res = await POST(jsonRequest('http://x', { username: 'req-1', action: 'approve' }));
            expect(res.status).toBe(200);
            expect(h.calls[0][0]).toBe(type);
            expect(h.calls[0][1].registration.id).toBe('r1');
            expect(h.calls[0][1].user.id).toBe('own');
        });
    }

    it('error dari dalam cabang tetap ditangani (500, bukan crash)', async () => {
        h.db.registration.findFirst.mockResolvedValue(reg('delete'));
        const res = await POST(jsonRequest('http://x', { username: 'req-1', action: 'approve' }));
        expect(res.status).toBe(500);
    });

    it('permintaan milik pemilik lain tidak ditemukan', async () => {
        h.db.registration.findFirst.mockResolvedValue(null);
        const res = await POST(jsonRequest('http://x', { username: 'req-1', action: 'approve' }));
        expect(res.status).toBe(404);
        expect(h.db.registration.findFirst.mock.calls[0][0].where.ownerId).toBe('own');
    });

    it('teknisi tidak boleh menyetujui pendaftaran baru, tapi boleh aktivasi pelanggannya', async () => {
        h.user = { id: 't1', role: 'technician', ownerId: 'own' };
        h.db.registration.findFirst.mockResolvedValue(reg('register'));
        expect((await POST(jsonRequest('http://x', { username: 'req-1', action: 'approve' }))).status).toBe(403);
        h.db.registration.findFirst.mockResolvedValue(reg('activation', { technicianId: 't1' }));
        expect((await POST(jsonRequest('http://x', { username: 'req-1', action: 'approve' }))).status).toBe(200);
    });

    it('menolak permintaan menghapusnya', async () => {
        h.db.registration.findFirst.mockResolvedValue(reg('register'));
        h.db.registration.delete.mockResolvedValue({});
        const res = await POST(jsonRequest('http://x', { username: 'req-1', action: 'reject' }));
        expect(res.status).toBe(200);
        expect(h.db.registration.delete).toHaveBeenCalledWith({ where: { id: 'r1' } });
    });
});
