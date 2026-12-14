import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { getCustomerBillingSummary } from '@/lib/billing-summary';
import { isFieldStaff, tenantOwnerId } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

/**
 * GET /api/billing/summary?username=<pppoe>
 * Ringkasan tagihan per pelanggan. Pelanggan hanya bisa melihat miliknya sendiri.
 */
export async function GET(request) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();

    try {
        const { searchParams } = new URL(request.url);
        let username = searchParams.get('username');

        if (user.role === 'customer') {
            username = user.pppoeUsername || user.username;
        }
        if (!username) {
            return NextResponse.json({ error: 'username wajib diisi' }, { status: 400 });
        }

        const ownerId = user.role === 'superadmin' ? null : tenantOwnerId(user);

        const customer = await db.customer.findFirst({
            where: {
                OR: [{ username }, { customerId: username }],
                ...(ownerId ? { ownerId } : {})
            },
            select: { id: true, username: true, customerId: true, name: true, ownerId: true, agentId: true, technicianId: true }
        });
        if (!customer) {
            return NextResponse.json({ error: 'Pelanggan tidak ditemukan' }, { status: 404 });
        }

        // Petugas lapangan hanya untuk pelanggan tugasnya
        if (isFieldStaff(user) &&
            customer.agentId !== user.id && customer.technicianId !== user.id && !user.isTechnician) {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }

        const summary = await getCustomerBillingSummary(customer.username, customer.ownerId);
        return NextResponse.json({
            customer: { username: customer.username, customerId: customer.customerId, name: customer.name },
            ...summary
        });
    } catch (error) {
        console.error('[Billing Summary] Error:', error);
        return NextResponse.json({ error: 'Gagal memuat ringkasan tagihan' }, { status: 500 });
    }
}
