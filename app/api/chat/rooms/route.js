import { NextResponse } from 'next/server';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import db from '@/lib/db';

export const dynamic = 'force-dynamic';

const STAFF_ROLES = ['admin', 'superadmin', 'staff', 'technician', 'manager', 'editor', 'agent', 'partner'];
const GLOBAL_GROUP_NAME = 'Buroq Group';
const GROUP_ICON_URL = '/uploads/buroq-group-icon.png';

// Cache group-membership sync for 60s so polling never writes on every GET
let globalSyncCache = { ts: 0, teamUsers: [] };
const tenantGroupSyncCache = new Map();
const GROUP_SYNC_TTL_MS = 60 * 1000;

function formatAdminGroupName(adminUser) {
    const raw = String(adminUser?.fullName || adminUser?.username || 'Admin').trim();
    if (!raw) return 'Admin Group';
    const capitalized = raw.charAt(0).toUpperCase() + raw.slice(1);
    return capitalized.endsWith(' Group') ? capitalized : `${capitalized} Group`;
}

function resolveUserAdminOwnerId(user, teamUsersById) {
    if (user.role === 'admin') return user.id;
    if (user.role !== 'superadmin' && user.ownerId) {
        const owner = teamUsersById.get(user.ownerId);
        if (owner && owner.role === 'admin') {
            return owner.id;
        }
    }
    return null;
}

async function ensurePinnedGroups(user) {
    const now = Date.now();
    let teamUsers = globalSyncCache.teamUsers;

    // 1. Sync Global "Buroq Group" (all non-customer users) + rename existing admin groups once per 60s
    if (!teamUsers.length || now - globalSyncCache.ts >= GROUP_SYNC_TTL_MS) {
        teamUsers = await db.user.findMany({
            where: { role: { not: 'customer' } },
            select: {
                id: true,
                username: true,
                fullName: true,
                role: true,
                isTechnician: true,
                avatar: true,
                ownerId: true,
            },
            orderBy: [{ role: 'asc' }, { fullName: 'asc' }, { username: 'asc' }],
        });

        let globalGroup = await db.chatRoom.findFirst({
            where: {
                isGroup: true,
                isPinned: true,
                ownerId: null,
            },
        });

        if (!globalGroup) {
            globalGroup = await db.chatRoom.create({
                data: {
                    name: GLOBAL_GROUP_NAME,
                    isGroup: true,
                    isPinned: true,
                    ownerId: null,
                },
            });
        } else if (globalGroup.name !== GLOBAL_GROUP_NAME) {
            globalGroup = await db.chatRoom.update({
                where: { id: globalGroup.id },
                data: { name: GLOBAL_GROUP_NAME },
            });
        }

        if (teamUsers.length > 0) {
            await db.chatMember.createMany({
                data: teamUsers.map((u) => ({
                    roomId: globalGroup.id,
                    userId: u.id,
                })),
                skipDuplicates: true,
            });
        }

        // Keep any existing per-admin pinned groups synced with "<Admin> Group" naming
        const byId = new Map(teamUsers.map((u) => [u.id, u]));
        const existingAdminGroups = await db.chatRoom.findMany({
            where: {
                isGroup: true,
                isPinned: true,
                ownerId: { not: null },
            },
            select: { id: true, name: true, ownerId: true },
        });

        for (const ag of existingAdminGroups) {
            const ownerAdmin = byId.get(ag.ownerId);
            if (ownerAdmin) {
                const expectedName = formatAdminGroupName(ownerAdmin);
                if (ag.name !== expectedName) {
                    await db.chatRoom.update({
                        where: { id: ag.id },
                        data: { name: expectedName },
                    });
                }
            }
        }

        globalSyncCache = { ts: now, teamUsers };
    }

    // 2. Sync current user's Per-Admin Group ("<Admin> Group", pinned #2 below Buroq Group)
    const teamUsersById = new Map(teamUsers.map((u) => [u.id, u]));
    const adminOwnerId = resolveUserAdminOwnerId(user, teamUsersById);

    if (adminOwnerId) {
        const lastTenantSync = tenantGroupSyncCache.get(adminOwnerId) || 0;
        if (now - lastTenantSync >= GROUP_SYNC_TTL_MS) {
            const adminUser = teamUsersById.get(adminOwnerId);
            const expectedAdminGroupName = formatAdminGroupName(adminUser);

            let adminGroup = await db.chatRoom.findFirst({
                where: {
                    isGroup: true,
                    isPinned: true,
                    ownerId: adminOwnerId,
                },
            });

            if (!adminGroup) {
                adminGroup = await db.chatRoom.create({
                    data: {
                        name: expectedAdminGroupName,
                        isGroup: true,
                        isPinned: true,
                        ownerId: adminOwnerId,
                    },
                });
            } else if (adminGroup.name !== expectedAdminGroupName) {
                adminGroup = await db.chatRoom.update({
                    where: { id: adminGroup.id },
                    data: { name: expectedAdminGroupName },
                });
            }

            const tenantMembers = teamUsers.filter(
                (u) => u.id === adminOwnerId || u.ownerId === adminOwnerId
            );

            if (tenantMembers.length > 0) {
                await db.chatMember.createMany({
                    data: tenantMembers.map((u) => ({
                        roomId: adminGroup.id,
                        userId: u.id,
                    })),
                    skipDuplicates: true,
                });
            }

            tenantGroupSyncCache.set(adminOwnerId, now);
        }
    }

    return teamUsers;
}

