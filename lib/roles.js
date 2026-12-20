/**
 * Petugas lapangan hanya satu peran: "Teknisi" (nilai: 'technician').
 */
export const FIELD_STAFF_ROLE = 'technician';
export const FIELD_ROLES = [FIELD_STAFF_ROLE];

export function isFieldRole(role) {
    return FIELD_ROLES.includes(String(role || '').toLowerCase());
}

/** Role kanonik (dipertahankan untuk kompatibilitas pemanggil lama). */
export function canonicalRole(role) {
    return role;
}

/** Petugas selalu berstatus teknisi. */
export function normalizeUserRole(user) {
    if (!user || !isFieldRole(user.role)) return user;
    return { ...user, isTechnician: true };
}
