import db from './db';
import fs from 'fs';
import path from 'path';
import admin from 'firebase-admin';
import { recordHealth } from './health-state.js';

/**
 * Token yang sudah tidak berlaku (aplikasi dihapus/di-reinstall) dibersihkan dari database
 * agar tidak terus dikirimi; kegagalan lain dicatat untuk halaman Kesehatan sistem.
 */
export async function handlePushError(err, token) {
    const code = String(err?.errorInfo?.code || err?.code || '');
    if (code.includes('registration-token-not-registered') || code.includes('invalid-registration-token') || code.includes('invalid-argument')) {
        await Promise.all([
            db.user.updateMany({ where: { expoPushToken: token }, data: { expoPushToken: null } }),
            db.customer.updateMany({ where: { expoPushToken: token }, data: { expoPushToken: null } }),
        ]).catch(() => {});
        return;
    }
    recordHealth('push', false, err?.message || code);
}

function getFirebaseMessaging() {
    try {
        if (!admin.apps.length) {
            const credPath = path.join(process.cwd(), 'firebase-service-account.json');
            if (!fs.existsSync(credPath)) return null;
            const serviceAccount = JSON.parse(fs.readFileSync(credPath, 'utf8'));
            admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
        }
        return admin.messaging();
    } catch (e) {
        return null;
    }
}


/**
 * Helper to send actual push notification to Expo (batched 100 per request per Expo API limit)
 */
async function sendExpoPushNotifications(messages) {
    if (!messages || messages.length === 0) return;

    const fcmMsgs = messages.filter(m => m.to && !String(m.to).startsWith('ExponentPushToken'));
    const expoMsgs = messages.filter(m => m.to && String(m.to).startsWith('ExponentPushToken'));

    if (fcmMsgs.length > 0) {
        const messaging = getFirebaseMessaging();
        if (messaging) {
            for (const m of fcmMsgs) {
                const rawData = m.data || {};
                const stringEntries = Object.fromEntries(
                    Object.entries(rawData)
                        .filter(([, v]) => v !== undefined && v !== null)
                        .map(([k, v]) => [k, String(v)])
                );
                messaging.send({
                    token: m.to,
                    notification: { title: m.title || 'Buroq Billing', body: m.body || '' },
                    data: {
                        title: String(m.title || 'Buroq Billing'),
                        message: String(m.body || ''),
                        ...stringEntries,
                        body: JSON.stringify(rawData),
                    },
                    android: { priority: 'high', notification: { sound: 'default', channelId: 'default' } },
                }).then(() => recordHealth('push', true)).catch((err) => handlePushError(err, m.to));
            }
        }
    }

    messages = expoMsgs;
    if (messages.length === 0) return;

    const EXPO_CHUNK_SIZE = 100;
    for (let i = 0; i < messages.length; i += EXPO_CHUNK_SIZE) {
        const chunk = messages.slice(i, i + EXPO_CHUNK_SIZE);
        try {
            const response = await fetch('https://exp.host/--/api/v2/push/send', {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Accept-encoding': 'gzip, deflate',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(chunk),
            });

            if (!response.ok) {
                console.error('Failed to send Expo push:', await response.text());
            }
        } catch (error) {
            console.error('Error sending Expo push notification:', error);
        }
    }
}

/**
 * Create a blast notification for an organization or system-wide.
 * @param {Object} params
 * @param {string} params.title
 * @param {string} params.message
 * @param {string} params.type - 'info', 'billing', 'alert', 'system'
 * @param {string} [params.senderId]
 * @param {string} [params.ownerId] - Admin ID for isolation. Null for Superadmin blast.
 * @param {string} [params.target] - 'all', 'customers', 'staff'
 */
export async function createBlastNotification({ title, message, type = 'info', senderId, ownerId, target = 'all' }) {
    // 1. Create the base notification
    const notification = await db.notification.create({
        data: {
            title,
            message,
            type,
            senderId,
            ownerId
        }
    });

    // 2. Find recipients and push tokens in a single pass per table
    const recipientData = [];
    const pushMessages = [];

    // All Staff/Admins relevant to this owner (or everyone if ownerId is null)
    if (target === 'all' || target === 'staff') {
        const staffWhere = ownerId ? { OR: [{ id: ownerId }, { ownerId: ownerId }] } : {};
        const staff = await db.user.findMany({
            where: staffWhere,
            select: { id: true, expoPushToken: true }
        });
        for (const s of staff) {
            recipientData.push({
                notificationId: notification.id,
                userId: s.id
            });
            if (s.expoPushToken) {
                pushMessages.push({
                    to: s.expoPushToken,
                    sound: 'default',
                    title: title,
                    body: message,
                    data: { type, notificationId: notification.id, screen: 'Notification' },
                });
            }
        }
    }

    // All Customers relevant to this owner (or everyone if ownerId is null)
    if (target === 'all' || target === 'customers') {
        const customerWhere = ownerId ? { ownerId: ownerId } : {};
        const customers = await db.customer.findMany({
            where: customerWhere,
            select: { id: true, expoPushToken: true }
        });
        for (const c of customers) {
            recipientData.push({
                notificationId: notification.id,
                customerId: c.id
            });
            if (c.expoPushToken) {
                pushMessages.push({
                    to: c.expoPushToken,
                    sound: 'default',
                    title: title,
                    body: message,
                    data: { type, notificationId: notification.id, screen: 'Notification' },
                });
            }
        }
    }

    // 3. Batch create recipients in chunks of 1000 for safety/performance
    const DB_CHUNK_SIZE = 1000;
    for (let i = 0; i < recipientData.length; i += DB_CHUNK_SIZE) {
        await db.notificationRecipient.createMany({
            data: recipientData.slice(i, i + DB_CHUNK_SIZE),
            skipDuplicates: true
        });
    }

    // 4. Send Expo Push Notifications in chunks of 100
    await sendExpoPushNotifications(pushMessages);

    return notification;
}

