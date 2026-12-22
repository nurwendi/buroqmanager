import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getUserFromRequest } from '@/lib/api-auth';
import db from '@/lib/db';
import { getSharedRouterCache } from '@/lib/mikrotik';
import { refreshRouter } from '@/lib/router-poller';

export async function GET(request) {
    try {
        const currentUser = await getUserFromRequest(request);
        if (!currentUser) {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }

        const role = String(currentUser.role || '').toLowerCase();
        
        let whereClause = {};
        // IMPORTANT: For admin role, Customer.ownerId = admin's own id (currentUser.id).
        // currentUser.ownerId points to the superadmin parent — NOT the admin themselves.
        let ownerId = role === 'admin' ? currentUser.id : currentUser.ownerId;

        if (role === 'superadmin') {
            whereClause = {};
        } else if (role === 'admin') {
            whereClause = { ownerId: currentUser.id };
        } else if (role === 'technician') {
            whereClause = { technicianId: currentUser.id, ownerId: currentUser.ownerId };
        } else {
            // viewer or unauthorized
            whereClause = { ownerId: ownerId || 'impossible_id' };
        }

        if (!ownerId && role !== 'superadmin') {
           return NextResponse.json({
               totalCustomers: 0,
               activeCustomers: 0,
               routersCount: 0,
               monthlyRevenue: 0,
               onlineRouters: 0,
               routers: []
           });
        }

        // 1. Get Customers counts
        const customersList = await db.customer.findMany({
            where: whereClause,
            select: { username: true }
        });
        const totalCustomers = customersList.length;
        const activeCustomers = totalCustomers; 
        
        // For router PPP active count (case insensitive string match usually needed)
        const allowedUsernamesLower = new Set(customersList.map(c => c.username.toLowerCase()));

        // 2. Get Monthly Revenue (Scoped to current month)
        // Use Intl.DateTimeFormat for robust timezone-aware date components
        const now = new Date();
        const dFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', year: 'numeric', month: 'numeric' });
        const parts = dFmt.formatToParts(now);
        const currentMonth = parseInt(parts.find(p => p.type === 'month')?.value || '1') - 1; // 0-indexed
        const currentYear = parseInt(parts.find(p => p.type === 'year')?.value || '2026');

        let baseWhere = {};
        if (role !== 'superadmin') {
            baseWhere.ownerId = ownerId;
            if (role !== 'admin') {
                // Admins match all by ownerId, teknisi need exactly their subset of usernames
                const rawUsernames = customersList.map(c => c.username);
                baseWhere.username = { in: rawUsernames };
            }
        }

        const paymentWhereClauseMonth = {
            ...baseWhere,
            month: currentMonth,
            year: currentYear,
            method: { not: 'EXPENSE' },
            status: 'completed'
        };

        const [grossRevAgg, staffCommAgg, totalUnpaidRaw] = await Promise.all([
            db.payment.aggregate({
                _sum: { amount: true },
                where: paymentWhereClauseMonth
            }),
            db.commission.aggregate({
                _sum: { amount: true },
                where: { payment: paymentWhereClauseMonth }
            }),
            db.payment.aggregate({
                _sum: { amount: true },
                where: {
                    ...baseWhere,
                    status: 'pending',
                    method: { not: 'EXPENSE' }
                }
            })
        ]);

        const grossRevenue = Number(grossRevAgg._sum.amount || 0);
        const staffCommission = Number(staffCommAgg._sum.amount || 0);
        const netRevenue = grossRevenue - staffCommission;
        const monthlyRevenue = grossRevenue; // Backward compatibility
        const totalUnpaid = Number(totalUnpaidRaw._sum.amount || 0);

        // 3. Get Routers & Real-time PPPoE Active Count
        const config = await (await import('@/lib/config')).getConfig();
        const allConnections = config.connections || [];
        const targetConnections = currentUser.role === 'superadmin' 
           ? allConnections 
           : allConnections.filter((c) => c.ownerId === ownerId);

        let onlineRouters = 0;
        let pppoeActive = 0;
        
        // Data router dari cache bersama (diisi penjadwal tiap 20 dtk); bertanya langsung hanya jika cache kosong/kedaluwarsa
        const STALE_MS = 90000;
        const routers = await Promise.all(targetConnections.map(async (conn) => {
            try {
                let data = getSharedRouterCache(conn.id);
                const fresh = data && Array.isArray(data.active) && Date.now() - (data.activeTimestamp || 0) < STALE_MS;
                if (!fresh) data = await refreshRouter(conn, data);
                const res = data.resource || {};
                onlineRouters++;
                if (Array.isArray(data.active)) {
                    pppoeActive += data.active.filter((a) => a.name && allowedUsernamesLower.has(String(a.name).toLowerCase())).length;
                }
                return {
                    id: conn.id,
                    name: conn.name,
                    host: conn.host,
                    identity: data.identity || 'Unknown',
                    status: 'online',
                    cpuLoad: parseInt(res['cpu-load'] || '0'),
                    memoryUsed: parseInt(res['total-memory'] || '0') - parseInt(res['free-memory'] || '0'),
                    memoryTotal: parseInt(res['total-memory'] || '0'),
                };
            } catch (err) {
                return { id: conn.id, name: conn.name, host: conn.host, status: 'offline', cpuLoad: 0 };
            }
        }));

        // 4. Pending Approvals (Registrations & Payments)
        const [pendingRegs, pendingPaymentList, pendingRegistrationsCount, pendingPaymentsCount] = await Promise.all([
            db.registration.findMany({ where: { ...whereClause, status: 'pending' }, orderBy: { createdAt: 'desc' }, take: 10 }),
            db.payment.findMany({ where: { ...baseWhere, status: 'pending' }, orderBy: { date: 'desc' }, take: 10 }),
            db.registration.count({ where: { ...whereClause, status: 'pending' } }),
            db.payment.count({ where: { ...baseWhere, status: 'pending' } }),
        ]);

        const pendingPayments = [
            ...pendingRegs.map(r => ({
                id: r.id,
                name: r.name || r.username,
                customerName: r.name || r.username,
                type: 'registration',
                subType: r.type,
                date: r.createdAt,
                status: r.status
            })),
            ...pendingPaymentList.map(p => ({
                id: p.id,
                invoiceNumber: p.invoiceNumber,
                name: p.username,
                customerName: p.username,
                type: 'payment',
                amount: p.amount,
                date: p.date,
                status: p.status
            }))
        ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 10);

        // Petugas (dan admin sendiri) yang belum mengisi nomor HP: nomor ini dicetak di struk pembayaran
        let staffWithoutPhone = [];
        if (role === 'admin') {
            staffWithoutPhone = await db.user.findMany({
                where: { OR: [{ id: currentUser.id }, { ownerId: currentUser.id }], phone: '' },
                select: { id: true, username: true, fullName: true, role: true },
                orderBy: { username: 'asc' },
            }).catch(() => []);
        }

        return NextResponse.json({
            staffWithoutPhone,
            totalCustomers,
            activeCustomers,
            pppoeActive,
            pppoeOffline: Math.max(0, totalCustomers - pppoeActive),
            routersCount: targetConnections.length,
            onlineRouters,
            monthlyRevenue,
            grossRevenue,
            netRevenue,
            staffCommission,
            totalUnpaid,
            pendingCount: pendingRegistrationsCount + pendingPaymentsCount,
            pendingRegistrationsCount,
            pendingPaymentsCount,
            pendingPayments,
            routers: routers || []
        });

    } catch (error) {
        console.error('Error fetching admin stats:', error);
        return serverError(error);
    }
}
