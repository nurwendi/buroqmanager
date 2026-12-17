import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { tenantOwnerId } from '@/lib/permissions';

const ALLOWED_PAYMENT_EDIT_ROLES = ['superadmin', 'admin', 'manager', 'editor'];
const FIELD_STAFF_ROLES = ['staff', 'agent', 'partner', 'technician'];

export async function PUT(request, { params }) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) {
            return unauthorizedResponse();
        }
        const isFieldTech = FIELD_STAFF_ROLES.includes(user.role);
        if (!ALLOWED_PAYMENT_EDIT_ROLES.includes(user.role) && !isFieldTech) {
            return NextResponse.json({ error: 'Anda tidak memiliki izin mengubah status/nominal tagihan secara langsung' }, { status: 403 });
        }

        const { id } = await params;
        const body = await request.json();
        const { status, amount, notes } = body;

        if (!status) {
            return NextResponse.json({ error: 'Status wajib diisi.' }, { status: 400 });
        }

        const currentPayment = await db.payment.findUnique({
            where: { id: id },
            include: { commissions: true }
        });

        if (!currentPayment) {
            return NextResponse.json({ error: 'Pembayaran tidak ditemukan.' }, { status: 404 });
        }

        const effectiveOwnerId = tenantOwnerId(user);
        if (user.role !== 'superadmin' && currentPayment.ownerId !== effectiveOwnerId) {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }

        if (isFieldTech) {
            // Teknisi hanya boleh menunda / membatalkan tunda tagihan untuk pelanggan yang ditugaskan kepadanya
            if (!['postponed', 'pending'].includes(status)) {
                return NextResponse.json({ error: 'Teknisi hanya dapat menunda atau membatalkan tunda tagihan.' }, { status: 403 });
            }
            const assignedCustomer = await db.customer.findFirst({
                where: {
                    username: currentPayment.username,
                    ...(effectiveOwnerId ? { ownerId: effectiveOwnerId } : {})
                },
                select: { agentId: true, technicianId: true }
            });
            if (!assignedCustomer || (assignedCustomer.agentId !== user.id && assignedCustomer.technicianId !== user.id)) {
                return NextResponse.json({ error: 'Pelanggan ini tidak ditugaskan kepada Anda.' }, { status: 403 });
            }
        }

        // Pembayaran yang sudah lunas tidak bisa diubah sama sekali
        if (['completed', 'paid'].includes(currentPayment.status)) {
            return NextResponse.json({ error: 'Pembayaran yang sudah lunas tidak bisa diubah.' }, { status: 400 });
        }
        // Tunda hanya untuk tagihan yang masih belum lunas
        if (status === 'postponed' && !['pending', 'unpaid', 'failed', 'challenge'].includes(currentPayment.status)) {
            return NextResponse.json({ error: 'Hanya tagihan yang belum lunas yang bisa ditunda.' }, { status: 400 });
        }
        // Pelunasan harus lewat menu Bayar (agar komisi & buka isolir otomatis tercatat)
        if (status === 'completed' || status === 'paid') {
            return NextResponse.json({ error: 'Gunakan menu Bayar untuk melunasi tagihan.' }, { status: 400 });
        }
        // Nominal tagihan tidak bisa diubah manual
        if (amount !== undefined && Number(amount) !== Number(currentPayment.amount)) {
            return NextResponse.json({ error: 'Nominal tagihan tidak bisa diubah.' }, { status: 400 });
        }
        const parsedAmount = currentPayment.amount;

        const updatedPayment = await db.payment.update({
            where: { id: id },
            data: {
                status: status,
                date: status === 'completed' ? new Date() : currentPayment.date,
                amount: parsedAmount,
                notes: notes !== undefined ? notes : currentPayment.notes
            },
            include: { commissions: true }
        });

        // Tunda bayar: tagihan TETAP ada dengan nomor & nominal yang sama (masih utang),
        // hanya dikecualikan dari isolir otomatis. Tidak ada lagi penyalinan ke bulan depan.

        return NextResponse.json({ success: true, payment: updatedPayment });
    } catch (error) {
        console.error('Update Error:', error);
        return NextResponse.json({ error: 'Gagal memperbarui pembayaran.' }, { status: 500 });
    }
}