function getRoomSortPriority(room) {
    if (room.isGroup && room.isPinned && !room.ownerId) return 0; // #1 Top: Buroq Group
    if (room.isGroup && room.isPinned && room.ownerId) return 1;  // #2 Below: "<Admin> Group"
    if (room.isPinned) return 2;
    return 3;
}

export async function GET(request) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();
    if (user.role === 'customer' || !STAFF_ROLES.includes(user.role)) {
        return NextResponse.json({ error: 'Akses ditolak. Khusus internal tim.' }, { status: 403 });
    }

    try {
        const { searchParams } = new URL(request.url);
        const isSummary = searchParams.get('summary') === '1';

        // Ultra-lightweight badge endpoint (~1ms, no joins/avatars)
        if (isSummary) {
            const memberships = await db.chatMember.findMany({
                where: { userId: user.id },
                select: { roomId: true, lastReadAt: true },
            });
            if (memberships.length === 0) {
                return NextResponse.json({ totalUnread: 0 });
            }
            const counts = await Promise.all(
                memberships.map((m) =>
                    db.chatMessage.count({
                        where: {
                            roomId: m.roomId,
                            senderId: { not: user.id },
                            createdAt: { gt: m.lastReadAt },
                        },
                    })
                )
            );
            const totalUnread = counts.reduce((sum, c) => sum + c, 0);
            return NextResponse.json({ totalUnread });
        }

        const teamUsers = await ensurePinnedGroups(user);
        const teamUsersById = new Map(teamUsers.map((u) => [u.id, u]));

        const rooms = await db.chatRoom.findMany({
            where: {
                members: {
                    some: { userId: user.id },
                },
            },
            include: {
                members: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                username: true,
                                fullName: true,
                                role: true,
                                isTechnician: true,
                                avatar: true,
                            },
                        },
                    },
                },
                messages: {
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                    include: {
                        sender: {
                            select: {
                                id: true,
                                username: true,
                                fullName: true,
                                role: true,
                            },
                        },
                    },
                },
            },
            orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }],
        });

        const formattedRooms = await Promise.all(
            rooms.map(async (room) => {
                const myMembership = room.members.find((m) => m.userId === user.id);
                const lastMsg = room.messages[0] || null;

                let unreadCount = 0;
                if (
                    myMembership &&
                    lastMsg &&
                    new Date(lastMsg.createdAt).getTime() > new Date(myMembership.lastReadAt).getTime()
                ) {
                    unreadCount = await db.chatMessage.count({
                        where: {
                            roomId: room.id,
                            senderId: { not: user.id },
                            createdAt: { gt: myMembership.lastReadAt },
                        },
                    });
                }

                const otherMemberships = room.members.filter((m) => m.userId !== user.id);
                const otherMembers = otherMemberships.map((m) => m.user);
                const otherLastReadAt = otherMemberships.reduce((latest, m) => {
                    if (!m.lastReadAt) return latest;
                    const t = new Date(m.lastReadAt).getTime();
                    return t > latest ? t : latest;
                }, 0);

                let displayName;
                if (room.isGroup) {
                    if (room.isPinned && !room.ownerId) {
                        displayName = GLOBAL_GROUP_NAME;
                    } else if (room.isPinned && room.ownerId) {
                        const ownerAdmin = teamUsersById.get(room.ownerId);
                        displayName = ownerAdmin ? formatAdminGroupName(ownerAdmin) : (room.name || 'Admin Group');
                    } else {
                        displayName = room.name || GLOBAL_GROUP_NAME;
                    }
                } else {
                    displayName = otherMembers[0]?.fullName || otherMembers[0]?.username || 'Direct Message';
                }

                return {
                    id: room.id,
                    name: displayName,
                    isGroup: room.isGroup,
                    isPinned: room.isPinned,
                    ownerId: room.ownerId || null,
                    avatar: room.isGroup ? GROUP_ICON_URL : (otherMembers[0]?.avatar || null),
                    otherUser: room.isGroup ? null : (otherMembers[0] || null),
                    otherLastReadAt: otherLastReadAt ? new Date(otherLastReadAt).toISOString() : null,
                    memberCount: room.members.length,
                    members: room.members.map((m) => m.user),
                    lastMessage: lastMsg,
                    unreadCount,
                    updatedAt: room.updatedAt,
                };
            })
        );

        formattedRooms.sort((a, b) => {
            const pa = getRoomSortPriority(a);
            const pb = getRoomSortPriority(b);
            if (pa !== pb) return pa - pb;
            const ta = new Date(a.lastMessage?.createdAt || a.updatedAt || 0).getTime();
            const tb = new Date(b.lastMessage?.createdAt || b.updatedAt || 0).getTime();
            return tb - ta;
        });

        return NextResponse.json({
            rooms: formattedRooms,
            teamMembers: teamUsers
                .filter((u) => u.id !== user.id)
                .map(({ ownerId: _ownerId, ...rest }) => rest),
        });
    } catch (error) {
        console.error('Error fetching chat rooms:', error);
        return NextResponse.json({ error: 'Gagal memuat daftar chat' }, { status: 500 });
    }
}

