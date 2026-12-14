import { NextResponse } from 'next/server';
import { updateUser, deleteUser, getUserById } from '@/lib/auth';
import { getUserFromRequest, unauthorizedResponse, invalidateUserAuthCache } from '@/lib/api-auth';
import { isTechnicianRole } from '@/lib/permissions';

export async function PUT(request, { params }) {
    try {
        const currentUser = await getUserFromRequest(request);
        if (!currentUser) return unauthorizedResponse();

        const { id } = await params;
        const body = await request.json();

        const targetUser = await getUserById(id);
        if (!targetUser) {
            return NextResponse.json({ error: 'User tidak ditemukan.' }, { status: 404 });
        }

        if (body.role === 'viewer') {
            return NextResponse.json({ error: 'Role viewer sudah tidak digunakan. Gunakan manager, editor, atau teknisi.' }, { status: 400 });
        }

        // Sales & teknisi disatukan: role petugas selalu 'technician', merangkap agen & teknisi, satu tarif komisi
        if (isTechnicianRole(body)) {
            body.role = 'technician';
            body.isAgent = true;
            body.isTechnician = true;
            const rate = Number(body.technicianRate || body.agentRate || 0);
            body.agentRate = rate;
            body.technicianRate = rate;
        }

        if (currentUser.role !== 'superadmin' && currentUser.role !== 'admin') {
            if (currentUser.id !== id) {
                return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
            }
            const privilegedFields = [
                'role',
                'ownerId',
                'agentRate',
                'technicianRate',
                'isAgent',
                'isTechnician',
                'agentNumber',
                'prefix',
                'radiusPool'
            ];
            for (const field of privilegedFields) {
                delete body[field];
            }
        } else if (currentUser.role === 'admin') {
            if (targetUser.id !== currentUser.id && targetUser.ownerId !== currentUser.id) {
                return NextResponse.json({ error: 'User ini bukan milik akun Anda.' }, { status: 403 });
            }
            if (body.role === 'superadmin' || (targetUser.id !== currentUser.id && body.role === 'admin')) {
                return NextResponse.json({ error: 'Anda tidak bisa memberi role yang lebih tinggi dari role Anda.' }, { status: 403 });
            }
            delete body.ownerId;
        }

        const effectiveRole = body.role || targetUser.role;
        const effectiveOwnerId = targetUser.ownerId || (currentUser.role === 'admin' ? currentUser.id : null);
        if (
            ['manager', 'editor', 'staff', 'technician'].includes(effectiveRole) &&
            effectiveOwnerId &&
            (!targetUser.agentNumber || !targetUser.agentNumber.trim()) &&
            (!body.agentNumber || !body.agentNumber.trim())
        ) {
            const db = (await import('@/lib/db')).default;
            const owner = await db.user.findUnique({
                where: { id: effectiveOwnerId },
                select: { agentNumber: true }
            });
            const ownerPrefix = (owner?.agentNumber && owner.agentNumber.trim() !== '') ? owner.agentNumber : '01';
            const existingStaff = await db.user.findMany({
                where: {
                    ownerId: effectiveOwnerId,
                    agentNumber: { startsWith: ownerPrefix }
                },
                select: { agentNumber: true }
            });
            let maxSeq = 0;
            for (const u of existingStaff) {
                if (u.agentNumber && u.agentNumber.length > ownerPrefix.length) {
                    const seq = parseInt(u.agentNumber.substring(ownerPrefix.length), 10);
                    if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
                }
            }
            body.agentNumber = `${ownerPrefix}${String(maxSeq + 1).padStart(3, '0')}`;
        }

        if (body.username && targetUser.username !== body.username) {
            if (currentUser.role !== 'admin' && currentUser.role !== 'superadmin') {
                return NextResponse.json({ error: 'Hanya admin yang bisa mengubah username.' }, { status: 403 });
            }
        }

        if (typeof body.radiusPool !== 'undefined' && currentUser.role !== 'superadmin') {
            delete body.radiusPool;
        }

        const updatedUser = await updateUser(id, body);
        invalidateUserAuthCache(id);
        return NextResponse.json(updatedUser);
    } catch (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
    }
}

export async function DELETE(request, { params }) {
    try {
        const currentUser = await getUserFromRequest(request);
        if (!currentUser) return unauthorizedResponse();

        if (currentUser.role !== 'superadmin' && currentUser.role !== 'admin') {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }

        const { id } = await params;

        if (currentUser.id === id) {
            return NextResponse.json({ error: 'Anda tidak bisa menghapus akun Anda sendiri.' }, { status: 400 });
        }

        const targetUser = await getUserById(id);
        if (!targetUser) {
            return NextResponse.json({ error: 'User tidak ditemukan.' }, { status: 404 });
        }

        if (currentUser.role === 'admin' && targetUser.ownerId !== currentUser.id) {
            return NextResponse.json({ error: 'User ini bukan milik akun Anda.' }, { status: 403 });
        }

        await deleteUser(id);
        invalidateUserAuthCache(id);
        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
    }
}
