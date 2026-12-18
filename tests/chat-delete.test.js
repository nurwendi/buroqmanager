import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ db: null, user: null }));
vi.mock('@/lib/db', () => ({ default: new Proxy({}, { get: (_, k) => h.db[k] }) }));
vi.mock('@/lib/api-auth', () => ({ getUserFromRequest: async () => h.user, unauthorizedResponse: () => new Response('', { status: 401 }) }));

const { DELETE } = await import('@/app/api/chat/rooms/[id]/messages/route.js');

const del = (roomId = 'r1') => DELETE(new Request(`http://x/api/chat/rooms/${roomId}/messages?messageId=m1`, { method: 'DELETE' }), { params: Promise.resolve({ id: roomId }) });

function setup(room, senderId = 'pengirim') {
    h.db = {
        chatMessage: { findUnique: vi.fn().mockResolvedValue({ id: 'm1', roomId: 'r1', senderId }), delete: vi.fn().mockResolvedValue({}) },
        chatRoom: { findUnique: vi.fn().mockResolvedValue(room) },
    };
}

describe('hapus pesan chat', () => {
    beforeEach(() => { h.user = null; });

    it('pengirim selalu boleh menghapus pesannya sendiri', async () => {
        setup({ isGroup: false, ownerId: null });
        h.user = { id: 'pengirim', role: 'technician' };
        expect((await del()).status).toBe(200);
    });

    it('chat pribadi: admin/superadmin tidak boleh menghapus pesan orang lain', async () => {
        for (const role of ['admin', 'superadmin']) {
            setup({ isGroup: false, ownerId: null });
            h.user = { id: 'lain', role };
            expect((await del()).status).toBe(403);
            expect(h.db.chatMessage.delete).not.toHaveBeenCalled();
        }
    });

    it('grup besar: hanya superadmin (selain pengirim)', async () => {
        setup({ isGroup: true, ownerId: null });
        h.user = { id: 'adm1', role: 'admin' };
        expect((await del()).status).toBe(403);
        setup({ isGroup: true, ownerId: null });
        h.user = { id: 'sa', role: 'superadmin' };
        expect((await del()).status).toBe(200);
    });

    it('grup kecil: hanya admin pemilik grup (selain pengirim)', async () => {
        setup({ isGroup: true, ownerId: 'adm1' });
        h.user = { id: 'adm2', role: 'admin' };
        expect((await del()).status).toBe(403);
        setup({ isGroup: true, ownerId: 'adm1' });
        h.user = { id: 'sa', role: 'superadmin' };
        expect((await del()).status).toBe(403);
        setup({ isGroup: true, ownerId: 'adm1' });
        h.user = { id: 'adm1', role: 'admin' };
        expect((await del()).status).toBe(200);
    });
});
