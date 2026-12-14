import { describe, it, expect } from 'vitest';
import { isSafeErrorMessage } from '@/lib/http-errors';

describe('pesan error ke pengguna', () => {
    it('menyembunyikan detail database', () => {
        expect(isSafeErrorMessage(Object.assign(new Error('Invalid `prisma.user.findMany()` invocation'), { name: 'PrismaClientValidationError' }))).toBe(false);
        expect(isSafeErrorMessage(new Error('duplicate key value violates unique constraint "User_username_key"'))).toBe(false);
    });
    it('tetap menampilkan error operasional', () => {
        expect(isSafeErrorMessage(new Error('Timed out after 10000ms connecting to router'))).toBe(true);
    });
});
