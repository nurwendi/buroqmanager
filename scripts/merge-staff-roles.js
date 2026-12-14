#!/usr/bin/env node
/**
 * Menyatukan Sales (agent) & Staff menjadi role "Teknisi" (technician).
 *
 *   node scripts/merge-staff-roles.js            -> hanya LAPORAN (tidak mengubah data)
 *   node scripts/merge-staff-roles.js --apply    -> terapkan perubahan
 *   node scripts/merge-staff-roles.js --apply --keep=agent
 *        (untuk pelanggan dengan sales != teknisi: pakai sales sebagai teknisi; default --keep=technician)
 *
 * Catatan: tanpa skrip ini pun sistem sudah memperlakukan agent/staff sebagai Teknisi saat login.
 * Skrip ini merapikan data agar laporan & komisi konsisten (satu petugas per pelanggan).
 */
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const APPLY = process.argv.includes('--apply');
const KEEP = (process.argv.find(a => a.startsWith('--keep=')) || '--keep=technician').split('=')[1];

async function main() {
    console.log(APPLY ? '== MODE TERAPKAN ==' : '== MODE LAPORAN (tidak ada data diubah). Tambahkan --apply untuk menerapkan ==');

    const users = await prisma.user.findMany({
        where: { role: { in: ['agent', 'staff', 'technician'] } },
        select: { id: true, username: true, fullName: true, role: true, isAgent: true, isTechnician: true, agentRate: true, technicianRate: true }
    });
    const byId = Object.fromEntries(users.map(u => [u.id, u]));
    const toFix = users.filter(u => u.role !== 'technician' || !u.isAgent || !u.isTechnician || (u.agentRate || 0) !== (u.technicianRate || 0));
    console.log(`\nUser petugas: ${users.length}, perlu dirapikan: ${toFix.length}`);
    for (const u of toFix) {
        const rate = Math.max(u.agentRate || 0, u.technicianRate || 0);
        console.log(`  - ${u.username} (${u.role}) agen=${u.agentRate}% teknisi=${u.technicianRate}% -> technician, komisi ${rate}%`);
        if (APPLY) {
            await prisma.user.update({ where: { id: u.id }, data: { role: 'technician', isAgent: true, isTechnician: true, agentRate: rate, technicianRate: rate } });
        }
    }

    const customers = await prisma.customer.findMany({
        where: { OR: [{ agentId: { not: null } }, { technicianId: { not: null } }] },
        select: { id: true, customerId: true, name: true, agentId: true, technicianId: true }
    });
    const mismatch = customers.filter(c => c.agentId !== c.technicianId);
    console.log(`\nPelanggan dengan sales & teknisi berbeda/kosong salah satu: ${mismatch.length}`);
    const name = id => id ? (byId[id]?.fullName || byId[id]?.username || id) : '-';
    for (const c of mismatch) {
        const chosen = KEEP === 'agent' ? (c.agentId || c.technicianId) : (c.technicianId || c.agentId);
        console.log(`  - ${c.customerId} ${c.name}: sales=${name(c.agentId)} teknisi=${name(c.technicianId)} -> ${name(chosen)}`);
        if (APPLY) {
            await prisma.customer.update({ where: { id: c.id }, data: { agentId: chosen, technicianId: chosen } });
        }
    }

    console.log(APPLY ? '\nSelesai.' : '\nTidak ada perubahan. Jalankan ulang dengan --apply bila laporan sudah sesuai.');
}

main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
