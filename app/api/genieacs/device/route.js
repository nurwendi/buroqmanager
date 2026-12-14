import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { findDevices } from '@/lib/genieacs';
import { getUserFromRequest } from '@/lib/api-auth';
import db from '@/lib/db';

export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });

        const customer = await db.customer.findFirst({
            where: {
                OR: [
                    { customerId: user.username },
                    { username: user.username }
                ]
            },
            select: { username: true }
        });

        if (!customer?.username) {
            return NextResponse.json({ device: null });
        }

        const matched = await findDevices({ pppoeUsername: customer.username, limit: 5 });
        const cleanDbUser = customer.username.split('@')[0].trim().toLowerCase();
        const myDevice = matched.find(d => {
            const cleanRouterUser = (d.pppoe_user || '').split('@')[0].trim().toLowerCase();
            return cleanRouterUser === cleanDbUser;
        }) || null;

        return NextResponse.json({ device: myDevice });
    } catch (error) {
        return serverError(error);
    }
}
