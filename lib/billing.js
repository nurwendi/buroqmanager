import { getAllActiveUsers, getPppoeProfiles } from './mikrotik.js';
import db from './db';
import { reserveInvoiceSeq, formatInvoiceNumber } from './invoice-number.js';

// Stub functions to avoid MikroTik dependency
// Helper to format currency
export const formatCurrency = (amount) => {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' }).format(amount);
};


// Batas wajar tagihan bulanan. Angka di luar rentang ini (mis. NIK, ID pelanggan, no. HP di komentar) diabaikan.
export const MIN_MONTHLY_PRICE = 5000;
export const MAX_MONTHLY_PRICE = 5000000;

const inRange = (n) => Number.isFinite(n) && n >= MIN_MONTHLY_PRICE && n <= MAX_MONTHLY_PRICE;

/** Harga dari teks komentar. Jika requireMarker, harus ada penanda (Rp/IDR/harga/tarif) tepat sebelum angka. */
export function parsePriceFromComment(comment, requireMarker = false) {
    if (!comment) return 0;
    const re = requireMarker
        ? /(?:Rp\.?|IDR|harga|tarif|price|rate)\s*:?\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?!\d)/i
        : /(?:Rp\.?|IDR|harga|tarif|price|rate)?\s*:?\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?!\d)/i;
    const m = String(comment).match(re);
    if (!m) return 0;
    const n = parseInt(m[1].replace(/[.,]/g, ''), 10);
    return inRange(n) ? n : 0;
}

/**
 * Harga bulanan pelanggan, urutan:
 * 1. Paket di database (dipilih di aplikasi)  2. Paket database bernama sama dengan profil Mikrotik
 * 3. Komentar profil Mikrotik  4. Komentar secret Mikrotik, HANYA bila ada penanda "Rp"/"harga".
 * Selalu dibatasi rentang wajar supaya NIK/ID/no. HP tidak terbaca sebagai harga.
 */
export function resolveMonthlyPrice({ customer, secret, dbProfileByName = {}, profilePriceMap = {} }) {
    if (customer?.profile && inRange(customer.profile.price)) return { amount: customer.profile.price, profileName: customer.profile.name };
    const mkProfile = secret?.profile;
    if (mkProfile && dbProfileByName[mkProfile] && inRange(dbProfileByName[mkProfile].price)) return { amount: dbProfileByName[mkProfile].price, profileName: mkProfile };
    if (mkProfile && inRange(profilePriceMap[mkProfile])) return { amount: profilePriceMap[mkProfile], profileName: mkProfile };
    const fromSecret = parsePriceFromComment(secret?.comment, true);
    if (fromSecret) return { amount: fromSecret, profileName: customer?.profile?.name || mkProfile || 'None' };
    return { amount: 0, profileName: customer?.profile?.name || mkProfile || 'None' };
}

