import { describe, it, expect } from 'vitest';
import { buildCommissions } from '@/lib/commission';

const agent = { id: 'a1', username: 'agen', role: 'agent', isAgent: true, isTechnician: false, agentRate: 10, technicianRate: 0 };
const tech = { id: 't1', username: 'tek', role: 'technician', isAgent: false, isTechnician: true, agentRate: 0, technicianRate: 5 };

describe('buildCommissions', () => {
    it('agen & teknisi berbeda: dua komisi sesuai tarif masing-masing', () => {
        const r = buildCommissions(200000, agent, tech);
        expect(r).toEqual([
            { userId: 'a1', username: 'agen', role: 'agent', rate: 10, amount: 20000 },
            { userId: 't1', username: 'tek', role: 'technician', rate: 5, amount: 10000 },
        ]);
    });

    it('orang yang sama sebagai agen & teknisi: hanya satu komisi', () => {
        const both = { ...agent, isTechnician: true, technicianRate: 5 };
        const r = buildCommissions(100000, both, both);
        expect(r).toHaveLength(1);
        expect(r[0]).toMatchObject({ role: 'agent', rate: 10, amount: 10000 });
    });

    it('orang yang sama dengan agentRate 0 memakai technicianRate', () => {
        const both = { ...tech, isAgent: true };
        const r = buildCommissions(100000, both, both);
        expect(r).toEqual([{ userId: 't1', username: 'tek', role: 'agent', rate: 5, amount: 5000 }]);
    });

    it('user yang bukan agen/teknisi/staff tidak mendapat komisi', () => {
        const admin = { id: 'x', username: 'admin', role: 'admin', isAgent: false, isTechnician: false, agentRate: 10, technicianRate: 10 };
        expect(buildCommissions(100000, admin, null)).toEqual([]);
        expect(buildCommissions(100000, null, admin)).toEqual([]);
    });

    it('role staff boleh menerima komisi meski flag tidak diset', () => {
        const staff = { id: 's', username: 'staff', role: 'staff', isAgent: false, isTechnician: false, agentRate: 3, technicianRate: 0 };
        expect(buildCommissions(100000, staff, null)).toEqual([{ userId: 's', username: 'staff', role: 'agent', rate: 3, amount: 3000 }]);
    });

    it('nominal 0 / tanpa petugas: tidak ada komisi', () => {
        expect(buildCommissions(0, agent, tech)).toEqual([]);
        expect(buildCommissions(100000, null, null)).toEqual([]);
    });
});