export async function POST(request) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();
    if (user.role === 'customer' || !STAFF_ROLES.includes(user.role)) {
        return NextResponse.json({ error: 'Akses ditolak. Khusus internal tim.' }, { status: 403 });
    }

    try {
        const body = await request.json();
        const { targetUserId } = body;

        if (!targetUserId || targetUserId === user.id) {
            return NextResponse.json({ error: 'Target user tidak valid' }, { status: 400 });
        }

        const targetUser = await db.user.findUnique({
            where: { id: targetUserId },
            select: { id: true, username: true, fullName: true, role: true },
        });

        if (!targetUser) {
            return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
        }

        const existingRoom = await db.chatRoom.findFirst({
            where: {
                isGroup: false,
                AND: [
                    { members: { some: { userId: user.id } } },
                    { members: { some: { userId: targetUserId } } },
                ],
            },
        });

        if (existingRoom) {
            return NextResponse.json({ roomId: existingRoom.id });
        }

        const newRoom = await db.chatRoom.create({
            data: {
                isGroup: false,
                isPinned: false,
                ownerId: null,
                members: {
                    create: [{ userId: user.id }, { userId: targetUserId }],
                },
            },
        });

        return NextResponse.json({ roomId: newRoom.id }, { status: 201 });
    } catch (error) {
        console.error('Error creating chat room:', error);
        return NextResponse.json({ error: 'Gagal membuat percakapan' }, { status: 500 });
    }
}
