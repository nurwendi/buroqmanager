import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { verifyTripayCallbackSignature } from '@/lib/tripay';
import { restoreIfFullyPaid } from '@/lib/billing-actions';
import { decryptSecret } from '@/lib/security';

export async function POST(request) {
    try {
        const rawBody = await request.text();
        const callbackSignature = request.headers.get('x-callback-signature') || '';

        let data = {};
        try {
            data = JSON.parse(rawBody);
        } catch {
            return NextResponse.json({ success: false, message: 'Invalid JSON body' }, { status: 400 });
        }

        const {
            reference,
            merchant_ref,
            payment_method,
            status,
            paid_at,
            total_amount,
            amount_received
        } = data;

        if (!merchant_ref) {
            return NextResponse.json({ success: false, message: 'Missing merchant_ref' }, { status: 400 });
        }

        const paymentLookupId = merchant_ref.includes('-') ? merchant_ref.split('-')[0] : merchant_ref;
        const payment = await db.payment.findFirst({
            where: {
                OR: [
                    { id: paymentLookupId },
                    { id: merchant_ref },
                    { invoiceNumber: merchant_ref },
                    { invoiceNumber: paymentLookupId }
                ]
            },
            include: {
                owner: {
                    include: {
                        gatewayConfig: true
                    }
                }
            }
        });

        if (!payment) {
            console.error(`[Tripay Webhook] Payment not found for merchant_ref: ${merchant_ref}`);
            return NextResponse.json({ success: false, message: 'Payment record not found' }, { status: 404 });
        }

        const config = payment.owner?.gatewayConfig;
        const plainPrivateKey = config?.serverKey ? decryptSecret(config.serverKey) : '';
        if (!config || !plainPrivateKey) {
            console.error(`[Tripay Webhook] Gateway config / Private Key missing for owner: ${payment.ownerId}`);
            return NextResponse.json({ success: false, message: 'Gateway config missing' }, { status: 500 });
        }

        // 1. Verifikasi Signature HMAC-SHA256
        const isValid = verifyTripayCallbackSignature(rawBody, callbackSignature, plainPrivateKey);
        if (!isValid) {
            console.warn(`[Tripay Webhook] Signature mismatch for merchant_ref: ${merchant_ref}`);
            return NextResponse.json({ success: false, message: 'Invalid signature' }, { status: 403 });
        }

        // 2. Idempotency Guard: Abaikan jika sudah pernah lunas
        if (payment.status === 'completed' || payment.status === 'paid') {
            return NextResponse.json({ success: true, message: 'Already processed' });
        }

        // 3. Tangani Status Pembayaran
        if (status === 'PAID') {
            const paidNominal = Math.round(Number(total_amount ?? amount_received));
            const expectedNominal = Math.round(Number(payment.amount));
            // Tolak jika nominal tidak ada / tidak valid / kurang dari tagihan
            if (!Number.isFinite(paidNominal) || paidNominal <= 0 || paidNominal < expectedNominal) {
                console.error(`[Tripay Webhook] Nominal mismatch for ${merchant_ref}: got ${paidNominal}, expected ${expectedNominal}`);
                return NextResponse.json({ success: false, message: 'Amount mismatch' }, { status: 400 });
            }

            // Klaim atomik: hanya satu callback yang boleh mengubah status menjadi completed.
            // Callback ganda/bersamaan akan mendapat count 0 dan berhenti di sini (cegah komisi dobel).
            const claim = await db.payment.updateMany({
                where: { id: payment.id, status: { notIn: ['completed', 'paid'] } },
                data: {
                    status: 'completed',
                    gatewayStatus: 'settlement',
                    method: payment_method || 'tripay',
                    transactionId: reference || payment.transactionId,
                    date: paid_at ? new Date(paid_at * 1000) : new Date()
                }
            });
            if (claim.count === 0) {
                return NextResponse.json({ success: true, message: 'Already processed' });
            }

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
                    console.error('[Tripay Webhook] Commission error:', commErr.message);
                }
            }

            if (pppoeUsername) {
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
                } catch (err) {
                    console.warn(`[Tripay Webhook] Failed to auto-restore connection:`, err.message);
                }
            }

            return NextResponse.json({ success: true, message: 'Payment confirmed & marked as completed' });
        }

        if (status === 'EXPIRED' || status === 'FAILED') {
            await db.payment.updateMany({
                where: { id: payment.id, status: { notIn: ['completed', 'paid'] } },
                data: {
                    gatewayStatus: status.toLowerCase()
                }
            });
            return NextResponse.json({ success: true, message: `Status updated to ${status}` });
        }

        return NextResponse.json({ success: true, message: 'Callback received' });

    } catch (error) {
        console.error('[Tripay Webhook Error]:', error);
        return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
    }
}
