/**
 * Aturan hak akses di SATU tempat. Pakai helper ini di proxy, rute API, dan halaman
 * alih-alih menulis daftar role berulang-ulang (sumber celah seperti "manager kena 403").
 *
 * Role:
 *   superadmin  pengelola platform (semua pemilik)
 *   admin       pemilik usaha
 *   manager     melihat semua data & laporan pemilik, tidak mengelola user
 *   editor      mengubah data pelanggan & tagihan
 *   technician  petugas lapangan (gabungan sales + teknisi; 'agent'/'staff' = nama lama)
 *   partner     mitra/reseller
 *   customer    pelanggan (aplikasi Portal)
 */
export const FIELD_ROLES = ['technician', 'agent', 'staff', 'partner'];
export const MANAGEMENT_ROLES = ['superadmin', 'admin', 'manager'];
export const TECHNICIAN_ROLES = ['technician', 'agent', 'staff']; // Teknisi (+ nama lama agent/staff)
export const LIMITED_STAFF_ROLES = [...FIELD_ROLES, 'editor'];   // hanya melihat data yang ditugaskan/terbatas

export const isSuperadmin = (u) => u?.role === 'superadmin';
export const isOwner = (u) => u?.role === 'admin' || u?.role === 'superadmin';
export const isManagement = (u) => MANAGEMENT_ROLES.includes(u?.role);
export const isFieldStaff = (u) => FIELD_ROLES.includes(u?.role);
export const isCustomer = (u) => u?.role === 'customer';
export const isTechnicianRole = (u) => TECHNICIAN_ROLES.includes(u?.role);
export const isLimitedStaff = (u) => LIMITED_STAFF_ROLES.includes(u?.role);

/**
 * ID pemilik (tenant) user ini, persis seperti rumus lama `role === 'admin' ? id : ownerId`
 * (superadmin -> ownerId-nya sendiri, biasanya kosong). Pakai ini di rute lama agar perilaku tidak berubah.
 */
export function tenantOwnerId(u) {
    if (!u) return undefined;
    return u.role === 'admin' ? u.id : u.ownerId;
}

/** ID pemilik (tenant) yang datanya boleh dilihat user ini; null untuk superadmin (semua). */
export function ownerScopeId(u) {
    if (!u || u.role === 'superadmin') return null;
    return u.role === 'admin' ? u.id : (u.ownerId || null);
}

// Halaman yang TIDAK boleh dibuka per role (selain superadmin & admin yang boleh semua kecuali /superadmin)
const PAGE_BLOCKLIST = {
    manager: ['/system-users', '/system-admin', '/superadmin'],
    editor: ['/system-users', '/system-admin', '/routers', '/app-settings', '/superadmin', '/health', '/reconcile'],
    field: ['/settings', '/system-users', '/system-admin', '/superadmin', '/routers', '/app-settings', '/drop-users', '/radius/nas', '/health', '/reconcile'],
};
const CUSTOMER_PAGES = ['/billing', '/invoice', '/isolir', '/profile', '/tickets', '/notifications'];

const under = (pathname, base) => pathname === base || pathname.startsWith(base + '/');

/** Boleh membuka halaman web ini? */
export function canAccessPage(role, pathname) {
    if (under(pathname, '/superadmin')) return role === 'superadmin';
    // Halaman teknis (kesehatan sistem & cek selisih data) hanya untuk superadmin
    if (under(pathname, '/health') || under(pathname, '/reconcile')) return role === 'superadmin';
    if (role === 'superadmin' || role === 'admin') return true;
    if (role === 'customer') return pathname === '/' || CUSTOMER_PAGES.some((p) => under(pathname, p));
    const list = role === 'manager' ? PAGE_BLOCKLIST.manager : role === 'editor' ? PAGE_BLOCKLIST.editor : PAGE_BLOCKLIST.field;
    return !list.some((p) => pathname.startsWith(p));
}
