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
        const allowedFields = ['username', 'password', 'fullName', 'phone', 'address', 'avatar', 'language', 'isAutoIsolationEnabled', 'autoIsolationDate', 'isolationType'];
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
            return NextResponse.json({ error: 'Username must be at least 3 characters' }, { status: 400 });
        }
        if (updates.password && updates.password.length < 4) {
            return NextResponse.json({ error: 'Password must be at least 4 characters' }, { status: 400 });
        }

        if (updates.username && user.role !== 'customer') {
            // Check authorization to change username
            if (user.role !== 'admin' && user.role !== 'superadmin') {
                // If the submitted username is different from current, deny
                const currentUserData = await getUserById(user.id);
                if (currentUserData.username !== updates.username) {
                    return NextResponse.json({ error: 'Only admins can change usernames' }, { status: 403 });
                }
            }

            // Check if username is taken by another user
            const existingUser = await getUserByUsername(updates.username);
            if (existingUser && existingUser.id !== user.id) {
                return NextResponse.json({ error: 'Username already taken' }, { status: 409 });
            }
        }

        // Validate Auto Isolation Date
        if (updates.autoIsolationDate !== undefined) {
            if (updates.autoIsolationDate < 1 || updates.autoIsolationDate > 28) {
                return NextResponse.json({ error: 'Auto-isolation date must be between 1 and 28' }, { status: 400 });
            }
        }

        if (user.role === 'customer') {
            const db = (await import('@/lib/db')).default;
            const customerUpdates = {};
            if (updates.fullName !== undefined) customerUpdates.name = updates.fullName;
            if (updates.phone !== undefined) customerUpdates.phone = updates.phone;
            if (updates.address !== undefined) customerUpdates.address = updates.address;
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
            const updatedUser = await updateUser(user.id, updates);
            return NextResponse.json(updatedUser);
        }

    } catch (error) {
        console.error('Profile update error:', error);
        console.error('Request body:', body); // Log body object
        // Handle unique constraint violation (e.g. username taken)
        if (error.message.includes('Username already exists') || error.code === 'P2002') {
            return NextResponse.json({ error: 'Username already taken' }, { status: 409 });
        }
        if (error.message === 'User not found') {
            return NextResponse.json({ error: 'User does not exist' }, { status: 401 });
        }
        return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 });
    }
}
