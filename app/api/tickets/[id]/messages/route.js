import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import db from '@/lib/db';
import { tenantOwnerId } from '@/lib/permissions';

// GET: Fetch all messages for a ticket and mark unread messages as read for the receiver
export async function GET(request, { params }) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();

    const { id: ticketId } = await params;

    try {
        const ticket = await db.ticket.findUnique({
            where: { id: ticketId }
        });

        if (!ticket) {
            return NextResponse.json({ error: 'Tiket tidak ditemukan.' }, { status: 404 });
        }

        // Authorization check
        if (user.role === 'customer' && ticket.customerId !== user.id) {
            return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
        }
        if (user.role !== 'superadmin' && user.role !== 'customer') {
            const effectiveOwnerId = tenantOwnerId(user);
            if (ticket.ownerId && effectiveOwnerId && ticket.ownerId !== effectiveOwnerId) {
                return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
            }
        }

        const messages = await db.ticketMessage.findMany({
            where: { ticketId },
            orderBy: { createdAt: 'asc' }
        });

        // Mark messages as read depending on who is reading
        // If customer is reading, mark staff/admin messages as read
        // If staff is reading, mark customer messages as read
        let updateWhere = {
            ticketId,
            isRead: false
        };

        if (user.role === 'customer') {
            updateWhere.senderType = { in: ['technician', 'admin'] };
        } else {
            updateWhere.senderType = 'customer';
        }

        await db.ticketMessage.updateMany({
            where: updateWhere,
            data: {
                isRead: true,
                readAt: new Date()
            }
        });

        return NextResponse.json(messages);
    } catch (error) {
        console.error(`[GET /api/tickets/${ticketId}/messages] Error:`, error);
        return NextResponse.json({ error: 'Gagal memuat pesan.' }, { status: 500 });
    }
}

// POST: Send a message within a ticket
export async function POST(request, { params }) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();

    const { id: ticketId } = await params;

    try {
        const body = await request.json();
        const { message } = body;

        if (!message || message.trim() === '') {
            return NextResponse.json({ error: 'Pesan tidak boleh kosong.' }, { status: 400 });
        }

        const ticket = await db.ticket.findUnique({
            where: { id: ticketId },
            include: { customer: true }
        });

        if (!ticket) {
            return NextResponse.json({ error: 'Tiket tidak ditemukan.' }, { status: 404 });
        }

        if (user.role !== 'superadmin' && user.role !== 'customer') {
            const effectiveOwnerId = tenantOwnerId(user);
            if (ticket.ownerId && effectiveOwnerId && ticket.ownerId !== effectiveOwnerId) {
                return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
            }
        }

        // Determine sender type and name
        let senderType = 'admin';
        let senderName = user.fullName || user.username || 'System Admin';

        if (user.role === 'customer') {
            if (ticket.customerId !== user.id) {
                return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
            }
            senderType = 'customer';
            senderName = ticket.customer.name;
        } else if (user.role === 'technician') {
            senderType = 'technician';
            // Only allow assigned technician or admin/superadmin to chat (or unassigned if customer belongs to them)
            if (ticket.technicianId !== user.id && !(ticket.technicianId === null && (ticket.customer?.technicianId === user.id || ticket.customer?.agentId === user.id))) {
                return NextResponse.json({ error: 'Tiket ini tidak ditugaskan kepada Anda.' }, { status: 403 });
            }
        } else if (user.role === 'agent' || user.role === 'partner') {
            senderType = 'technician'; // treat agent/partner as responder in logs/type for simplicity
            if (ticket.technicianId !== user.id && !(ticket.technicianId === null && (ticket.customer?.agentId === user.id || ticket.customer?.technicianId === user.id))) {
                return NextResponse.json({ error: 'Tiket ini tidak ditugaskan kepada Anda.' }, { status: 403 });
            }
        }

        // Auto-assign and update status upon staff reply
        if (senderType !== 'customer') {
            const updateData = {};
            if (ticket.status === 'open') {
                updateData.status = 'in_progress';
            }
            if (ticket.technicianId === null) {
                updateData.technicianId = user.id;
            }
            if (Object.keys(updateData).length > 0) {
                await db.ticket.update({
                    where: { id: ticketId },
                    data: updateData
                });
            }
        }

        // Create message
        const ticketMessage = await db.ticketMessage.create({
            data: {
                ticketId,
                senderType,
                senderId: user.id,
                senderName,
                message: message.trim()
            }
        });

        // Touch the ticket's updatedAt field to bubble it to the top of list
        await db.ticket.update({
            where: { id: ticketId },
            data: { updatedAt: new Date() }
        });

        // Trigger notifications to the relevant counterparty
        const { sendNotification } = await import('@/lib/notifications-db');
        const title = `Pesan Baru: ${ticket.ticketId}`;
        const previewText = message.length > 50 ? `${message.substring(0, 50)}...` : message;

        // 1. If customer sends a message -> notify assigned technician & owner/admin
        if (senderType === 'customer') {
            if (ticket.technicianId) {
                await sendNotification({
                    type: 'ticket_reply',
                    title,
                    message: `${senderName}: ${previewText}`,
                    ticketId: ticket.id,
                    ownerId: ticket.ownerId,
                    recipients: [{ userId: ticket.technicianId }]
                });
            }
        } 
        // 2. If staff (technician/agent) sends a message -> notify customer
        else if (senderType === 'technician') {
            await sendNotification({
                type: 'ticket_reply',
                title,
                message: `${senderName} (Staff): ${previewText}`,
                ticketId: ticket.id,
                ownerId: ticket.ownerId,
                recipients: [{ customerId: ticket.customerId }]
            });
        } 
        // 3. If Admin/Supervisor sends a message -> notify both Customer and Technician (Intervention)
        else if (senderType === 'admin') {
            const recipients = [{ customerId: ticket.customerId }];
            if (ticket.technicianId) {
                recipients.push({ userId: ticket.technicianId });
            }
            await sendNotification({
                type: 'ticket_reply',
                title: `Intervensi Supervisor: ${ticket.ticketId}`,
                message: `Supervisor: ${previewText}`,
                ticketId: ticket.id,
                ownerId: ticket.ownerId,
                recipients
            });
        }

        return NextResponse.json(ticketMessage);
    } catch (error) {
        console.error(`[POST /api/tickets/${ticketId}/messages] Error:`, error);
        return serverError(error, 'Failed to send message');
    }
}
