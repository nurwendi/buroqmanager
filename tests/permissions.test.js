import { describe, it, expect } from 'vitest';
import { canAccessPage, ownerScopeId, isManagement, isFieldStaff } from '@/lib/permissions';

describe('hak akses terpusat', () => {
    it('superadmin & admin', () => {
        expect(canAccessPage('superadmin', '/superadmin/users')).toBe(true);
        expect(canAccessPage('admin', '/superadmin')).toBe(false);
        expect(canAccessPage('admin', '/system-users')).toBe(true);
    });
    it('manager melihat laporan & kesehatan, tidak mengelola user', () => {
        expect(canAccessPage('manager', '/reports/financial')).toBe(true);
        expect(canAccessPage('manager', '/health')).toBe(false);
        expect(canAccessPage('admin', '/health')).toBe(false);
        expect(canAccessPage('admin', '/reconcile')).toBe(false);
        expect(canAccessPage('superadmin', '/health')).toBe(true);
        expect(canAccessPage('manager', '/system-users')).toBe(false);
    });
    it('teknisi (termasuk nama lama agent/staff) tidak bisa ke pengaturan', () => {
        for (const r of ['technician', 'agent', 'staff']) {
            expect(canAccessPage(r, '/users')).toBe(true);
            expect(canAccessPage(r, '/app-settings')).toBe(false);
            expect(canAccessPage(r, '/reconcile')).toBe(false);
        }
    });
    it('pelanggan hanya halaman pelanggan', () => {
        expect(canAccessPage('customer', '/billing')).toBe(true);
        expect(canAccessPage('customer', '/users')).toBe(false);
    });
    it('cakupan pemilik', () => {
        expect(ownerScopeId({ role: 'admin', id: 'A' })).toBe('A');
        expect(ownerScopeId({ role: 'manager', id: 'M', ownerId: 'A' })).toBe('A');
        expect(ownerScopeId({ role: 'superadmin', id: 'S' })).toBe(null);
        expect(isManagement({ role: 'manager' })).toBe(true);
        expect(isFieldStaff({ role: 'staff' })).toBe(true);
    });
});
