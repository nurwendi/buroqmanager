import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { buildCommissions, COMMISSION_USER_SELECT } from '@/lib/commission';
import { nextInvoiceNumber } from '@/lib/invoice-number';
import { isOwner, tenantOwnerId } from '@/lib/permissions';
import { afterPaymentCompleted } from '@/lib/payment-effects';

const ALLOWED_PAYMENT_READ_ROLES = ['superadmin', 'admin', 'manager', 'editor', 'staff', 'agent', 'partner', 'technician', 'customer'];
const ALLOWED_PAYMENT_WRITE_ROLES = ['superadmin', 'admin', 'manager', 'editor', 'staff', 'agent', 'partner', 'technician'];
const FIELD_STAFF_ROLES = ['staff', 'agent', 'partner', 'technician'];

async function calculateCommissions(amount, username, ownerId = null) {
    const customer = await db.customer.findFirst({
        where: { username, ...(ownerId ? { ownerId } : {}) },
        include: {
            agent: { select: COMMISSION_USER_SELECT },
            technician: { select: COMMISSION_USER_SELECT }
        }
    });
    if (!customer) return [];
    return buildCommissions(amount, customer.agent, customer.technician);
}

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');
    const status = searchParams.get('status');
    const monthParam = searchParams.get('month');
    const yearParam = searchParams.get('year');
    const limitParam = searchParams.get('limit');
    const user = await getUserFromRequest(request);

    if (!user) {
        return unauthorizedResponse();
    }
    if (!ALLOWED_PAYMENT_READ_ROLES.includes(user.role)) {
        return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
    }

    let where = {};
    if (status) {
        const statuses = status.split(',').map(s => s.trim()).filter(Boolean);
        where.status = statuses.length > 1 ? { in: statuses } : statuses[0];
    }
    if (monthParam !== null && monthParam !== '' && !isNaN(parseInt(monthParam))) {
        where.month = parseInt(monthParam);
    }
    if (yearParam !== null && yearParam !== '' && !isNaN(parseInt(yearParam))) {
        where.year = parseInt(yearParam);
    }

    if (user.role === 'customer') {
        const pppoeUser = user.pppoeUsername || user.username;
        where.username = pppoeUser;
        if (user.ownerId) where.ownerId = user.ownerId;
    } else if (user.role !== 'superadmin') {
        const ownerId = tenantOwnerId(user);
        if (!ownerId) return NextResponse.json([]);
        where.ownerId = ownerId;

        if (FIELD_STAFF_ROLES.includes(user.role)) {
            const staffCusts = await db.customer.findMany({
                where: {
                    ownerId,
                    OR: [
                        { agentId: user.id },
                        { technicianId: user.id }
                    ]
                },
                select: { username: true }
            });
            const allowedUsernames = staffCusts.map(c => c.username);
            if (allowedUsernames.length > 0) {
                where.username = { in: allowedUsernames };
            } else {
                return NextResponse.json([]);
            }
        }
    }

    if (username && user.role !== 'customer') {
        if (where.username && where.username.in) {
            if (where.username.in.includes(username)) {
                where.username = username;
            } else {
                return NextResponse.json([]);
            }
        } else {
            where.username = username;
        }
    }

    const queryOptions = {
        where,
        include: {
            commissions: {
                include: {
                    user: {
                        select: { fullName: true }
                    }
                }
            }
        },
        orderBy: { date: 'desc' }
    };

    if (limitParam && !isNaN(parseInt(limitParam))) {
        const parsedTake = parseInt(limitParam, 10);
        if (parsedTake > 0) {
            queryOptions.take = Math.min(parsedTake, 5000);
        }
    }

    const payments = await db.payment.findMany(queryOptions);

    const userNames = [...new Set(payments.map(p => p.username))];
    const customers = userNames.length > 0
        ? await db.customer.findMany({
            where: {
                username: { in: userNames },
                ...(where.ownerId ? { ownerId: where.ownerId } : {})
            },
            select: {
                username: true,
                name: true,
                customerId: true,
                phone: true,
                agent: { select: { username: true, fullName: true } },
                technician: { select: { username: true, fullName: true } }
            }
        })
        : [];

    const customerObjMap = new Map();
    customers.forEach(c => {
        customerObjMap.set(c.username, c);
    });

    const enrichedPayments = payments.map(p => {
        const agentComm = p.commissions.find(c => c.role === 'agent');
        const techComm = p.commissions.find(c => c.role === 'technician');
        const customer = customerObjMap.get(p.username);
        return {
            ...p,
            customerName: customer?.name || p.username,
            customerId: customer?.customerId || '-',
            customerPhone: customer?.phone || '',
            agentName: customer?.agent?.username || agentComm?.username || '-',
            agentFullName: agentComm?.user?.fullName || customer?.agent?.fullName || agentComm?.username || '-',
            technicianName: customer?.technician?.username || techComm?.username || '-'
        };
    });

    return NextResponse.json(enrichedPayments);
}

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || !ALLOWED_PAYMENT_WRITE_ROLES.includes(user.role)) {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }

        const body = await request.json();

        if (!body.username) {
            return NextResponse.json({ error: 'Username wajib diisi.' }, { status: 400 });
        }

        const ownerId = user.role === 'superadmin'
            ? (body.ownerId || null)
            : tenantOwnerId(user);

        if (user.role !== 'superadmin' && !ownerId) {
            return NextResponse.json({ error: 'Akun Anda belum terhubung ke pemilik usaha. Hubungi admin.' }, { status: 403 });
        }

        const custWhere = { username: body.username };
        if (ownerId) custWhere.ownerId = ownerId;

        const customer = await db.customer.findFirst({
            where: custWhere,
            include: { profile: true }
        });

        const isFieldStaff = FIELD_STAFF_ROLES.includes(user.role);

        // Petugas lapangan HANYA boleh mencatat pembayaran untuk pelanggan yang ditugaskan kepadanya
        if (isFieldStaff) {
            if (!customer || (customer.agentId !== user.id && customer.technicianId !== user.id)) {
                return NextResponse.json({
                    error: 'Anda hanya dapat mencatat pembayaran untuk pelanggan tugas Anda'
                }, { status: 403 });
            }
        }

        // Satu atau beberapa periode sekaligus (cicil bulan apa saja, mis. September & Oktober dari tunggakan Sep–Des)
        const payPeriod = async (targetMonth, targetYear) => {

            let existingPayment = null;
            const paymentWhere = { username: body.username };
            if (ownerId) paymentWhere.ownerId = ownerId;

            if (targetMonth !== null && targetYear !== null) {
                existingPayment = await db.payment.findFirst({
                    where: {
                        ...paymentWhere,
                        month: targetMonth,
                        year: targetYear
                    }
                });
            }

            if (!existingPayment && targetMonth === null) {
                // Tanpa periode spesifik: lunasi tagihan PALING LAMA yang belum dibayar
                existingPayment = await db.payment.findFirst({
                    where: {
                        ...paymentWhere,
                        status: { notIn: ['completed', 'paid', 'merged', 'cancelled'] }
                    },
                    orderBy: [{ year: 'asc' }, { month: 'asc' }, { date: 'asc' }]
                });
            }

            // Pembayaran yang sudah lunas TIDAK BISA dicatat/diubah ulang (semua role)
            if (existingPayment && ['completed', 'paid'].includes(existingPayment.status)) {
                return { response: NextResponse.json({ error: 'Tagihan periode ini sudah lunas dan tidak bisa diubah.' }, { status: 400 }) };
            }
            if (existingPayment && ['merged', 'cancelled'].includes(existingPayment.status)) {
                return { response: NextResponse.json({ error: 'Tagihan ini sudah ditutup (gabungan/dibatalkan) dan tidak bisa dibayar.' }, { status: 400 }) };
            }

            // Nominal TIDAK bisa diinput manual: selalu dari tagihan resmi, atau harga paket pelanggan.
            // Hanya admin/superadmin yang boleh mengisi nominal jika pelanggan tidak punya tagihan maupun harga paket.
            let amount = 0;
            if (existingPayment && existingPayment.amount > 0) {
                amount = Number(existingPayment.amount);
            } else if (customer?.profile?.price && customer.profile.price > 0) {
                amount = Number(customer.profile.price);
            } else if (isOwner(user)) {
                amount = Number(body.amount);
            } else {
                return { response: NextResponse.json({ error: 'Tagihan atau harga paket pelanggan tidak ditemukan. Hubungi Admin.' }, { status: 400 }) };
            }

            if (isNaN(amount) || amount <= 0 || amount > 100000000) {
                return { response: NextResponse.json({ error: 'Nominal pembayaran tidak valid' }, { status: 400 }) };
            }

            const commissionsData = await calculateCommissions(amount, body.username, customer?.ownerId || ownerId);

            // Nomor invoice: pakai nomor tagihan yang dilunasi; jika belum ada tagihan, buat nomor baru
            // untuk PERIODE yang dibayar (tidak bisa diisi manual).
            const periodMonth = targetMonth !== null ? targetMonth : new Date().getMonth();
            const periodYear = targetYear !== null ? targetYear : new Date().getFullYear();
            const invoiceNumber = existingPayment?.invoiceNumber || await nextInvoiceNumber({
                ownerId: customer?.ownerId || ownerId,
                year: periodYear,
                month: periodMonth,
                customerId: customer?.customerId,
            });

            let paymentResult;

            if (existingPayment) {
                // Atomik: hanya berhasil jika tagihan masih belum lunas (cegah pencatatan ganda bersamaan)
                const claimed = await db.payment.updateMany({
                    where: { id: existingPayment.id, status: { notIn: ['completed', 'paid', 'merged', 'cancelled'] } },
                    data: { status: 'completed', date: new Date() }
                });
                if (claimed.count === 0) {
                    return { response: NextResponse.json({ error: 'Tagihan periode ini sudah lunas dan tidak bisa diubah.' }, { status: 400 }) };
                }
                paymentResult = await db.payment.update({
                    where: { id: existingPayment.id },
                    data: {
                        date: new Date(),
                        status: 'completed',
                        amount: amount,
                        method: body.method || existingPayment.method || 'cash',
                        notes: body.notes || existingPayment.notes,
                        commissions: {
                            deleteMany: {},
                            create: commissionsData
                        }
                    },
                    include: { commissions: true }
                });
            } else {
                paymentResult = await db.payment.create({
                    data: {
                        invoiceNumber,
                        username: body.username,
                        amount: amount,
                        method: body.method || 'cash',
                        status: 'completed',
                        date: new Date(),
                        month: periodMonth,
                        year: periodYear,
                        notes: body.notes || '',
                        ownerId: customer?.ownerId || ownerId,
                        commissions: {
                            create: commissionsData
                        }
                    },
                    include: { commissions: true }
                });
            }
            return { payment: paymentResult };
        };

        const rawPeriods = Array.isArray(body.periods) && body.periods.length > 0
            ? body.periods
            : [{ month: body.month, year: body.year }];
        if (rawPeriods.length > 24) {
            return NextResponse.json({ error: 'Maksimal 24 bulan sekali bayar.' }, { status: 400 });
        }
        const periods = rawPeriods.map((pr) => ({
            month: pr?.month !== undefined && pr?.month !== null ? parseInt(pr.month) : null,
            year: pr?.year !== undefined && pr?.year !== null ? parseInt(pr.year) : null,
        }));
        if (periods.some((pr) => (pr.month !== null && (isNaN(pr.month) || pr.month < 0 || pr.month > 11)) || (pr.year !== null && isNaN(pr.year)))) {
            return NextResponse.json({ error: 'Periode tagihan tidak valid.' }, { status: 400 });
        }
        // Urutkan dari periode paling lama
        periods.sort((a, b) => ((a.year ?? 0) - (b.year ?? 0)) || ((a.month ?? 0) - (b.month ?? 0)));

        const paidPayments = [];
        let failure = null;
        for (const pr of periods) {
            const r = await payPeriod(pr.month, pr.year);
            if (r.response) { failure = { period: pr, response: r.response }; break; }
            paidPayments.push(r.payment);
        }
        if (paidPayments.length === 0) {
            return failure.response;
        }
        const paymentResult = paidPayments[paidPayments.length - 1];

        // Buka isolir (bila semua lunas), struk WhatsApp, notifikasi & email — sama untuk semua jalur pembayaran
        // Struk & notifikasi per tagihan yang dilunasi; status isolir dari pemanggilan terakhir
        let restoreInfo = { outstanding: [], restored: false };
        for (const pay of paidPayments) {
            restoreInfo = await afterPaymentCompleted({
                username: body.username, ownerId: pay.ownerId, payment: pay,
                customer: customer ? { id: customer.id, name: customer.name, email: customer.email } : null, source: 'manual',
            });
        }

        let partialError = null;
        if (failure) {
            try { partialError = (await failure.response.json())?.error || 'Sebagian periode gagal dibayar.'; } catch { partialError = 'Sebagian periode gagal dibayar.'; }
        }
        return NextResponse.json({
            success: true,
            payment: paymentResult,
            payments: paidPayments,
            totalPaid: paidPayments.reduce((t, p) => t + (Number(p.amount) || 0), 0),
            partialError,
            outstandingInvoices: restoreInfo.outstanding,
            connectionRestored: restoreInfo.restored
        });
    } catch (error) {
        console.error('Payment Error:', error);
        return NextResponse.json({ error: 'Gagal mencatat pembayaran.' }, { status: 500 });
    }
}