/**
 * Send a notification to a specific customer using their PPPoE username.
 * Primarily used by the mobile app's targeted messaging.
 */
export async function sendTargetedNotificationByUsername({ username, title, message, type = 'info', senderId, ownerId }) {
    // 1. Find the customer
    const customer = await db.customer.findFirst({
        where: { 
            username,
            ...(ownerId ? { ownerId } : {})
        },
        select: { id: true }
    });

    if (!customer) {
        throw new Error(`Customer with username ${username} not found`);
    }

    // 2. Create and connect notification
    return await sendNotification({
        title,
        message,
        type,
        senderId,
        ownerId,
        recipients: [{ customerId: customer.id }]
    });
}

/**
 * Send a targeted notification to specific recipients.
 * @param {Object} params
 * @param {string} params.title
 * @param {string} params.message
 * @param {string} params.type
 * @param {string} [params.senderId]
 * @param {string} [params.ownerId]
 * @param {Array} params.recipients - Array of { userId, customerId }
 */
export async function sendNotification({ title, message, type = 'info', senderId, ownerId, ticketId, extraData = {}, recipients }) {
    const notification = await db.notification.create({
        data: {
            title,
            message,
            type,
            senderId,
            ownerId,
            ...(ticketId ? { ticketId } : {})
        }
    });

    const recipientData = recipients.map(r => ({
        notificationId: notification.id,
        userId: r.userId || null,
        customerId: r.customerId || null
    }));

    if (recipientData.length > 0) {
        await db.notificationRecipient.createMany({
            data: recipientData
        });
    }

    // Prepare push messages
    const pushMessages = [];

    // Find custom/user push tokens
    const userIds = recipientData.filter(r => r.userId).map(r => r.userId);
    if (userIds.length > 0) {
        const users = await db.user.findMany({
            where: { id: { in: userIds }, expoPushToken: { not: null } },
            select: { expoPushToken: true }
        });
        users.forEach(user => {
            if (user.expoPushToken) {
                pushMessages.push({
                    to: user.expoPushToken,
                    sound: 'default',
                    title: title,
                    body: message,
                    data: { type, notificationId: notification.id, screen: ticketId ? 'TicketDetail' : (extraData?.screen || 'Notification'), ...(ticketId ? { ticketId } : {}), ...extraData },
                });
            }
        });
    }

    const customerIds = recipientData.filter(r => r.customerId).map(r => r.customerId);
    if (customerIds.length > 0) {
        const customers = await db.customer.findMany({
            where: { id: { in: customerIds }, expoPushToken: { not: null } },
            select: { expoPushToken: true }
        });
        customers.forEach(customer => {
            if (customer.expoPushToken) {
                pushMessages.push({
                    to: customer.expoPushToken,
                    sound: 'default',
                    title: title,
                    body: message,
                    data: { type, notificationId: notification.id, screen: ticketId ? 'TicketDetail' : (extraData?.screen || 'Notification'), ...(ticketId ? { ticketId } : {}), ...extraData },
                });
            }
        });
    }

    await sendExpoPushNotifications(pushMessages);

    return notification;
}

/**
 * Get unread notification count for a user or customer.
 * @param {string} [userId]
 * @param {string} [customerId]
 */
export async function getUnreadCount(userId, customerId) {
    const where = { isRead: false };
    if (userId) where.userId = userId;
    else if (customerId) where.customerId = customerId;
    else return 0;

    return await db.notificationRecipient.count({ where });
}

/**
 * Get notifications for a user or customer.
 * @param {Object} params
 * @param {string} [params.userId]
 * @param {string} [params.customerId]
 * @param {number} [params.limit]
 */
export async function getNotifications({ userId, customerId, limit = 50 }) {
    const where = {};
    if (userId) where.userId = userId;
    else if (customerId) where.customerId = customerId;
    else return [];

    return await db.notificationRecipient.findMany({
        where,
        include: {
            notification: {
                include: {
                    sender: {
                        select: { fullName: true, avatar: true, role: true }
                    }
                }
            }
        },
        orderBy: {
            notification: {
                createdAt: 'desc'
            }
        },
        take: limit
    });
}

/**
 * Mark a notification as read.
 */
export async function markAsRead(recipientId, userId = null, customerId = null) {
    const where = { id: recipientId };
    if (userId) where.userId = userId;
    else if (customerId) where.customerId = customerId;

    return await db.notificationRecipient.updateMany({
        where,
        data: {
            isRead: true,
            readAt: new Date()
        }
    });
}

/**
 * Mark all notifications as read for a user/customer.
 */
export async function markAllAsRead(userId, customerId) {
    const where = { isRead: false };
    if (userId) where.userId = userId;
    else if (customerId) where.customerId = customerId;
    else return;

    return await db.notificationRecipient.updateMany({
        where,
        data: {
            isRead: true,
            readAt: new Date()
        }
    });
}
