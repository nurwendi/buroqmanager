import { NextResponse } from 'next/server';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { updateUser, getUserById, getUserByUsername } from '@/lib/auth';

export async function GET(request) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();

    // Fetch fresh data from DB to get latest fields
    let fullUser = null;
    if (user.role === 'customer') {
        const db = (await import('@/lib/db')).default;
        fullUser = await db.customer.findUnique({
            where: { id: user.id }
        });
        if (fullUser) {
            fullUser.username = fullUser.customerId;
        }
    } else {
        fullUser = await getUserById(user.id);
    }

    if (!fullUser) {
        return unauthorizedResponse();
    }

    // Strip sensitive data
    const { passwordHash, password: rawPassword, ...safeUser } = fullUser;
    return NextResponse.json(safeUser);
}

export async function PUT(request) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();

    let body;
    try {
        body = await request.json();

        // Allowed fields for update
        const allowedFields = ['username', 'password', 'fullName', 'phone', 'email', 'address', 'coordinates', 'avatar', 'language', 'isAutoIsolationEnabled', 'autoIsolationDate', 'isolationType'];
        const updates = {};

        for (const field of allowedFields) {
            if (body[field] !== undefined) {
                // Parse numbers for date
                if (field === 'autoIsolationDate') {
                    updates[field] = parseInt(body[field]);
                } else if (field === 'isAutoIsolationEnabled') {
                    // Ensure boolean
                    updates[field] = body[field] === true || body[field] === 'true';
                } else {
                    updates[field] = body[field];
                }
            }
        }

        // Basic validation
        if (updates.username && updates.username.length < 3) {
            return NextResponse.json({ error: 'Username minimal 3 karakter.' }, { status: 400 });
        }
        if (updates.password && updates.password.length < 4) {
            return NextResponse.json({ error: 'Password minimal 4 karakter.' }, { status: 400 });
        }

        if (updates.username && user.role !== 'customer') {
            // Check authorization to change username
            if (user.role !== 'admin' && user.role !== 'superadmin') {
                // If the submitted username is different from current, deny
                const currentUserData = await getUserById(user.id);
                if (currentUserData.username !== updates.username) {
                    return NextResponse.json({ error: 'Hanya admin yang bisa mengubah username.' }, { status: 403 });
                }
            }

            // Check if username is taken by another user
            const existingUser = await getUserByUsername(updates.username);
            if (existingUser && existingUser.id !== user.id) {
                return NextResponse.json({ error: 'Username sudah dipakai.' }, { status: 409 });
            }
        }

        // Validate Auto Isolation Date
        if (updates.autoIsolationDate !== undefined) {
            if (updates.autoIsolationDate < 1 || updates.autoIsolationDate > 28) {
                return NextResponse.json({ error: 'Tanggal isolir otomatis harus antara 1 dan 28.' }, { status: 400 });
            }
        }

        if (user.role === 'customer') {
            const db = (await import('@/lib/db')).default;
            const customerUpdates = {};
            if (updates.fullName !== undefined) {
                const nm = String(updates.fullName || '').trim();
                if (nm.length < 2) return NextResponse.json({ error: 'Nama minimal 2 huruf.' }, { status: 400 });
                customerUpdates.name = nm.slice(0, 100);
            }
            if (updates.phone !== undefined) customerUpdates.phone = String(updates.phone).trim().slice(0, 20);
            if (updates.email !== undefined) {
                const em = String(updates.email || '').trim();
                if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
                    return NextResponse.json({ error: 'Format email tidak valid.' }, { status: 400 });
                }
                customerUpdates.email = em;
            }
            if (updates.address !== undefined) customerUpdates.address = updates.address;
            if (updates.coordinates !== undefined) {
                const c = String(updates.coordinates || '').trim();
                if (c && !/^-?\d{1,2}(\.\d+)?\s*,\s*-?\d{1,3}(\.\d+)?$/.test(c)) {
                    return NextResponse.json({ error: 'Format koordinat tidak valid (contoh: -6.2, 106.8).' }, { status: 400 });
                }
                customerUpdates.coordinates = c || null;
            }
            if (updates.avatar !== undefined) customerUpdates.avatar = updates.avatar;
            if (updates.language !== undefined) customerUpdates.language = updates.language;
            if (updates.password) {
                const bcrypt = await import('bcryptjs');
                customerUpdates.password = await bcrypt.hash(updates.password, 10);
            }

            const updatedCustomer = await db.customer.update({
                where: { id: user.id },
                data: customerUpdates
            });
            const { password: p, ...safeCust } = updatedCustomer;
            return NextResponse.json(safeCust);
        } else {
            // Staf: nama, no HP, email bisa diubah sendiri
            if (updates.fullName !== undefined) {
                const nm = String(updates.fullName || '').trim();
                if (nm.length < 2) return NextResponse.json({ error: 'Nama minimal 2 karakter.' }, { status: 400 });
                updates.fullName = nm.slice(0, 100);
            }
            if (updates.phone !== undefined) updates.phone = String(updates.phone || '').trim().slice(0, 20);
            if (updates.email !== undefined) {
                const em = String(updates.email || '').trim();
                if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
                    return NextResponse.json({ error: 'Format email tidak valid.' }, { status: 400 });
                }
                updates.email = em.slice(0, 120);
            }
            const updatedUser = await updateUser(user.id, updates);
            return NextResponse.json(updatedUser);
        }

    } catch (error) {
        console.error('Profile update error:', error);
        console.error('Request body:', body); // Log body object
        // Handle unique constraint violation (e.g. username taken)
        if (error.message.includes('Username already exists') || error.code === 'P2002') {
            return NextResponse.json({ error: 'Username sudah dipakai.' }, { status: 409 });
        }
        if (error.message === 'User not found') {
            return NextResponse.json({ error: 'User tidak ditemukan.' }, { status: 401 });
        }
        return NextResponse.json({ error: 'Gagal memperbarui profil.' }, { status: 500 });
    }
}
