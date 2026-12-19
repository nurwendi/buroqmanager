// Struktur navigasi web: halaman dengan fungsi serupa dikelompokkan dalam satu bagian.
// Ikon rail menampilkan BAGIAN; di dalam bagian, halaman-halamannya tampil sebagai tab (SectionTabs).
import {
    LayoutDashboard, Users, CreditCard, Network, MessagesSquare, BarChart3, Map, ShieldCheck,
} from 'lucide-react';

const STAFF = ['admin', 'manager', 'technician'];
const ADMIN = ['admin', 'manager'];

export const NAV_SECTIONS = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, href: '/', items: [] },
    {
        id: 'pelanggan', label: 'Pelanggan', icon: Users, href: '/users',
        items: [
            { href: '/users', label: 'Semua pelanggan', roles: STAFF },
            { href: '/superadmin/users', label: 'Semua pelanggan', roles: ['superadmin'] },
            { href: '/active', label: 'Online', roles: STAFF },
            { href: '/offline', label: 'Offline', roles: STAFF },
            { href: '/drop-users', label: 'Isolir', roles: ADMIN },
            { href: '/profiles', label: 'Paket', roles: ADMIN },
        ],
    },
    {
        // Satu halaman per peran, tanpa tumpang tindih:
        // admin/manager -> daftar tagihan; teknisi -> tagihan & fee-nya; pelanggan -> tagihannya sendiri
        id: 'tagihan', label: 'Tagihan', icon: CreditCard, href: '/billing',
        items: [
            { href: '/billing', label: 'Tagihan', roles: ADMIN },
            { href: '/billing/staff', label: 'Tagihan & fee saya', roles: ['technician'] },
            { href: '/billing/summary', label: 'Tagihan saya', roles: ['customer'] },
        ],
    },
    {
        // Laporan keuangan sudah memuat kinerja & fee teknisi (halaman Fee terpisah dihapus)
        id: 'laporan', label: 'Laporan', icon: BarChart3, href: '/reports/financial',
        items: [
            { href: '/reports/financial', label: 'Keuangan & fee', roles: ADMIN },
        ],
    },
    {
        id: 'jaringan', label: 'Jaringan', icon: Network, href: '/routers',
        items: [
            { href: '/routers', label: 'Router', roles: ADMIN },
            { href: '/olt', label: 'OLT', roles: ['admin', 'manager', 'technician'] },
            { href: '/genieacs', label: 'ACS', roles: ['superadmin'] },
        ],
    },
    {
        id: 'peta', label: 'Peta', icon: Map, href: '/maps',
        items: [{ href: '/maps', label: 'Peta pelanggan', roles: ['admin', 'superadmin', 'manager', 'technician'] }],
    },
    {
        id: 'layanan', label: 'Komunikasi', icon: MessagesSquare, href: '/chat',
        items: [
            { href: '/chat', label: 'Chat', roles: [...STAFF, 'superadmin'] },
            { href: '/tickets', label: 'Tiket' },
            { href: '/broadcast', label: 'Broadcast', roles: ['admin', 'manager', 'superadmin'] },
        ],
    },
    {
        id: 'sistem', label: 'Sistem', icon: ShieldCheck, href: '/system-users',
        items: [
            { href: '/system-users', label: 'Pengguna sistem', roles: ['admin'] },
            { href: '/system-admin', label: 'Admin', roles: ['superadmin'] },
            { href: '/health', label: 'Kesehatan', roles: ['superadmin'] },
            { href: '/reconcile', label: 'Cek selisih data', roles: ['superadmin'] },
            { href: '/app-settings', label: 'Pengaturan' },
        ],
    },
];

const allowed = (item, role) => !item.roles || (role && item.roles.includes(role));

// Bagian yang terlihat oleh peran tertentu; href bagian diarahkan ke tab pertama yang boleh diakses
export function sectionsForRole(role) {
    return NAV_SECTIONS.map((s) => {
        if (s.id === 'dashboard') return s;
        const items = s.items.filter((i) => allowed(i, role));
        if (items.length === 0) return null;
        return { ...s, items, href: items[0].href };
    }).filter(Boolean);
}

// Cari bagian aktif berdasarkan path (cocok terpanjang)
export function findSection(pathname, sections) {
    if (pathname === '/') return sections.find((s) => s.id === 'dashboard') || null;
    let best = null, bestLen = 0;
    for (const s of sections) {
        for (const i of s.items) {
            if ((pathname === i.href || pathname.startsWith(i.href + '/')) && i.href.length > bestLen) {
                best = s; bestLen = i.href.length;
            }
        }
    }
    return best;
}

export function activeItemHref(pathname, section) {
    let best = null, bestLen = 0;
    for (const i of section?.items || []) {
        if ((pathname === i.href || pathname.startsWith(i.href + '/')) && i.href.length > bestLen) { best = i.href; bestLen = i.href.length; }
    }
    return best;
}
