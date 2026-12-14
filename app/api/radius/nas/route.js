
import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import db from '@/lib/db';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';

export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || (user.role !== 'superadmin' && user.role !== 'admin' && user.role !== 'manager' && user.role !== 'technician')) {
            return unauthorizedResponse();
        }

        const nasList = await db.nas.findMany({
            orderBy: { id: 'desc' }
        });
        const maskedList = nasList.map(nas => ({
            ...nas,
            secret: user.role === 'superadmin' ? nas.secret : '******'
        }));
        return NextResponse.json(maskedList);
    } catch (error) {
        console.error("Error fetching NAS:", error);
        return NextResponse.json({ error: 'Failed to fetch NAS list' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const body = await request.json();
        const user = await getUserFromRequest(request);
        if (!user || user.role !== 'superadmin') {
            return unauthorizedResponse();
        }

        // Validation: Required fields for FreeRADIUS
        if (!body.nasname || !body.secret) {
            return NextResponse.json({ error: 'nasname (IP) and secret are required' }, { status: 400 });
        }

        const existingNas = body.secret === '******'
            ? await db.nas.findUnique({ where: { nasname: body.nasname } })
            : null;
        const resolvedSecret = body.secret === '******' && existingNas ? existingNas.secret : body.secret;

        const newNas = await db.nas.upsert({
            where: { nasname: body.nasname },
            update: {
                shortname: body.shortname || null,
                type: body.type || 'other',
                ports: body.ports ? parseInt(body.ports) : null,
                secret: resolvedSecret,
                description: body.description || null,
                community: body.community || null,
                server: body.server || null
            },
            create: {
                nasname: body.nasname,
                shortname: body.shortname || null,
                type: body.type || 'other',
                ports: body.ports ? parseInt(body.ports) : null,
                secret: resolvedSecret,
                description: body.description || null,
                community: body.community || null,
                server: body.server || null
            }
        });

        return NextResponse.json(newNas, { status: 201 });
    } catch (error) {
        console.error("Error creating/updating NAS:", error);
        return NextResponse.json({ error: 'Failed to create NAS: ' + error.message }, { status: 500 });
    }
}

export async function DELETE(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || user.role !== 'superadmin') {
            return unauthorizedResponse();
        }

        const { searchParams } = new URL(request.url);
        const id = searchParams.get('id');

        if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

        await db.nas.delete({ where: { id: parseInt(id) } });

        return NextResponse.json({ success: true });
    } catch (error) {
        return serverError(error);
    }
}
