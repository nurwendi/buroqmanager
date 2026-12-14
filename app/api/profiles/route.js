import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';

export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) {
            return unauthorizedResponse();
        }

        const profiles = await db.profile.findMany({
            orderBy: { price: 'asc' }
        });

        return NextResponse.json(profiles);
    } catch (error) {
        return NextResponse.json({ error: 'Gagal memuat daftar profil.' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);

        if (!user || user.role !== 'superadmin') {
            return NextResponse.json({ error: 'Hanya superadmin yang bisa mengelola profil ini.' }, { status: 403 });
        }

        const body = await request.json();
        const { name, price, speedUp, speedDown, description } = body;

        const profile = await db.profile.create({
            data: {
                name,
                price: parseFloat(price),
                speedUp: parseInt(speedUp),
                speedDown: parseInt(speedDown),
                description,
                ownerId: null
            }
        });

        const rateLimitValue = `${parseInt(speedUp) || 0}k/${parseInt(speedDown) || 0}k`;

        await db.radGroupReply.create({
            data: {
                groupname: name,
                attribute: 'Mikrotik-Rate-Limit',
                op: '=',
                value: rateLimitValue
            }
        });

        return NextResponse.json({ success: true, profile });
    } catch (error) {
        console.error("Profile Create Error:", error);
        return NextResponse.json({ error: 'Gagal membuat profil.' }, { status: 500 });
    }
}

export async function DELETE(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || user.role !== 'superadmin') {
            return NextResponse.json({ error: 'Hanya superadmin yang bisa mengelola profil ini.' }, { status: 403 });
        }

        const { searchParams } = new URL(request.url);
        const id = searchParams.get('id');

        if (!id) return NextResponse.json({ error: 'ID wajib diisi.' }, { status: 400 });

        const profile = await db.profile.findUnique({ where: { id } });
        if (profile) {
            await db.radGroupReply.deleteMany({ where: { groupname: profile.name } });
            await db.radGroupCheck.deleteMany({ where: { groupname: profile.name } });
            await db.profile.delete({ where: { id } });
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json({ error: 'Gagal menghapus profil.' }, { status: 500 });
    }
}
