import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { nextInvoiceNumber } from '@/lib/invoice-number';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { decryptSecret } from '@/lib/security';
import midtransClient from 'midtrans-client';
import { createTripayTransaction } from '@/lib/tripay';

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) {
            return unauthorizedResponse();
        }

        const { invoiceNumber, amount } = await request.json();

        if (!invoiceNumber) {
            return NextResponse.json({ error: 'Nomor invoice wajib diisi.' }, { status: 400 });
        }

        // 1. Resolve Customer and Owner details secara ketat sesuai tenant
        let ownerId = user.ownerId;
        let payerUsername = user.pppoeUsername || user.username;

        let customer = null;
        if (user.role === 'customer') {
            customer = await db.customer.findFirst({
                where: {
                    OR: [
                        ...(user.id ? [{ id: user.id }] : []),
                        { customerId: user.username },
                        { username: user.username }
                    ]
                },
                include: { profile: true }
            });
            if (!customer) {
                return NextResponse.json({ error: 'Data pelanggan tidak ditemukan.' }, { status: 404 });
            }
            ownerId = customer.ownerId || ownerId;
            payerUsername = customer.username;
        } else if (user.role === 'admin' || user.role === 'superadmin') {
            ownerId = user.id;
        } else {
            ownerId = user.ownerId;
        }

        if (!ownerId) {
            return NextResponse.json({ error: 'Akun ini belum terhubung ke pemilik usaha, pembayaran tidak bisa diproses.' }, { status: 400 });
        }

        // 2. Cari tagihan resmi di database (WAJIB milik pelanggan terkait jika role === 'customer')
        let existingInvoice = await db.payment.findFirst({
            where: {
                invoiceNumber: invoiceNumber,
                ownerId: ownerId,
                ...(user.role === 'customer' ? { username: payerUsername } : {})
            }
        });

        if (!existingInvoice && payerUsername) {
            existingInvoice = await db.payment.findFirst({
                where: {
                    username: payerUsername,
                    status: { notIn: ['completed', 'paid', 'merged', 'cancelled'] },
                    ownerId: ownerId
                },
                orderBy: { date: 'asc' } // tagihan paling lama dibayar dulu
            });
        }

        if (existingInvoice && (existingInvoice.status === 'completed' || existingInvoice.status === 'paid')) {
            return NextResponse.json({ error: 'Tagihan ini sudah lunas.' }, { status: 400 });
        }

        // KEAMANAN KRITIS: Pelanggan TIDAK BOLEH membuat invoice sendiri dengan nominal bebas!
        // Nominal WAJIB berasal dari existingInvoice di database atau harga paket resmi pelanggan.
        let finalAmount = 0;
        if (existingInvoice && existingInvoice.amount > 0) {
            finalAmount = Number(existingInvoice.amount);
        } else if (user.role === 'customer') {
            if (customer?.profile?.price && customer.profile.price > 0) {
                finalAmount = Number(customer.profile.price);
            } else {
                return NextResponse.json({
                    error: 'Tagihan aktif tidak ditemukan. Silakan hubungi Admin untuk menerbitkan tagihan.'
                }, { status: 404 });
            }
        } else {
            finalAmount = parseFloat(amount);
        }

        if (!finalAmount || isNaN(finalAmount) || finalAmount < 1000) {
            return NextResponse.json({ error: 'Nominal tagihan tidak valid.' }, { status: 400 });
        }

        // 3. Fetch & Decrypt Gateway Config
        const gatewayConfig = await db.paymentGatewayConfig.findUnique({
            where: { ownerId: ownerId },
        });

        const plainServerKey = gatewayConfig?.serverKey ? decryptSecret(gatewayConfig.serverKey) : '';
        const plainClientKey = gatewayConfig?.clientKey ? decryptSecret(gatewayConfig.clientKey) : '';

        if (!gatewayConfig || !plainServerKey) {
            return NextResponse.json({ error: 'Payment Gateway belum dikonfigurasi oleh Administrator.' }, { status: 400 });
        }

        // 4. Update / create payment record
        let paymentRecord = existingInvoice;
        const provider = gatewayConfig.provider || 'midtrans';

        if (paymentRecord) {
            paymentRecord = await db.payment.update({
                where: { id: paymentRecord.id },
                data: {
                    method: provider,
                    gatewayStatus: 'pending',
                    paymentProvider: provider
                }
            });
        } else {
            const now = new Date();
            paymentRecord = await db.payment.create({
                data: {
                    invoiceNumber: await nextInvoiceNumber({ ownerId, year: now.getFullYear(), month: now.getMonth(), customerId: customer?.customerId }),
                    username: payerUsername || 'guest',
                    amount: finalAmount,
                    method: provider,
                    status: 'pending',
                    month: now.getMonth(),
                    year: now.getFullYear(),
                    date: new Date(),
                    ownerId: ownerId,
                    gatewayStatus: 'pending',
                    paymentProvider: provider
                }
            });
        }

        const customerName = customer?.name || user.fullName || payerUsername || 'Pelanggan';
        const customerEmail = customer?.email || user.email || 'customer@buroq.net.id';
        const customerPhone = customer?.phone || user.phone || '08123456789';

        // 5. Eksekusi Pembayaran Sesuai Provider Terpilih (Tripay vs Midtrans)
        if (provider === 'tripay') {
            const tripayRes = await createTripayTransaction({
                apiKey: plainClientKey,
                privateKey: plainServerKey,
                merchantCode: gatewayConfig.merchantId,
                isSandbox: gatewayConfig.isSandbox,
                merchantRef: paymentRecord.invoiceNumber,
                amount: finalAmount,
                customerName,
                customerEmail,
                customerPhone,
                orderItems: [{
                    name: `Tagihan Internet #${paymentRecord.invoiceNumber}`,
                    price: Math.round(finalAmount),
                    quantity: 1
                }],
                returnUrl: `https://bbs.buroqnet.id/invoice/${paymentRecord.id}`
            });

            await db.payment.update({
                where: { id: paymentRecord.id },
                data: {
                    transactionId: tripayRes.reference,
                    paymentUrl: tripayRes.checkout_url
                }
            });

            return NextResponse.json({
                provider: 'tripay',
                reference: tripayRes.reference,
                redirect_url: tripayRes.checkout_url,
                paymentId: paymentRecord.id
            });
        }

        const snap = new midtransClient.Snap({
            isProduction: !gatewayConfig.isSandbox,
            serverKey: plainServerKey,
            clientKey: plainClientKey
        });

        const parameter = {
            transaction_details: {
                order_id: `${paymentRecord.id}-${Date.now()}`,
                gross_amount: Math.round(finalAmount)
            },
            customer_details: {
                first_name: customerName,
                email: customerEmail,
                phone: customerPhone,
            },
            item_details: [{
                id: paymentRecord.invoiceNumber,
                price: Math.round(finalAmount),
                quantity: 1,
                name: `Tagihan Internet ${paymentRecord.invoiceNumber}`
            }],
            callbacks: {
                finish: "myapp://payment-finish"
            }
        };

        const transaction = await snap.createTransaction(parameter);

        await db.payment.update({
            where: { id: paymentRecord.id },
            data: {
                transactionId: transaction.token,
                paymentUrl: transaction.redirect_url
            }
        });

        return NextResponse.json({
            provider: 'midtrans',
            token: transaction.token,
            redirect_url: transaction.redirect_url,
            paymentId: paymentRecord.id
        });

    } catch (error) {
        console.error("Error creating transaction:", error);
        return NextResponse.json({ error: 'Gagal memproses transaksi pembayaran' }, { status: 500 });
    }
}