export async function DELETE(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
            return unauthorizedResponse();
        }

        const body = await request.json();
        const { ids } = body;

        if (!ids || !Array.isArray(ids) || ids.length === 0) {
            return NextResponse.json({ error: 'Pilih minimal satu data.' }, { status: 400 });
        }

        // Pembayaran yang sudah lunas tidak bisa dihapus
        const where = { id: { in: ids }, status: { notIn: ['completed', 'paid'] } };
        if (user.role !== 'superadmin') {
            where.ownerId = user.id;
        }

        const result = await db.payment.deleteMany({ where });

        if (result.count === 0) {
            return NextResponse.json({ message: 'No payments found to delete' }, { status: 404 });
        }

        return NextResponse.json({
            success: true,
            message: `Successfully deleted ${result.count} payments`
        });

    } catch (error) {
        console.error('Delete Error:', error);
        return NextResponse.json({ error: 'Gagal menghapus pembayaran.' }, { status: 500 });
    }
}

export async function PATCH(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || (user.role !== 'admin' && user.role !== 'superadmin' && user.role !== 'manager')) {
            return unauthorizedResponse();
        }

        const body = await request.json();
        const { ids, status, revertPaid } = body;

        if (!ids || !Array.isArray(ids) || ids.length === 0) {
            return NextResponse.json({ error: 'Pilih minimal satu data.' }, { status: 400 });
        }

        if (!status) {
            return NextResponse.json({ error: 'Status wajib diisi.' }, { status: 400 });
        }

        const ownerFilter = user.role !== 'superadmin'
            ? { ownerId: tenantOwnerId(user) }
            : {};

        let updatedCount = 0;

        if (status === 'completed') {
            const payments = await db.payment.findMany({
                where: {
                    id: { in: ids },
                    status: { not: 'completed' },
                    ...ownerFilter
                },
                select: { id: true, amount: true, username: true, ownerId: true }
            });

            if (payments.length > 0) {
                const paymentIds = payments.map(p => p.id);
                const usernames = [...new Set(payments.map(p => p.username))];

                const customers = await db.customer.findMany({
                    where: {
                        username: { in: usernames },
                        ...ownerFilter
                    },
                    include: {
                        agent: { select: COMMISSION_USER_SELECT },
                        technician: { select: COMMISSION_USER_SELECT }
                    }
                });

                const customerMap = new Map(
                    customers.map(c => [`${c.ownerId || ''}:${c.username}`, c])
                );

                const allCommissionsToCreate = [];

                for (const payment of payments) {
                    const customer = customerMap.get(`${payment.ownerId || ''}:${payment.username}`)
                        || customers.find(c => c.username === payment.username);

                    if (customer) {
                        allCommissionsToCreate.push(
                            ...buildCommissions(payment.amount, customer.agent, customer.technician)
                                .map(c => ({ ...c, paymentId: payment.id }))
                        );
                    }
                }

                await db.$transaction([
                    db.payment.updateMany({
                        where: { id: { in: paymentIds } },
                        data: { status: 'completed', date: new Date() }
                    }),
                    db.commission.deleteMany({
                        where: { paymentId: { in: paymentIds } }
                    }),
                    ...(allCommissionsToCreate.length > 0
                        ? [db.commission.createMany({ data: allCommissionsToCreate })]
                        : [])
                ]);

                updatedCount = payments.length;

                // Langkah setelah lunas (buka isolir, struk WA, notifikasi, email) untuk tiap tagihan yang dilunasi
                const completedAt = new Date();
                for (const p of payments) {
                    await afterPaymentCompleted({
                        username: p.username, ownerId: p.ownerId,
                        payment: { ...p, status: 'completed', date: completedAt }, source: 'bulk',
                    }).catch((e) => console.warn('[Payment PATCH] Langkah setelah lunas gagal:', e?.message));
                }
            }
        } else if (revertPaid === true && status === 'pending' && (user.role === 'admin' || user.role === 'superadmin')) {
            // Khusus Admin/Superadmin: batalkan status lunas kembali ke belum bayar (pending) & hapus komisi terkait
            const targetPaid = await db.payment.findMany({
                where: { id: { in: ids }, status: { in: ['completed', 'paid'] }, ...ownerFilter },
                select: { id: true }
            });
            if (targetPaid.length > 0) {
                const paidIds = targetPaid.map(p => p.id);
                await db.$transaction([
                    db.commission.deleteMany({ where: { paymentId: { in: paidIds } } }),
                    db.payment.updateMany({
                        where: { id: { in: paidIds } },
                        data: { status: 'pending' }
                    })
                ]);
                updatedCount = paidIds.length;
            }
        } else {
            // Tagihan yang sudah lunas tidak bisa diubah statusnya tanpa konfirmasi revertPaid
            const result = await db.payment.updateMany({
                where: { id: { in: ids }, status: { notIn: ['completed', 'paid'] }, ...ownerFilter },
                data: { status: status }
            });
            updatedCount = result.count;
        }

        return NextResponse.json({
            success: true,
            updatedCount,
            message: `Successfully processed ${updatedCount} payments`
        });

    } catch (error) {
        console.error('Update Error:', error);
        return NextResponse.json({ error: 'Gagal memperbarui pembayaran.' }, { status: 500 });
    }
}
