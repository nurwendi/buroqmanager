import { NextResponse } from 'next/server';
import { normalizeChatImageUrl } from '@/lib/chat-media';
import { getFirebaseMessaging } from '@/lib/firebase';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import db from '@/lib/db';
import { handlePushError } from '@/lib/notifications-db';

export const dynamic = 'force-dynamic';


async function sendChatPushNotifications(roomId, sender, content, imageUrl) {
    try {
        const messaging = getFirebaseMessaging();
        if (!messaging) return;

        const room = await db.chatRoom.findUnique({
            where: { id: roomId },
            select: { name: true, isGroup: true },
        });

        const members = await db.chatMember.findMany({
            where: {
                roomId,
                userId: { not: sender.id },
            },
            include: {
                user: {
                    select: { expoPushToken: true },
                },
            },
        });

        const tokens = members
            .map(m => m.user?.expoPushToken)
            .filter(t => t && typeof t === 'string' && !t.startsWith('ExponentPushToken['));

        if (tokens.length === 0) return;

        const senderName = sender.fullName || sender.username || 'Tim';
        const isGroupRoom = Boolean(room?.isGroup);
        const title = isGroupRoom
            ? `${room.name || 'Buroq Group'}`
            : `Pesan dari ${senderName}`;
        const bodyText = content
            ? (isGroupRoom ? `${senderName}: ${content}` : content)
            : (isGroupRoom ? `${senderName} mengirim gambar` : 'Mengirim gambar');

        await Promise.all(
            tokens.map(token =>
                messaging.send({
                    token,
                    // Data-only: aplikasi yang menampilkan notifikasi (dengan tombol "Balas" & "Tandai dibaca").
                    // Prioritas tinggi agar tetap dibangunkan saat aplikasi ditutup.
                    // PENTING: jangan pakai kunci "title"/"message"/"body" — Expo otomatis menampilkannya
                    // sebagai notifikasi kedua TANPA tombol Balas (itu yang tersisa di panel notifikasi).
                    data: {
                        type: 'chat',
                        roomId: String(roomId),
                        chatTitle: String(title),
                        chatText: bodyText.slice(0, 180),
                    },
                    android: {
                        priority: 'high',
                        ttl: 24 * 60 * 60 * 1000,
                        collapseKey: `chat-${roomId}`,
                    },
                }).catch(err => handlePushError(err, token))
            )
        );
    } catch (err) {
        console.error('[chat-push] Error:', err.message);
    }
}

