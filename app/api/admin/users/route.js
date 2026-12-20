import { NextResponse } from 'next/server';
import { getUserFromRequest } from '@/lib/api-auth';
import { getUsers, createUser } from '@/lib/auth';
import { isOwner, isTechnicianRole } from '@/lib/permissions';

export async function GET(request) {
    try {
        const currentUser = await getUserFromRequest(request);
        if (!currentUser) {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }

        let filter = {};
        if (currentUser.role === 'admin') {
            // Admin sees only their own users and themselves
            filter = { 
                OR: [
                    { ownerId: currentUser.id },
                    { id: currentUser.id }
                ]
            };
        } else if (currentUser.role === 'superadmin') {
            // Superadmin sees all (or specific logic)
            // For now, no filter means all
        } else {
            // Other roles shouldn't be here (Middleware blocks them), but just in case
            filter = { id: currentUser.id }; // Can only see self
        }

        const users = await getUsers(filter);
        
        // Remove password hash and ensure we return what we need
        const safeUsers = users.map(({ passwordHash, ...user }) => ({
            ...user,
            // Ensure owner is flattened or available for display
            ownerName: user.owner?.username || null,
            agentNumber: user.staffNumber // alias sementara untuk aplikasi versi lama
        }));
        
        return NextResponse.json(safeUsers);
    } catch (error) {
        return NextResponse.json({ error: 'Gagal memuat daftar user.' }, { status: 500 });
    }
}

async function generateStaffId(db, ownerId, ownerPrefixInput = null) {
    let ownerPrefix = ownerPrefixInput;
    if (!ownerPrefix && ownerId) {
        const owner = await db.user.findUnique({
            where: { id: ownerId },
            select: { staffNumber: true }
        });
        ownerPrefix = owner?.staffNumber;
    }
    if (!ownerPrefix || ownerPrefix.trim() === '') {
        ownerPrefix = '01';
    }

    const existingStaff = await db.user.findMany({
        where: {
            ownerId,
            staffNumber: { startsWith: ownerPrefix }
        },
        select: { staffNumber: true }
    });

    let maxSeq = 0;
    for (const u of existingStaff) {
        if (u.staffNumber && u.staffNumber.length > ownerPrefix.length) {
            const seqPart = u.staffNumber.substring(ownerPrefix.length);
            const seq = parseInt(seqPart, 10);
            if (!isNaN(seq) && seq > maxSeq) {
                maxSeq = seq;
            }
        }
    }

    return `${ownerPrefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export async function POST(request) {
    try {
        const currentUser = await getUserFromRequest(request);
        if (!currentUser) {
            return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        }

        if (currentUser.role !== 'admin' && currentUser.role !== 'superadmin') {
            return NextResponse.json({ error: 'Hanya admin yang bisa menambah user.' }, { status: 403 });
        }

        const body = await request.json();
        // Petugas lapangan: role 'technician', satu tarif fee (technicianRate)
        if (body.staffNumber === undefined && body.agentNumber !== undefined) body.staffNumber = body.agentNumber;
        delete body.agentNumber; delete body.isAgent; delete body.agentRate;
        if (isTechnicianRole(body)) {
            body.role = 'technician';
            body.isTechnician = true;
            body.technicianRate = Number(body.technicianRate || 0);
        }
        const { radiusPool } = body;

        if (body.role === 'viewer') {
            return NextResponse.json({ error: 'Role viewer sudah tidak digunakan. Gunakan manager, editor, atau teknisi.' }, { status: 400 });
        }

        const db = (await import('@/lib/db')).default;

        // Security / Logic checks
        if (currentUser.role === 'admin') {
            // Admin cannot create other admins or superadmins
            if (isOwner(body)) {
                return NextResponse.json({ error: 'Admin tidak bisa membuat admin lain.' }, { status: 403 });
            }
            // Force ownerId to be the current admin
            body.ownerId = currentUser.id;

            // SCOPED USERNAME LOGIC: username@owner
            const adminUser = await db.user.findUnique({
                where: { id: currentUser.id },
                select: { username: true, staffNumber: true }
            });

            if (adminUser) {
                if (!body.username.includes('@')) {
                    body.username = `${body.username}@${adminUser.username}`;
                }
            }

            // Auto-generate standardized ID (ownerPrefix + 3-digit sequence) for manager, editor, staff
            if (!body.staffNumber || !body.staffNumber.trim()) {
                body.staffNumber = await generateStaffId(db, currentUser.id, adminUser?.staffNumber);
            }

        } else if (currentUser.role === 'superadmin') {
            if (body.role === 'admin' || body.role === 'superadmin') {
                // Admin is a top-level tenant owner
                body.ownerId = null;

                // Generate Numeric Admin ID (staffNumber) if not provided
                if (body.role === 'admin' && !body.staffNumber) {
                    const admins = await db.user.findMany({
                        where: { role: 'admin' },
                        select: { staffNumber: true }
                    });

                    let maxNum = 1; // Start at 01
                    for (const a of admins) {
                        const n = parseInt(a.staffNumber);
                        if (!isNaN(n) && n >= maxNum) {
                            maxNum = n + 1;
                        }
                    }
                    body.staffNumber = String(maxNum).padStart(2, '0');
                }
            } else {
                // Staff created by superadmin belongs to superadmin (unless explicit ownerId provided)
                body.ownerId = body.ownerId || currentUser.id;
                if (!body.staffNumber || !body.staffNumber.trim()) {
                    body.staffNumber = await generateStaffId(db, body.ownerId);
                }
            }
        }

        // Add radiusPool to the body if it exists in the destructured variables
        if (radiusPool !== undefined) {
            body.radiusPool = radiusPool;
        }

        const newUser = await createUser(body);
        return NextResponse.json(newUser);
    } catch (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
    }
}
