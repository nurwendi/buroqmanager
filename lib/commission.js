import { isFieldRole } from './roles.js';
/**
 * Aturan insentif tunggal untuk SEMUA jalur pembayaran (manual, tandai lunas massal, Midtrans, Tripay).
 *
 * - Jika agen & teknisi adalah orang yang sama: satu insentif (role 'agent') dengan tarif agentRate,
 *   atau technicianRate bila agentRate 0. Berlaku jika orang tsb agen/teknisi/staff.
 * - Jika berbeda: agen mendapat agentRate (jika agen/staff), teknisi mendapat technicianRate (jika teknisi/staff).
 * - Nominal insentif = nominal pembayaran x tarif / 100.
 */
export function buildCommissions(amount, agent, technician) {
    const total = Number(amount) || 0;
    const out = [];
    if (total <= 0) return out;

    if (agent && technician && agent.id === technician.id) {
        const rate = agent.agentRate > 0 ? agent.agentRate : (technician.technicianRate || 0);
        if ((agent.isAgent || agent.isTechnician || isFieldRole(agent.role)) && rate > 0) {
            out.push({ userId: agent.id, username: agent.username, role: 'agent', rate, amount: (total * rate) / 100 });
        }
        return out;
    }

    if (agent && (agent.isAgent || isFieldRole(agent.role)) && agent.agentRate > 0) {
        out.push({ userId: agent.id, username: agent.username, role: 'agent', rate: agent.agentRate, amount: (total * agent.agentRate) / 100 });
    }
    if (technician && (technician.isTechnician || isFieldRole(technician.role)) && technician.technicianRate > 0) {
        out.push({ userId: technician.id, username: technician.username, role: 'technician', rate: technician.technicianRate, amount: (total * technician.technicianRate) / 100 });
    }
    return out;
}

export const COMMISSION_USER_SELECT = {
    id: true, username: true, role: true, isAgent: true, isTechnician: true, agentRate: true, technicianRate: true,
};