export async function generateInvoices(targetMonth, targetYear, connectionId = null, ownerId = null) {
    try {
        console.log(`Starting invoice generation (Owner: ${ownerId || 'All'}, Connection: ${connectionId || 'Default'})...`);
        
        const now = new Date();
        const currentMonth = targetMonth !== undefined ? parseInt(targetMonth) : now.getMonth();
        const currentYear = targetYear !== undefined ? parseInt(targetYear) : now.getFullYear();

        // 1. Fetch Customers from DB and Profiles from Mikrotik (if available)
        const whereClause = ownerId ? { ownerId } : {};
        const [customers, mikrotikSecrets, mikrotikProfiles] = await Promise.all([
            db.customer.findMany({ 
                where: whereClause,
                include: { profile: true }
            }),
            getAllActiveUsers(connectionId).catch(() => []),
            getPppoeProfiles(connectionId).catch(() => [])
        ]);

        console.log(`Processing ${customers.length} customers. Found ${mikrotikSecrets.length} Mikrotik secrets.`);

        // 2. Create optimized maps for lookup
        const secretMap = mikrotikSecrets.reduce((acc, s) => {
            acc[s.name] = s;
            return acc;
        }, {});

        const profilePriceMap = mikrotikProfiles.reduce((acc, p) => {
            const price = parsePriceFromComment(p.comment, false);
            if (price) acc[p.name] = price;
            return acc;
        }, {});

        // Paket database per nama (untuk pelanggan yang belum terhubung ke paket)
        const dbProfiles = await db.profile.findMany({ where: ownerId ? { OR: [{ ownerId }, { ownerId: null }] } : {} });
        const dbProfileByName = dbProfiles.reduce((acc, p) => { acc[p.name] = p; return acc; }, {});

        let newInvoicesCount = 0;
        let skippedCount = 0;

        // 3. Batch-fetch existing invoices for this month/year.
        // Tunggakan bulan sebelumnya TIDAK digabung: setiap periode (1 bulan) punya invoice & nomor sendiri.
        const paymentScopeWhere = ownerId ? { ownerId } : {};
        const [existingMonthInvoices] = await Promise.all([
            db.payment.findMany({
                where: {
                    ...paymentScopeWhere,
                    month: currentMonth,
                    year: currentYear,
                    status: { not: 'cancelled' }
                },
                select: { id: true, username: true, ownerId: true }
            })
        ]);

        // Map key helper: `${ownerId || ''}:${username}`
        const existingMonthSet = new Set(
            existingMonthInvoices.map(inv => `${inv.ownerId || ''}:${inv.username}`)
        );

        const invoiceDate = new Date(currentYear, currentMonth, 1);

        const paymentsToCreate = [];

        // 4. Iterate over Customers in memory (zero DB queries inside loop)
        for (const customer of customers) {
            const username = customer.username;
            const targetOwnerId = customer.ownerId || ownerId || null;
            const lookupKey = `${targetOwnerId || ''}:${username}`;

            if (existingMonthSet.has(lookupKey)) {
                skippedCount++;
                continue;
            }

            const secret = secretMap[username];
            
            const { amount, profileName } = resolveMonthlyPrice({ customer, secret, dbProfileByName, profilePriceMap });

            if (amount === 0) {
                skippedCount++;
                continue;
            }


            const finalAmount = amount;
            const notes = `Monthly Bill - ${profileName}`;

            paymentsToCreate.push({
                _customerId: customer.customerId,
                username,
                amount: finalAmount,
                method: 'cash',
                status: 'pending',
                date: invoiceDate,
                month: currentMonth,
                year: currentYear,
                notes,
                ownerId: targetOwnerId
            });

            // Prevent duplicate generation if same username/ownerId appears twice
            existingMonthSet.add(lookupKey);
            newInvoicesCount++;
        }

        // 5. Nomor invoice: alokasi atomik per owner (berurutan, tidak pernah dipakai ulang)
        const byOwner = new Map();
        for (const pay of paymentsToCreate) {
            const key = pay.ownerId || '';
            if (!byOwner.has(key)) byOwner.set(key, []);
            byOwner.get(key).push(pay);
        }
        for (const [ownerKey, list] of byOwner) {
            let seq = await reserveInvoiceSeq(ownerKey || null, currentYear, list.length);
            for (const pay of list) {
                pay.invoiceNumber = formatInvoiceNumber({ year: currentYear, month: currentMonth, customerId: pay._customerId, seq: seq++ });
                delete pay._customerId;
            }
        }

        // 6. Simpan dalam potongan 1000
        const CHUNK_SIZE = 1000;

        for (let i = 0; i < paymentsToCreate.length; i += CHUNK_SIZE) {
            const chunkData = paymentsToCreate.slice(i, i + CHUNK_SIZE);
            await db.payment.createMany({
                data: chunkData,
                skipDuplicates: true
            });
        }

        console.log(`Generated ${newInvoicesCount} new invoices. Skipped ${skippedCount}.`);
        return {
            success: true,
            generated: newInvoicesCount,
            skipped: skippedCount,
            month: currentMonth,
            year: currentYear,
            newPayments: paymentsToCreate
        };
    } catch (error) {
        console.error('Error generating invoices:', error);
        return { success: false, error: error.message };
    }
}



export async function checkPaymentReminders() {
    try {
        const pendingPayments = await db.payment.findMany({
            where: { status: 'pending' },
            include: { owner: true }
        });

        console.log(`[Reminders] Checking ${pendingPayments.length} pending payments...`);

        const { sendNotification } = await import('./notifications-db');
        const today = new Date();
        const eligiblePayments = [];

        for (const payment of pendingPayments) {
            const owner = payment.owner;
            if (!owner || !owner.autoIsolationDate) continue;

            // Calculate the isolation date for the current month
            const isoDate = new Date(today.getFullYear(), today.getMonth(), owner.autoIsolationDate);
            
            // The reminder should be exactly 5 days before isolation date
            const reminderDate = new Date(isoDate);
            reminderDate.setDate(reminderDate.getDate() - 5);

            // Check if today is exactly the reminder date
            const isReminderDay = today.getFullYear() === reminderDate.getFullYear() &&
                                  today.getMonth() === reminderDate.getMonth() &&
                                  today.getDate() === reminderDate.getDate();

            if (isReminderDay) {
                eligiblePayments.push(payment);
            }
        }

        if (eligiblePayments.length === 0) return;

        // Batch-fetch all customers for eligible payments in a single query (eliminates N+1)
        const usernames = [...new Set(eligiblePayments.map(p => p.username))];
        const customers = await db.customer.findMany({
            where: { username: { in: usernames } },
            select: { id: true, username: true, ownerId: true }
        });
        const customerMap = new Map(
            customers.map(c => [`${c.ownerId || ''}:${c.username}`, c])
        );

        for (const payment of eligiblePayments) {
            const customer = customerMap.get(`${payment.ownerId || ''}:${payment.username}`)
                || customers.find(c => c.username === payment.username && (!payment.ownerId || c.ownerId === payment.ownerId));

            if (customer) {
                await sendNotification({
                    title: 'Pengingat Tagihan',
                    message: `Tagihan Anda sebesar ${formatCurrency(payment.amount)} untuk Invoice ${payment.invoiceNumber} akan jatuh tempo dalam 5 hari. Harap segera melakukan pembayaran.`,
                    type: 'alert',
                    ownerId: payment.ownerId,
                    recipients: [{ customerId: customer.id }]
                });
            }
        }
    } catch (error) {
        console.error('Error checking payment reminders:', error);
    }
}

