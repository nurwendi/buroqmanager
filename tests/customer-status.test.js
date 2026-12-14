import { describe, it, expect } from 'vitest';
import { summarizePppoeStatus, summarizeUserRows } from '@/lib/customer-status';

const r = (secrets, active, online = true) => ({ data: { online, secrets: secrets.map((name) => ({ name })), active: active.map((name) => ({ name })) } });

describe('status pelanggan (satu rumus)', () => {
    it('online + offline selalu = total', () => {
        const s = summarizePppoeStatus([r(['a', 'b', 'c'], ['a'])]);
        expect(s).toMatchObject({ total: 3, online: 1, offline: 2 });
    });
    it('router duplikat / akun di dua router dihitung sekali', () => {
        const s = summarizePppoeStatus([r(['a', 'B'], ['b']), r(['A', 'b'], [])]);
        expect(s).toMatchObject({ total: 2, online: 1, offline: 1 });
    });
    it('router tidak terjangkau diabaikan, cakupan staf dihormati', () => {
        const s = summarizePppoeStatus([r(['a', 'b'], ['a']), r(['x'], ['x'], false)], new Set(['a']));
        expect(s).toMatchObject({ total: 1, online: 1, offline: 0, reachableRouters: 1 });
    });
    it('baris halaman PPPoE memakai rumus yang sama', () => {
        expect(summarizeUserRows([{ name: 'a', _active: true }, { name: 'A' }, { name: 'b' }, { _isError: true, name: 'r1' }]))
            .toEqual({ total: 2, online: 1, offline: 1 });
    });
});
