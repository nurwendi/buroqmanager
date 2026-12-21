/**
 * Hitung ulang tagihan PENDING yang nominalnya tidak wajar (> 5 juta, akibat bug harga dari komentar secret).
 * Harga baru = harga paket (komentar profil Mikrotik "price:" / angka lama). Tanpa harga -> 0.
 * Tagihan gabungan ("Merged invoice") = harga x jumlah bulan yang digabung (bulan ini + sebelumnya).
 *
 *   node scripts/fix-invoice-prices.mjs            # hanya tampilkan rencana (tidak mengubah apa pun)
 *   node scripts/fix-invoice-prices.mjs --apply    # terapkan
 */
import db from '../lib/db.js';
import { getConfig } from '../lib/config.js';
import { getAllActiveUsers, getPppoeProfiles } from '../lib/mikrotik.js';
import { profilePriceFromComment, MAX_MONTHLY_PRICE } from '../lib/price.js';

const APPLY = process.argv.includes('--apply');

const bad = await db.payment.findMany({
    where: { status: { in: ['pending', 'merged'] }, amount: { gt: MAX_MONTHLY_PRICE } },
    select: { id: true, username: true, ownerId: true, amount: true, status: true, notes: true, invoiceNumber: true },
});
console.log(`Tagihan tidak wajar: ${bad.length}`);

const config = await getConfig();
const owners = [...new Set(bad.map((p) => p.ownerId || ''))];
const priceByOwnerUser = {}; // ownerId -> username -> { price, profile }
for (const ownerId of owners) {
    priceByOwnerUser[ownerId] = {};
    const conns = (config.connections || []).filter((c) => (c.ownerId || '') === ownerId);
    for (const conn of conns) {
        const [secrets, profiles] = await Promise.all([getAllActiveUsers(conn.id), getPppoeProfiles(conn.id)]);
        const priceMap = {};
        for (const pr of profiles) priceMap[pr.name] = profilePriceFromComment(pr.comment);
        for (const s of secrets) {
            if (!priceByOwnerUser[ownerId][s.name]) priceByOwnerUser[ownerId][s.name] = { price: priceMap[s.profile] || 0, profile: s.profile };
        }
        console.log(`Router ${conn.name || conn.id} (owner ${ownerId || '-'}): ${secrets.length} secret, ${profiles.length} profil`);
    }
}

const summary = {};
const updates = [];
for (const p of bad) {
    const info = priceByOwnerUser[p.ownerId || '']?.[p.username] || { price: 0, profile: '(tidak ada di router)' };
    const months = p.status === 'pending' && /^Merged invoice/i.test(p.notes || '') ? 2 : 1;
    const amount = info.price * months;
    updates.push({ id: p.id, amount });
    const k = `${info.profile} -> Rp ${info.price.toLocaleString('id-ID')}${months > 1 ? ' x2 (gabungan)' : ''}`;
    summary[k] = (summary[k] || 0) + 1;
}
console.table(Object.entries(summary).map(([k, n]) => ({ paket_harga: k, jumlah: n })));
console.log(`Tanpa harga (dibuat 0): ${updates.filter((u) => u.amount === 0).length}`);

if (!APPLY) {
    console.log('\nMode lihat saja. Jalankan dengan --apply untuk menerapkan.');
} else {
    let n = 0;
    for (const u of updates) {
        await db.payment.update({ where: { id: u.id }, data: { amount: u.amount } });
        n++;
    }
    console.log(`\nDiperbarui: ${n} tagihan.`);
}
await db.$disconnect();
process.exit(0);
