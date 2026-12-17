/**
 * Revert tagihan Desember 2026 yang tidak sengaja ditandai LUNAS massal (PATCH bulk).
 * Default: DRY-RUN (hanya laporan). Tambahkan --apply untuk menjalankan perubahan.
 * Opsional: --owner=hudi atau --owner=izza untuk membatasi per admin.
 */
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const ACCIDENTAL_CLUSTERS = [
    { ownerUsername: 'hudi', exactDate: '2026-12-14T05:25:30.952Z' },
    { ownerUsername: 'izza', exactDate: '2026-12-14T20:46:17.630Z' },
];

async function main() {
    const apply = process.argv.includes('--apply');
    const ownerArg = process.argv.find(a => a.startsWith('--owner='))?.split('=')[1];

    console.log(apply ? '=== MODE: APPLY (MENGUBAH DATABASE) ===' : '=== MODE: DRY-RUN (TIDAK MENGUBAH DATABASE) ===');

    for (const cluster of ACCIDENTAL_CLUSTERS) {
        if (ownerArg && cluster.ownerUsername !== ownerArg) continue;

        const owner = await prisma.user.findFirst({
            where: { username: cluster.ownerUsername },
            select: { id: true, username: true, fullName: true }
        });
        if (!owner) {
            console.log(`Owner ${cluster.ownerUsername} tidak ditemukan.`);
            continue;
        }

        const payments = await prisma.payment.findMany({
            where: {
                ownerId: owner.id,
                year: 2026,
                month: 11,
                status: 'completed',
                date: new Date(cluster.exactDate)
            },
            select: { id: true, username: true, amount: true, invoiceNumber: true }
        });

        const totalAmount = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
        console.log(`\n[${owner.username}] Timestamp ${cluster.exactDate}: ditemukan ${payments.length} tagihan (Total Rp ${totalAmount.toLocaleString('id-ID')})`);

        if (apply && payments.length > 0) {
            const ids = payments.map(p => p.id);
            const [delComm, updPay] = await prisma.$transaction([
                prisma.commission.deleteMany({ where: { paymentId: { in: ids } } }),
                prisma.payment.updateMany({
                    where: { id: { in: ids } },
                    data: { status: 'pending', date: new Date(2026, 11, 1) }
                })
            ]);
            console.log(`  -> Berhasil dikembalikan ke 'pending': ${updPay.count} tagihan (hapus ${delComm.count} komisi).`);
        }
    }

    if (!apply) {
        console.log('\nJalankan dengan --apply untuk mengembalikan tagihan di atas ke status pending.');
    }
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
}).finally(() => prisma.$disconnect());