export async function GET(request, { params }) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();
    if (user.role === 'customer') {
        return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
    }

    try {
        const { id: roomId } = await params;
        const { searchParams } = new URL(request.url);
        const afterParam = searchParams.get('after');
        const afterDate = afterParam ? new Date(afterParam) : null;
        const isDelta = Boolean(afterDate && !isNaN(afterDate.getTime()));

        const membership = await db.chatMember.findUnique({
            where: { roomId_userId: { roomId, userId: user.id } },
        });

        if (!membership) {
            return NextResponse.json({ error: 'Anda bukan anggota ruang chat ini' }, { status: 403 });
        }

        const messageInclude = {
            sender: {
                select: {
                    id: true,
                    username: true,
                    fullName: true,
                    role: true,
                    isTechnician: true,
                    avatar: true,
                },
            },
            replyTo: {
                select: {
                    id: true,
                    content: true,
                    imageUrl: true,
                    senderId: true,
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
        };

        const [rawMessages, otherMembers] = await Promise.all([
            isDelta
                ? db.chatMessage.findMany({
                      where: { roomId, createdAt: { gt: afterDate } },
                      orderBy: { createdAt: 'asc' },
                      take: 100,
                      include: messageInclude,
                  })
                : db.chatMessage.findMany({
                      where: { roomId },
                      orderBy: { createdAt: 'desc' },
                      take: 100,
                      include: messageInclude,
                  }),
            db.chatMember.findMany({
                where: { roomId, userId: { not: user.id } },
                select: { lastReadAt: true },
            }),
        ]);

        const messages = isDelta ? rawMessages : rawMessages.reverse();

        // Only write lastReadAt on initial open or when new incoming messages arrived
        if (!isDelta || messages.some((m) => m.senderId !== user.id)) {
            await db.chatMember.update({
                where: { id: membership.id },
                data: { lastReadAt: new Date() },
            });
        }

        const maxReadTs = otherMembers.reduce((latest, m) => {
            if (!m.lastReadAt) return latest;
            const t = new Date(m.lastReadAt).getTime();
            return t > latest ? t : latest;
        }, 0);

        const withSignedImages = (m) => m && ({
            ...m,
            imageUrl: normalizeChatImageUrl(m.imageUrl),
            replyTo: m.replyTo ? { ...m.replyTo, imageUrl: normalizeChatImageUrl(m.replyTo.imageUrl) } : m.replyTo,
        });

        return NextResponse.json({
            messages: messages.map(withSignedImages),
            isDelta,
            otherLastReadAt: maxReadTs ? new Date(maxReadTs).toISOString() : null,
        });
    } catch (error) {
        console.error('Error fetching messages:', error);
        return NextResponse.json({ error: 'Gagal memuat pesan' }, { status: 500 });
    }
}

export async function POST(request, { params }) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();
    if (user.role === 'customer') {
        return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
    }

    try {
        const { id: roomId } = await params;
        const body = await request.json();
        const content = (body?.content || '').trim();
        // Hanya gambar yang diunggah lewat /api/chat/upload yang diterima (bukan URL luar sembarang)
        const rawImage = typeof body?.imageUrl === 'string' ? body.imageUrl : null;
        const imageUrl = rawImage && /^\/(?:uploads\/chat|api\/chat\/image)\//.test(rawImage) ? normalizeChatImageUrl(rawImage) : null;
        const replyToId = body?.replyToId || null;

        if (!content && !imageUrl) {
            return NextResponse.json({ error: 'Pesan atau gambar tidak boleh kosong' }, { status: 400 });
        }

        const membership = await db.chatMember.findUnique({
            where: { roomId_userId: { roomId, userId: user.id } },
        });

        if (!membership) {
            return NextResponse.json({ error: 'Anda bukan anggota ruang chat ini' }, { status: 403 });
        }

        const [message] = await db.$transaction([
            db.chatMessage.create({
                data: {
                    roomId,
                    senderId: user.id,
                    content,
                    imageUrl,
                    ...(replyToId ? { replyToId } : {}),
                },
                include: {
                    sender: {
                        select: {
                            id: true,
                            username: true,
                            fullName: true,
                            role: true,
                            isTechnician: true,
                            avatar: true,
                        },
                    },
                    replyTo: {
                        select: {
                            id: true,
                            content: true,
                            imageUrl: true,
                            senderId: true,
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
            }),
            db.chatRoom.update({
                where: { id: roomId },
                data: { updatedAt: new Date() },
            }),
            db.chatMember.update({
                where: { id: membership.id },
                data: { lastReadAt: new Date() },
            }),
        ]);

        sendChatPushNotifications(roomId, user, content, imageUrl);

        return NextResponse.json({ message: { ...message, imageUrl: normalizeChatImageUrl(message.imageUrl) } }, { status: 201 });
    } catch (error) {
        console.error('Error sending message:', error);
        return NextResponse.json({ error: 'Gagal mengirim pesan' }, { status: 500 });
    }
}

export async function DELETE(request, { params }) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();
    if (user.role === 'customer') {
        return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
    }

    try {
        const { id: roomId } = await params;
        const { searchParams } = new URL(request.url);
        const messageId = searchParams.get('messageId');

        if (!messageId) {
            return NextResponse.json({ error: 'ID pesan wajib diisi' }, { status: 400 });
        }

        const msg = await db.chatMessage.findUnique({
            where: { id: messageId },
        });

        if (!msg || msg.roomId !== roomId) {
            return NextResponse.json({ error: 'Pesan tidak ditemukan' }, { status: 404 });
        }

        // Siapa boleh menghapus:
        //  - pengirim pesan itu sendiri (selalu)
        //  - grup besar (semua admin, tanpa pemilik): hanya superadmin
        //  - grup kecil (grup milik satu admin): hanya admin pemilik grup
        //  - chat pribadi: hanya pengirim
        const room = await db.chatRoom.findUnique({ where: { id: roomId }, select: { isGroup: true, ownerId: true } });
        const isSender = msg.senderId === user.id;
        const isModerator = !!room?.isGroup && (
            room.ownerId ? (user.role === 'admin' && user.id === room.ownerId) : user.role === 'superadmin'
        );
        if (!isSender && !isModerator) {
            return NextResponse.json({
                error: !room?.isGroup
                    ? 'Di chat pribadi, pesan hanya bisa dihapus oleh pengirimnya.'
                    : room.ownerId
                        ? 'Pesan di grup ini hanya bisa dihapus oleh pengirim atau admin pemilik grup.'
                        : 'Pesan di grup besar hanya bisa dihapus oleh pengirim atau superadmin.',
            }, { status: 403 });
        }

        await db.chatMessage.delete({
            where: { id: messageId },
        });

        return NextResponse.json({ success: true, deletedId: messageId });
    } catch (error) {
        console.error('Error deleting message:', error);
        return NextResponse.json({ error: 'Gagal menghapus pesan' }, { status: 500 });
    }
}
