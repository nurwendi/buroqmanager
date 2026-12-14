#!/usr/bin/env node
/**
 * Membersihkan kode notifikasi HP (push token) yang tercatat di LEBIH DARI SATU akun.
 * Penyebabnya: versi lama tidak melepas token saat logout / ganti akun, sehingga notifikasi
 * akun lama tetap masuk ke HP yang sekarang dipakai akun lain.
 *
 *   node scripts/dedupe-push-tokens.js           -> LAPORAN saja (tidak mengubah data)
 *   node scripts/dedupe-push-tokens.js --apply   -> kosongkan token ganda
 *
 * Aman: aplikasi mendaftarkan ulang tokennya sendiri ke akun yang sedang login saat dibuka.
 */
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');

async function main() {
    const users = await prisma.user.findMany({ where: { expoPushToken: { not: null } }, select: { id: true, username: true, role: true, expoPushToken: true } });
    const customers = await prisma.customer.findMany({ where: { expoPushToken: { not: null } }, select: { id: true, username: true, expoPushToken: true } });

    const byToken = new Map();
    for (const u of users) byToken.set(u.expoPushToken, [...(byToken.get(u.expoPushToken) || []), { kind: 'user', ...u }]);
    for (const c of customers) byToken.set(c.expoPushToken, [...(byToken.get(c.expoPushToken) || []), { kind: 'customer', ...c }]);

    const shared = [...byToken.entries()].filter(([, owners]) => owners.length > 1);
    console.log(APPLY ? '== MODE TERAPKAN ==' : '== MODE LAPORAN (tambahkan --apply untuk membersihkan) ==');
    console.log(`Token ganda: ${shared.length} HP dipakai lebih dari satu akun`);
    for (const [token, owners] of shared) {
        console.log(`  - HP ${token.slice(0, 12)}…: ${owners.map((o) => `${o.username} (${o.kind === 'user' ? o.role : 'pelanggan'})`).join(', ')}`);
    }

    if (APPLY && shared.length) {
        const tokens = shared.map(([t]) => t);
        const [u, c] = await Promise.all([
            prisma.user.updateMany({ where: { expoPushToken: { in: tokens } }, data: { expoPushToken: null } }),
            prisma.customer.updateMany({ where: { expoPushToken: { in: tokens } }, data: { expoPushToken: null } }),
        ]);
        console.log(`Selesai: ${u.count + c.count} akun dikosongkan tokennya. Buka aplikasi di HP masing-masing agar terdaftar ulang.`);
    }
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
