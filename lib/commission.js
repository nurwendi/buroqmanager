import { isFieldRole } from './roles.js';
/**
 * Aturan fee tunggal untuk SEMUA jalur pembayaran (manual, tandai lunas massal, Midtrans, Tripay).
 * Satu pelanggan punya satu petugas (teknisi). Fee = nominal pembayaran x technicianRate / 100.
 */
export function buildCommissions(amount, technician) {
    const total = Number(amount) || 0;
    if (total <= 0 || !technician) return [];
    const rate = Number(technician.technicianRate) || 0;
    if (rate <= 0 || !(technician.isTechnician || isFieldRole(technician.role))) return [];
    return [{ userId: technician.id, username: technician.username, role: 'technician', rate, amount: (total * rate) / 100 }];
}

export const COMMISSION_USER_SELECT = {
    id: true, username: true, role: true, isTechnician: true, technicianRate: true,
};
