import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';

const ALLOWED_RADIUS_REPLY_ATTRS = new Set([
    'Framed-IP-Address',
    'Framed-IP-Netmask',
    'Framed-Pool',
    'Mikrotik-Rate-Limit',
    'Session-Timeout',
    'Idle-Timeout',
    'Acct-Interim-Interval',
    'Mikrotik-Group'
]);

export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || !['superadmin', 'admin', 'manager', 'technician'].includes(user.role)) {
            return unauthorizedResponse();
        }

        const where = {};
        if (user.role !== 'superadmin') {
            const ownerId = user.role === 'admin' ? user.id : user.ownerId;
            if (!ownerId) return NextResponse.json([]);

            const customerWhere = { ownerId };
            if (user.role === 'technician') {
                customerWhere.technicianId = user.id;
            }
            const customers = await db.customer.findMany({
                where: customerWhere,
                select: { username: true }
            });
            const allowedUsernames = customers.map(c => c.username);
            if (allowedUsernames.length === 0) {
                return NextResponse.json([]);
            }
            where.username = { in: allowedUsernames };
        }

        const users = await db.radCheck.findMany({
            where,
            distinct: ['username'],
            select: { username: true },
            orderBy: { username: 'asc' }
        });

        return NextResponse.json(users);
    } catch (error) {
        console.error("Error fetching Radius Users:", error);
        return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || !['superadmin', 'admin', 'manager', 'technician'].includes(user.role)) {
            return unauthorizedResponse();
        }

        const body = await request.json();
        const { username, password, attributes } = body;

        if (!username || !password) {
            return NextResponse.json({ error: 'Username and Password are required' }, { status: 400 });
        }

        // Isolasi multi-tenant: cegah pembuatan/penimpaan akun RADIUS milik tenant lain
        if (user.role !== 'superadmin') {
            const effectiveOwnerId = user.role === 'admin' ? user.id : user.ownerId;
            if (!effectiveOwnerId) {
                return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
            }

            const ownedByOtherTenant = await db.customer.findFirst({
                where: {
                    username,
                    ownerId: { not: effectiveOwnerId }
                },
                select: { id: true }
            });
            if (ownedByOtherTenant) {
                return NextResponse.json({ error: 'Forbidden: Username ini sudah digunakan pada tenant lain' }, { status: 403 });
            }

            const existingRad = await db.radCheck.findFirst({ where: { username }, select: { id: true } });
            if (existingRad) {
                const ownedByMe = await db.customer.findFirst({
                    where: { username, ownerId: effectiveOwnerId },
                    select: { id: true }
                });
                if (!ownedByMe) {
                    return NextResponse.json({ error: 'Forbidden: Akun RADIUS sudah ada dan bukan milik tenant Anda' }, { status: 403 });
                }
            }
        }

        const existingPw = await db.radCheck.findFirst({
            where: { username, attribute: 'Cleartext-Password' }
        });

        const check = existingPw
            ? await db.radCheck.update({
                where: { id: existingPw.id },
                data: { value: password }
            })
            : await db.radCheck.create({
                data: {
                    username,
                    attribute: 'Cleartext-Password',
                    op: ':=',
                    value: password
                }
            });

        if (attributes && Array.isArray(attributes)) {
            const replyData = attributes
                .filter(attr => attr.name && attr.value && (user.role === 'superadmin' || ALLOWED_RADIUS_REPLY_ATTRS.has(attr.name)))
                .map(attr => ({
                    username,
                    attribute: attr.name,
                    op: ['=', ':=', '+='].includes(attr.op) ? attr.op : '=',
                    value: String(attr.value)
                }));

            if (replyData.length > 0) {
                await db.radReply.createMany({ data: replyData });
            }
        }

        return NextResponse.json({ success: true, user: { id: check.id, username: check.username } }, { status: 201 });
    } catch (error) {
        console.error("Error creating Radius User:", error);
        return NextResponse.json({ error: 'Failed to create user' }, { status: 500 });
    }
}

export async function DELETE(request) {
    const user = await getUserFromRequest(request);
    if (!user || (user.role !== 'superadmin' && user.role !== 'admin')) {
        return unauthorizedResponse();
    }

    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');

    if (!username) return NextResponse.json({ error: 'Username required' }, { status: 400 });

    try {
        if (user.role !== 'superadmin') {
            const customer = await db.customer.findFirst({
                where: { username, ownerId: user.id },
                select: { id: true }
            });
            if (!customer) {
                return NextResponse.json({ error: 'Forbidden: User does not belong to your tenant' }, { status: 403 });
            }
        }

        await db.$transaction([
            db.radCheck.deleteMany({ where: { username } }),
            db.radReply.deleteMany({ where: { username } }),
            db.radUserGroup.deleteMany({ where: { username } })
        ]);

        return NextResponse.json({ success: true });
    } catch (e) {
        return NextResponse.json({ error: 'Failed to delete RADIUS user' }, { status: 500 });
    }
}
