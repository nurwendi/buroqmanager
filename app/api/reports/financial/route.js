import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getUserFromRequest } from '@/lib/api-auth';
import db from '@/lib/db';
import { isTechnicianRole } from '@/lib/permissions';

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const month = parseInt(searchParams.get('month'));
        const year = parseInt(searchParams.get('year'));

        if (isNaN(month) || isNaN(year)) {
            return NextResponse.json({ error: 'Bulan dan tahun wajib diisi.' }, { status: 400 });
        }

        const currentUser = await getUserFromRequest(request);
        const isStaff = isTechnicianRole(currentUser);
        const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

        if (!currentUser || (!isStaff && !isAdmin)) {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }

        const ownerId = isAdmin ? (currentUser.role === 'admin' ? currentUser.id : null) : null;
        const staffId = isStaff ? currentUser.id : null;

        // 1. Fetch all payments for the period
        const where = { month, year };
        if (ownerId) where.ownerId = ownerId;

        // Teknisi: fetch their customers first to build the OR filter
        let staffCustomerMap = null;
        if (staffId) {
            const staffCustomers = await db.customer.findMany({
                where: {
                    ...(ownerId ? { ownerId } : {}),
                    technicianId: staffId
                },
                select: { username: true, customerId: true, name: true, technicianId: true }
            });
            staffCustomerMap = {};
            for (const c of staffCustomers) {
                staffCustomerMap[c.username] = c;
            }
            where.OR = [
                { commissions: { some: { userId: staffId } } },
                { username: { in: staffCustomers.map(c => c.username) } }
            ];
        }

        const payments = await db.payment.findMany({
            where,
            include: {
                commissions: {
                    include: {
                        user: {
                            select: { fullName: true }
                        }
                    }
                },
                owner: {
                    select: { username: true, fullName: true }
                }
            }
        });

        // Fetch customer details only for usernames present in these payments
        let customerMap = staffCustomerMap || {};
        if (!staffCustomerMap && payments.length > 0) {
            const paymentUsernames = [...new Set(payments.map(p => p.username).filter(Boolean))];
            const customers = await db.customer.findMany({
                where: {
                    ...(ownerId ? { ownerId } : {}),
                    username: { in: paymentUsernames }
                },
                select: { username: true, customerId: true, name: true, technicianId: true }
            });
            for (const c of customers) {
                customerMap[c.username] = c;
            }
        }

        // 2. Aggregate Data
        let totalRevenue = 0;
        let totalUnpaid = 0;
        let totalCommissions = 0;
        const methodBreakdown = {};
        const staffBreakdown = {};

        for (const p of payments) {
            const amount = parseFloat(p.amount);
            const isCompleted = p.status === 'completed';

            // Don't include EXPENSE in financial revenue logic
            if (p.method === 'EXPENSE' || p.method === 'expense') continue;

            if (isCompleted) {
                totalRevenue += amount;
                const method = p.method || 'cash';
                methodBreakdown[method] = (methodBreakdown[method] || 0) + amount;

                // Track users counted for this payment to avoid double revenue/count
                const usersCounted = new Set();

                // Commissions
                for (const c of p.commissions) {
                    // If viewing as agent, we only sum OUR commissions for the "Total Expenses" field?
                    // Actually, for an agent report, totalRevenue is the gross from their customers,
                    // and totalCommissions should be what THEY earned.
                    if (staffId && c.userId !== staffId) continue;
                    
                    const commAmount = Number(c.amount);
                    totalCommissions += commAmount;

                    if (!staffBreakdown[c.userId]) {
                        staffBreakdown[c.userId] = {
                            id: c.userId,
                            name: c.user?.fullName || c.username,
                            commission: 0,
                            revenue: 0,
                            count: 0
                        };
                    }
                    staffBreakdown[c.userId].commission += commAmount;

                    if (!usersCounted.has(c.userId)) {
                        staffBreakdown[c.userId].revenue += amount;
                        staffBreakdown[c.userId].count += 1;
                        usersCounted.add(c.userId);
                    }
                }
            } else if (p.status === 'pending') {
                totalUnpaid += amount;
            }
        }

        const ownerName = isStaff ? (currentUser.fullName || currentUser.username) :
            (payments.find(p => p.owner)?.owner?.fullName ||
             payments.find(p => p.owner)?.owner?.username ||
             (currentUser.role === 'admin' ? currentUser.fullName || currentUser.username : 'Global'));

        return NextResponse.json({
            ownerName,
            isStaffView: !!isStaff,
            isAgentView: !!isStaff, // alias sementara untuk aplikasi versi lama
            summary: {
                totalRevenue,
                totalUnpaid,
                totalCommissions,
                netIncome: isStaff ? totalCommissions : (totalRevenue - totalCommissions)
            },
            methodBreakdown,
            staffBreakdown: isStaff ? [] : Object.values(staffBreakdown),
            allPayments: payments.map(p => {
                const customer = customerMap[p.username] || {};
                return {
                    id: p.id,
                    invoiceNumber: p.invoiceNumber,
                    username: p.username,
                    customerNumber: customer.customerId || '-',
                    customerName: customer.name || p.username,
                    amount: p.amount,
                    method: p.method,
                    status: p.status,
                    date: p.date,
                    description: p.description,
                    agentName: p.commissions.find(c => c.role === 'technician')?.user?.fullName || p.commissions.find(c => c.role === 'technician')?.username || '-'
                };
            })
        });

    } catch (error) {
        console.error('Financial Report API Error:', error);
        return serverError(error);
    }
}
