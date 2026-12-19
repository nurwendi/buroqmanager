// Struktur navigasi web: halaman dengan fungsi serupa dikelompokkan dalam satu bagian.
// Ikon rail menampilkan BAGIAN; di dalam bagian, halaman-halamannya tampil sebagai tab (SectionTabs).
import {
    LayoutDashboard, Users, CreditCard, Network, MessagesSquare, BarChart3, Map, ShieldCheck,
} from 'lucide-react';

const STAFF = ['admin', 'manager', 'partner', 'staff', 'editor', 'agent', 'technician'];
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
        id: 'tagihan', label: 'Tagihan', icon: CreditCard, href: '/billing',
        items: [
            { href: '/billing', label: 'Tagihan', roles: STAFF },
            { href: '/billing/summary', label: 'Ringkasan', roles: [...STAFF, 'customer'] },
            { href: '/billing/staff', label: 'Tagihan saya', roles: ['staff', 'technician'] },
            { href: '/billing/agent', label: 'Agen', roles: ['agent'] },
            { href: '/billing/commissions', label: 'Komisi', roles: ADMIN },
        ],
    },
    {
        id: 'laporan', label: 'Laporan', icon: BarChart3, href: '/reports/financial',
        items: [
            { href: '/reports/financial', label: 'Keuangan', roles: ['admin', 'manager', 'partner', 'staff', 'agent', 'technician'] },
        ],
    },
    {
        id: 'jaringan', label: 'Jaringan', icon: Network, href: '/routers',
        items: [
            { href: '/routers', label: 'Router', roles: ADMIN },
            { href: '/olt', label: 'OLT', roles: ['admin', 'manager', 'staff', 'technician'] },
            { href: '/nat', label: 'NAT & antarmuka', roles: ADMIN },
            { href: '/genieacs', label: 'ACS', roles: ['superadmin'] },
            { href: '/logs', label: 'Log koneksi', roles: STAFF },
        ],
    },
    {
        id: 'peta', label: 'Peta', icon: Map, href: '/maps',
        items: [{ href: '/maps', label: 'Peta pelanggan', roles: ['admin', 'superadmin', 'manager', 'agent', 'technician'] }],
    },
    {
        id: 'layanan', label: 'Layanan', icon: MessagesSquare, href: '/tickets',
        items: [
            { href: '/tickets', label: 'Tiket' },
            { href: '/chat', label: 'Chat', roles: [...STAFF, 'superadmin'] },
            { href: '/notifications', label: 'Notifikasi & broadcast' },
        ],
    },
    {
        id: 'sistem', label: 'Sistem', icon: ShieldCheck, href: '/system-users',
        items: [
            { href: '/system-users', label: 'Pengguna sistem', roles: ['admin'] },
            { href: '/system-admin', label: 'Admin', roles: ['superadmin'] },
            { href: '/health', label: 'Kesehatan', roles: ['admin', 'superadmin'] },
            { href: '/reconcile', label: 'Cek selisih data', roles: ['admin', 'superadmin'] },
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
