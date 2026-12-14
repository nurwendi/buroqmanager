import { NextResponse } from 'next/server';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import db from '@/lib/db';

export const dynamic = 'force-dynamic';

const STAFF_ROLES = ['admin', 'superadmin', 'staff', 'technician', 'manager', 'editor', 'agent', 'partner'];

// Cache group-membership sync for 60s per tenant so polling never writes on every GET
const groupSyncCache = new Map();
const GROUP_SYNC_TTL_MS = 60 * 1000;

function getTenantOwnerId(user) {
    // Gunakan null agar semua staff/teknisi/admin di bawah superadmin bisa saling berkomunikasi lintas divisi
    return null;
}

async function ensurePinnedGroupChat(tenantOwnerId) {
    const cacheKey = tenantOwnerId || '__global__';
    const now = Date.now();
    const cached = groupSyncCache.get(cacheKey);
    if (cached && now - cached.ts < GROUP_SYNC_TTL_MS) {
        return cached.teamUsers;
    }

    const teamWhere = { role: { not: 'customer' } };

    const teamUsers = await db.user.findMany({
        where: teamWhere,
        select: {
            id: true,
            username: true,
            fullName: true,
            role: true,
            isTechnician: true,
            avatar: true,
        },
        orderBy: [{ role: 'asc' }, { fullName: 'asc' }, { username: 'asc' }],
    });

    let pinnedGroup = await db.chatRoom.findFirst({
        where: {
            isGroup: true,
            isPinned: true,
            ownerId: tenantOwnerId,
        },
    });

    if (!pinnedGroup) {
        pinnedGroup = await db.chatRoom.create({
            data: {
                name: 'Grup Teknisi & Admin',
                isGroup: true,
                isPinned: true,
                ownerId: tenantOwnerId,
            },
        });
    }

    if (teamUsers.length > 0) {
        await db.chatMember.createMany({
            data: teamUsers.map((u) => ({
                roomId: pinnedGroup.id,
                userId: u.id,
            })),
            skipDuplicates: true,
        });
    }

    groupSyncCache.set(cacheKey, { ts: now, teamUsers });
    return teamUsers;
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

        const tenantOwnerId = getTenantOwnerId(user);
        const teamUsers = await ensurePinnedGroupChat(tenantOwnerId);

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

                // Fast skip: if there is no message newer than lastReadAt, unreadCount is guaranteed 0 without hitting DB!
                let unreadCount = 0;
                if (
                    myMembership &&
                    lastMsg &&
                    lastMsg.senderId !== user.id &&
                    new Date(lastMsg.createdAt).getTime() > new Date(myMembership.lastReadAt).getTime()
                ) {
                    unreadCount = await db.chatMessage.count({
                        where: {
                            roomId: room.id,
                            senderId: { not: user.id },
                            createdAt: { gt: myMembership.lastReadAt },
                        },
                    });
                } else if (
                    myMembership &&
                    lastMsg &&
                    new Date(lastMsg.createdAt).getTime() > new Date(myMembership.lastReadAt).getTime()
                ) {
                    // Last message was mine, check if any other unread exists after lastReadAt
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

                const displayName = room.isGroup
                    ? room.name || 'Grup Teknisi & Admin'
                    : otherMembers[0]?.fullName || otherMembers[0]?.username || 'Direct Message';

                return {
                    id: room.id,
                    name: displayName,
                    isGroup: room.isGroup,
                    isPinned: room.isPinned,
                    avatar: room.isGroup ? null : (otherMembers[0]?.avatar || null),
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

        return NextResponse.json({
            rooms: formattedRooms,
            teamMembers: teamUsers.filter((u) => u.id !== user.id),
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

        const tenantOwnerId = getTenantOwnerId(user);
        const newRoom = await db.chatRoom.create({
            data: {
                isGroup: false,
                isPinned: false,
                ownerId: tenantOwnerId,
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
