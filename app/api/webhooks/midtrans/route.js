import { NextResponse } from 'next/server';
import db from '@/lib/db';
import crypto from 'crypto';
import { restoreIfFullyPaid } from '@/lib/billing-actions';
import { decryptSecret } from '@/lib/security';

export async function POST(request) {
    try {
        const data = await request.json();

        const {
            order_id,
            status_code,
            gross_amount,
            signature_key,
            transaction_status,
            fraud_status,
            payment_type
        } = data;

        if (!order_id) {
            return NextResponse.json({ message: 'Invalid data' }, { status: 400 });
        }

        const paymentLookupId = order_id.includes('-') ? order_id.split('-')[0] : order_id;
        let payment = await db.payment.findUnique({
            where: { id: paymentLookupId },
            include: {
                owner: {
                    include: {
                        gatewayConfig: true
                    }
                }
            }
        });

        if (!payment) {
            payment = await db.payment.findUnique({
                where: { id: order_id },
                include: {
                    owner: {
                        include: {
                            gatewayConfig: true
                        }
                    }
                }
            });
        }

        if (!payment) {
            console.error(`Payment not found for order_id: ${order_id}`);
            return NextResponse.json({ message: 'Payment not found' }, { status: 404 });
        }

        const config = payment.owner?.gatewayConfig;
        const plainServerKey = config?.serverKey ? decryptSecret(config.serverKey) : '';
        if (!config || !plainServerKey) {
            console.error(`Gateway config missing for order_id: ${order_id}`);
            return NextResponse.json({ message: 'Configuration error' }, { status: 500 });
        }

        // 1. Verify Constant-Time Signature
        const payload = `${order_id}${status_code}${gross_amount}${plainServerKey}`;
        const calculatedSignature = crypto.createHash('sha512').update(payload).digest('hex');

        const sigBuf = Buffer.from(String(signature_key || ''), 'utf8');
        const calcBuf = Buffer.from(calculatedSignature, 'utf8');
        if (sigBuf.length !== calcBuf.length || !crypto.timingSafeEqual(sigBuf, calcBuf)) {
            console.error(`Invalid signature for order_id: ${order_id}`);
            return NextResponse.json({ message: 'Invalid signature check' }, { status: 403 });
        }

        // 2. Verifikasi kecocokan nominal terhadap tagihan di database (cegah partial payment bypass)
        const paidNominal = Math.round(parseFloat(gross_amount));
        const expectedNominal = Math.round(Number(payment.amount));
        if (isNaN(paidNominal) || paidNominal < expectedNominal) {
            console.error(`[Midtrans Webhook] Nominal mismatch for ${order_id}: got ${paidNominal}, expected ${expectedNominal}`);
            return NextResponse.json({ message: 'Amount mismatch' }, { status: 400 });
        }

        // 3. Determine Status
        let newStatus = 'pending';
        if (transaction_status === 'capture') {
            if (fraud_status === 'challenge') {
                newStatus = 'challenge';
            } else if (fraud_status === 'accept') {
                newStatus = 'success';
            }
        } else if (transaction_status === 'settlement') {
            newStatus = 'success';
        } else if (transaction_status === 'cancel' || transaction_status === 'deny' || transaction_status === 'expire') {
            newStatus = 'failed';
        } else if (transaction_status === 'pending') {
            newStatus = 'pending';
        }

        // 4. Idempotency Guard: Jangan proses ulang atau men-downgrade tagihan yang sudah lunas
        const isAlreadyPaid = payment.status === 'completed' || payment.status === 'paid';
        if (isAlreadyPaid) {
            return NextResponse.json({ message: 'Already completed' });
        }

        // 5. Update Database secara atomik: hanya berlaku jika tagihan belum lunas.
        // Callback ganda/bersamaan akan mendapat count 0 sehingga komisi & notifikasi tidak dobel.
        const claim = await db.payment.updateMany({
            where: { id: payment.id, status: { notIn: ['completed', 'paid'] } },
            data: {
                gatewayStatus: transaction_status,
                status: newStatus === 'success' ? 'completed' : (newStatus === 'failed' ? 'failed' : 'pending'),
                paymentType: payment_type,
                date: newStatus === 'success' ? new Date() : payment.date
            }
        });
        if (claim.count === 0) {
            return NextResponse.json({ message: 'Already completed' });
        }

        // 6. Trigger Reactivation, Commission, and Notification if Success
        if (newStatus === 'success') {
            let pppoeUsername = payment.username;
            const customer = await db.customer.findFirst({
                where: {
                    OR: [
                        { customerId: payment.username },
                        { username: payment.username }
                    ],
                    ...(payment.ownerId ? { ownerId: payment.ownerId } : {})
                },
                include: { agent: true, technician: true }
            });

            if (customer) {
                pppoeUsername = customer.username;

                try {
                    const existingCommissions = await db.commission.count({ where: { paymentId: payment.id } });
                    if (existingCommissions === 0) {
                        const commissionsToCreate = [];
                        if (customer.agent && customer.technician && customer.agent.id === customer.technician.id) {
                            const unifiedRate = customer.agent.agentRate > 0 ? customer.agent.agentRate : (customer.technician.technicianRate || 0);
                            if (unifiedRate > 0) {
                                commissionsToCreate.push({
                                    paymentId: payment.id,
                                    userId: customer.agent.id,
                                    username: customer.agent.username,
                                    role: 'agent',
                                    rate: unifiedRate,
                                    amount: (payment.amount * unifiedRate) / 100
                                });
                            }
                        } else {
                            if (customer.agent && customer.agent.agentRate > 0) {
                                commissionsToCreate.push({
                                    paymentId: payment.id,
                                    userId: customer.agent.id,
                                    username: customer.agent.username,
                                    role: 'agent',
                                    rate: customer.agent.agentRate,
                                    amount: (payment.amount * customer.agent.agentRate) / 100
                                });
                            }
                            if (customer.technician && customer.technician.technicianRate > 0) {
                                commissionsToCreate.push({
                                    paymentId: payment.id,
                                    userId: customer.technician.id,
                                    username: customer.technician.username,
                                    role: 'technician',
                                    rate: customer.technician.technicianRate,
                                    amount: (payment.amount * customer.technician.technicianRate) / 100
                                });
                            }
                        }
                        if (commissionsToCreate.length > 0) {
                            await db.commission.createMany({ data: commissionsToCreate });
                        }
                    }
                } catch (commErr) {
                    console.error('[Webhook] Commission creation error:', commErr.message);
                }
            }

            try {
                const { restored, outstanding } = await restoreIfFullyPaid(pppoeUsername, payment.ownerId);

                const { sendTargetedNotificationByUsername } = await import('@/lib/notifications-db');
                await sendTargetedNotificationByUsername({
                    username: pppoeUsername,
                    title: 'Pembayaran Berhasil',
                    message: restored
                        ? `Terima kasih! Pembayaran tagihan ${payment.invoiceNumber.split('-')[0]} telah diterima. Semua tagihan lunas, koneksi Anda aktif kembali.`
                        : `Terima kasih! Pembayaran tagihan ${payment.invoiceNumber.split('-')[0]} telah diterima. Masih ada ${outstanding} tagihan belum lunas; koneksi aktif kembali setelah semua tagihan dibayar.`,
                    type: 'billing',
                    ownerId: payment.ownerId
                });
            } catch (notifyError) {
                console.error('[Webhook] Failed to restore connection or send notification:', notifyError.message);
            }
        }

        return NextResponse.json({ message: 'OK' });

    } catch (error) {
        console.error("Webhook error:", error);
        return NextResponse.json({ message: 'Internal Server Error' }, { status: 500 });
    }
}
