import { describe, it, expect, beforeAll } from 'vitest';

beforeAll(() => { process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-yang-cukup-panjang-123'; });

describe('gambar chat privat', async () => {
    const m = await import('@/lib/chat-media');
    it('tanda tangan valid hanya untuk nama file yang sama', () => {
        const sig = m.signChatImage('a.png');
        expect(m.verifyChatImage('a.png', sig)).toBe(true);
        expect(m.verifyChatImage('b.png', sig)).toBe(false);
        expect(m.verifyChatImage('a.png', 'x')).toBe(false);
        expect(m.verifyChatImage('a.png', null)).toBe(false);
    });
    it('URL lama diubah ke URL bertanda tangan', () => {
        expect(m.normalizeChatImageUrl('/uploads/chat/123-abc.jpg')).toMatch(/^\/api\/chat\/image\/123-abc\.jpg\?sig=/);
        expect(m.normalizeChatImageUrl('https://contoh.com/x.png')).toBe('https://contoh.com/x.png');
    });
    it('menolak nama file berbahaya', () => {
        expect(m.isSafeChatFilename('../.env')).toBe(false);
        expect(m.isSafeChatFilename('x.html')).toBe(false);
        expect(m.isSafeChatFilename(m.newChatFilename('.webp'))).toBe(true);
    });
});
