import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import db from './db';
import { passwordFingerprint } from './security';

export async function getUsers(where = {}) {
    try {
        return await db.user.findMany({
            where: {
                username: {
                    not: 'system'
                },
                ...where
            },
            include: {
                owner: {
                    select: { username: true } // Include owner name for display
                }
            }
        });
    } catch (error) {
        console.error('Error fetching users:', error);
        return [];
    }
}



export async function getUserByUsername(username) {
    return await db.user.findUnique({
        where: { username }
    });
}

export async function getUserById(id) {
    return await db.user.findUnique({
        where: { id }
    });
}

export async function createUser(userData) {
    const existing = await getUserByUsername(userData.username);
    if (existing) {
        throw new Error('Username already exists');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(userData.password, salt);

    const newUser = await db.user.create({
        data: {
            username: userData.username,
            passwordHash,
            role: userData.role || 'staff',
            ownerId: userData.ownerId || null, // Multi-tenancy support
            isTechnician: userData.isTechnician || false,
            isAgent: userData.isAgent !== undefined ? userData.isAgent : userData.role === 'technician',
            agentRate: Number(userData.agentRate) || 0,
            technicianRate: Number(userData.technicianRate) || 0,
            prefix: userData.prefix || '',
            fullName: userData.fullName || '',
            phone: userData.phone || '',
            address: userData.address || '',
            agentNumber: userData.agentNumber || '',

            radiusPool: userData.radiusPool || ''
        }
    });

    const { passwordHash: _, ...userWithoutPass } = newUser;
    return userWithoutPass;
}

const ALLOWED_USER_UPDATE_FIELDS = [
    'username',
    'role',
    'isTechnician',
    'isAgent',
    'agentRate',
    'technicianRate',
    'prefix',
    'fullName',
    'phone',
    'email',
    'address',
    'avatar',
    'agentNumber',
    'ownerId',
    'language',
    'expoPushToken',
    'radiusPool',
    'isAutoIsolationEnabled',
    'autoIsolationDate',
    'isolationType'
];

export async function updateUser(id, updates) {
    const updateData = {};

    for (const field of ALLOWED_USER_UPDATE_FIELDS) {
        if (updates[field] !== undefined) {
            updateData[field] = updates[field];
        }
    }

    // Handle password update
    if (updates.password) {
        const salt = await bcrypt.genSalt(10);
        updateData.passwordHash = await bcrypt.hash(updates.password, salt);
    }

    // Ensure numeric types
    if (updateData.agentRate !== undefined) updateData.agentRate = Number(updateData.agentRate);
    if (updateData.technicianRate !== undefined) updateData.technicianRate = Number(updateData.technicianRate);
    if (updateData.autoIsolationDate !== undefined) updateData.autoIsolationDate = Number(updateData.autoIsolationDate);

    try {
        const updatedUser = await db.user.update({
            where: { id },
            data: updateData
        });
        const { passwordHash: _, ...userWithoutPass } = updatedUser;
        return userWithoutPass;
    } catch (error) {
        if (error.code === 'P2025') {
            throw new Error('User not found');
        }
        throw error;
    }
}

export async function deleteUser(id) {
    try {
        await db.user.delete({
            where: { id }
        });
        return true;
    } catch (error) {
        throw new Error('User not found or could not be deleted');
    }
}

export async function verifyPassword(username, password) {
    let user = await getUserByUsername(username);
    if (!user && username && username.trim() !== '') {
        user = await db.user.findFirst({
            where: {
                agentNumber: {
                    equals: username.trim(),
                    mode: 'insensitive'
                }
            }
        });
    }
    if (!user) return false;

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (isValid) {
        const { passwordHash, ...userWithoutPass } = user;
        return { ...userWithoutPass, _passwordFingerprint: passwordFingerprint(passwordHash) };
    }
    return false;
}

// Initialize default superadmin if no users exist
(async () => {
    try {
        const count = await db.user.count();
        if (count === 0) {
            console.log('Initializing default superadmin user...');
            // Password awal acak (atau dari INITIAL_SUPERADMIN_PASSWORD) - tidak ada lagi kredensial default publik
            const initialPassword = process.env.INITIAL_SUPERADMIN_PASSWORD ||
                randomBytes(12).toString('base64url');
            await createUser({
                username: 'superadmin',
                password: initialPassword,
                role: 'superadmin'
            });
            console.log('Default superadmin created: superadmin / ' + initialPassword + ' (SEGERA ganti password ini)');
        } else {
            // Check if any superadmin exists, if not maybe promote existing admin?
            // For now, let's assume if users exist, we don't mess with them automatically
            // unless we want to ensure at least one superadmin.
            const saCount = await db.user.count({ where: { role: 'superadmin' } });
            if (saCount === 0) {

            }
        }
    } catch (e) {
        // DB might not be ready yet
        // console.error('Init user error:', e);
    }
})();
