import { describe, it, expect } from 'vitest';
import { canonicalRole, normalizeUserRole, isFieldRole } from '@/lib/roles';
import { buildCommissions } from '@/lib/commission';

describe('role Teknisi tunggal', () => {
    it('agent & staff dipetakan ke technician, role lain tetap', () => {
        expect(canonicalRole('agent')).toBe('technician');
        expect(canonicalRole('staff')).toBe('technician');
        expect(canonicalRole('technician')).toBe('technician');
        expect(canonicalRole('manager')).toBe('manager');
        expect(isFieldRole('admin')).toBe(false);
    });
    it('normalisasi memberi status agen & teknisi', () => {
        expect(normalizeUserRole({ role: 'agent', isAgent: true, isTechnician: false }))
            .toMatchObject({ role: 'technician', isAgent: true, isTechnician: true });
        expect(normalizeUserRole({ role: 'admin', isAgent: false })).toMatchObject({ role: 'admin', isAgent: false });
    });
    it('satu teknisi per pelanggan -> satu komisi saja', () => {
        const tech = { id: 't1', username: 'teknisi', role: 'technician', isAgent: true, isTechnician: true, agentRate: 10, technicianRate: 10 };
        const out = buildCommissions(100000, tech, tech);
        expect(out).toHaveLength(1);
        expect(out[0].amount).toBe(10000);
    });
});
