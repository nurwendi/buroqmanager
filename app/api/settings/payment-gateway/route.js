import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { encryptSecret, decryptSecret } from '@/lib/security';

export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
            return unauthorizedResponse();
        }

        const ownerId = user.id;

        const config = await db.paymentGatewayConfig.findUnique({
            where: { ownerId: ownerId },
        });

        if (!config) {
            return NextResponse.json({ config: null });
        }

        const plainClientKey = decryptSecret(config.clientKey || '');
        const plainServerKey = decryptSecret(config.serverKey || '');

        const maskedConfig = {
            ...config,
            clientKey: plainClientKey ? '***************' + plainClientKey.slice(-4) : '',
            serverKey: plainServerKey ? '***************' + plainServerKey.slice(-4) : '',
            webhookSecret: undefined
        };

        return NextResponse.json({ config: maskedConfig });
    } catch (error) {
        console.error("Error fetching gateway config:", error);
        return NextResponse.json({ error: 'Terjadi kesalahan di server. Coba lagi beberapa saat.' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
            return unauthorizedResponse();
        }

        const { merchantId, clientKey, serverKey, isSandbox, provider } = await request.json();
        const ownerId = user.id;

        const existing = await db.paymentGatewayConfig.findUnique({
            where: { ownerId }
        });

        const resolvedClientPlain = clientKey && clientKey.includes('***') && existing
            ? decryptSecret(existing.clientKey || '')
            : (clientKey || '');
        const resolvedServerPlain = serverKey && serverKey.includes('***') && existing
            ? decryptSecret(existing.serverKey || '')
            : (serverKey || '');

        const encryptedClientKey = resolvedClientPlain ? encryptSecret(resolvedClientPlain) : '';
        const encryptedServerKey = resolvedServerPlain ? encryptSecret(resolvedServerPlain) : '';

        await db.paymentGatewayConfig.upsert({
            where: { ownerId: ownerId },
            update: {
                merchantId,
                clientKey: encryptedClientKey,
                serverKey: encryptedServerKey,
                isSandbox: Boolean(isSandbox),
                provider: provider === 'tripay' ? 'tripay' : 'midtrans',
            },
            create: {
                ownerId,
                merchantId,
                clientKey: encryptedClientKey,
                serverKey: encryptedServerKey,
                isSandbox: Boolean(isSandbox),
                provider: provider === 'tripay' ? 'tripay' : 'midtrans',
            },
        });

        return NextResponse.json({ success: true, message: 'Payment gateway configuration saved.' });
    } catch (error) {
        console.error("Error saving gateway config:", error);
        return NextResponse.json({ error: 'Terjadi kesalahan di server. Coba lagi beberapa saat.' }, { status: 500 });
    }
}
