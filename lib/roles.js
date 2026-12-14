/**
 * Role petugas lapangan disatukan menjadi satu: "Teknisi" (nilai: 'technician').
 * Role lama 'agent' (sales) dan 'staff' (agen/teknisi) diperlakukan sama dengan 'technician'
 * di seluruh sistem, sehingga user lama otomatis mendapat hak akses gabungan tanpa migrasi data.
 */
export const FIELD_STAFF_ROLE = 'technician';
export const LEGACY_FIELD_ROLES = ['agent', 'staff'];
export const FIELD_ROLES = [FIELD_STAFF_ROLE, ...LEGACY_FIELD_ROLES];

export function isFieldRole(role) {
    return FIELD_ROLES.includes(String(role || '').toLowerCase());
}

/** Role kanonik: agent/staff -> technician; role lain tidak berubah. */
export function canonicalRole(role) {
    return isFieldRole(role) ? FIELD_STAFF_ROLE : role;
}

/** Terapkan pada objek user/sesi: role kanonik + petugas selalu berstatus agen & teknisi. */
export function normalizeUserRole(user) {
    if (!user || !isFieldRole(user.role)) return user;
    return { ...user, role: FIELD_STAFF_ROLE, isAgent: true, isTechnician: true };
}
