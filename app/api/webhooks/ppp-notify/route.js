import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import os from 'os';
import db from '@/lib/db';
import admin from 'firebase-admin';
import { getUserFromRequest, unauthorizedResponse, forbiddenResponse } from '@/lib/api-auth';
import { verifyWebhookSignature } from '@/lib/security';
import { getConfig } from '@/lib/config';
import { getSharedRouterCache } from '@/lib/mikrotik';

const BATCH_WINDOW_MS = 5000;
const MAX_INBOX_ITEMS = 50;
const INBOX_TTL_MS = 24 * 60 * 60 * 1000;
const TOKEN_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_BODY_CHARS = 4096;
const POST_RATE_WINDOW_MS = 60 * 1000;
const MAX_POSTS_PER_IP_MIN = 1000;
const INBOX_FILE = path.join(os.tmpdir(), 'buroq-ppp-notify-inbox.json');
// Anti-replay: pesan identik (owner + isi) dalam jendela ini diabaikan.
// Catatan: RouterOS tidak bisa menghitung HMAC per-request, jadi signature bersifat statis per owner.
// Jika URL webhook bocor, ganti WEBHOOK_SECRET di .env lalu terapkan ulang skrip notifikasi ke router
// (menu Profil PPPoE -> Terapkan Notifikasi). URL lama otomatis ditolak.
const REPLAY_WINDOW_MS = 30 * 1000;

const state = globalThis.__pppNotifyState || {
    buffers: new Map(),
    timers: new Map(),
    tokenCache: new Map(),
    ownerAliasCache: new Map(),
    ipRate: new Map(),
    recent: new Map(),
};
if (!state.ipRate) state.ipRate = new Map();
if (!state.recent) state.recent = new Map();
globalThis.__pppNotifyState = state;

function getClientIp(request) {
    const xRealIp = request.headers.get('x-real-ip');
    if (xRealIp) return xRealIp.trim();
    const xff = request.headers.get('x-forwarded-for');
    if (xff) return xff.split(',')[0].trim();
    return '127.0.0.1';
}

function readInboxFile() {
    try {
        if (!fs.existsSync(INBOX_FILE)) return {};
        return JSON.parse(fs.readFileSync(INBOX_FILE, 'utf8') || '{}');
    } catch {
        return {};
    }
}

function writeInboxFile(data) {
    try {
        fs.writeFileSync(INBOX_FILE, JSON.stringify(data), 'utf8');
    } catch (e) {
        console.error('[ppp-notify] Inbox write error:', e.message);
    }
}

function pushToInbox(ownerKey, title, body) {
    const data = readInboxFile();
    const list = Array.isArray(data[ownerKey]) ? data[ownerKey] : [];
    const now = Date.now();
    const item = {
        id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
        title,
        body,
        ts: now,
    };
    list.push(item);
    const cutoff = now - INBOX_TTL_MS;
    const pruned = list.filter(entry => entry.ts >= cutoff).slice(-MAX_INBOX_ITEMS);
    data[ownerKey] = pruned;
    writeInboxFile(data);
    return item;
}

function getFirebaseMessaging() {
    try {
        if (!admin.apps.length) {
            const credPath = path.join(process.cwd(), 'firebase-service-account.json');
            if (!fs.existsSync(credPath)) return null;
            const serviceAccount = JSON.parse(fs.readFileSync(credPath, 'utf8'));
            admin.initializeApp({
                credential: admin.credential.cert(serviceAccount),
            });
        }
        return admin.messaging();
    } catch (err) {
        console.error('[ppp-notify] Firebase init error:', err.message);
        return null;
    }
}

async function getFcmTokensForOwner(ownerKey, pppUsername = '') {
    try {
        if (!ownerKey || ownerKey === 'all') {
            const users = await db.user.findMany({
                where: {
                    expoPushToken: { not: null },
                    role: { in: ['admin', 'manager'] },
                },
                select: { expoPushToken: true },
            });
            return [...new Set(
                users.map(u => u.expoPushToken).filter(t => t && !t.startsWith('ExponentPushToken'))
            )];
        }

        const ownerUser = await db.user.findFirst({
            where: { username: { equals: ownerKey, mode: 'insensitive' } },
            select: { id: true, role: true },
        });
        if (!ownerUser || ownerUser.role === 'superadmin') return [];

        const allowedUserIds = new Set([ownerUser.id]);

        // Admin & manager di tenant tetap menerima semua notifikasi tenant
        const managers = await db.user.findMany({
            where: {
                ownerId: ownerUser.id,
                role: 'manager',
                expoPushToken: { not: null },
            },
            select: { id: true },
        });
        managers.forEach(m => allowedUserIds.add(m.id));

        // Staff / Agent / Technician HANYA menerima notifikasi pelanggan yang di-assign ke dirinya
        if (pppUsername) {
            const cust = await db.customer.findFirst({
                where: {
                    ownerId: ownerUser.id,
                    username: { equals: pppUsername, mode: 'insensitive' },
                },
                select: { agentId: true, technicianId: true },
            });
            if (cust?.agentId) allowedUserIds.add(cust.agentId);
            if (cust?.technicianId) allowedUserIds.add(cust.technicianId);
        }

        const users = await db.user.findMany({
            where: {
                id: { in: [...allowedUserIds] },
                expoPushToken: { not: null },
                role: { not: 'superadmin' },
            },
            select: { expoPushToken: true },
        });
        return [...new Set(
            users.map(u => u.expoPushToken).filter(t => t && !t.startsWith('ExponentPushToken'))
        )];
    } catch (err) {
        console.error('[ppp-notify] Failed to fetch FCM tokens:', err.message);
        return [];
    }
}

async function sendFcmPush(ownerKey, title, body, itemId = '', pppUsername = '') {
    const messaging = getFirebaseMessaging();
    if (!messaging) return;
    const tokens = await getFcmTokensForOwner(ownerKey, pppUsername);
    if (!tokens.length) return;
    try {
        const navPayload = {
            screen: 'PppoeNotify',
            category: 'pppoe_monitor',
            itemId: String(itemId || ''),
            title: String(title || ''),
            message: String(body || ''),
        };
        await messaging.sendEachForMulticast({
            tokens,
            notification: { title, body },
            data: {
                title: String(title || ''),
                message: String(body || ''),
                screen: 'PppoeNotify',
                category: 'pppoe_monitor',
                itemId: String(itemId || ''),
                body: JSON.stringify(navPayload),
            },
            android: {
                priority: 'high',
                notification: { sound: 'pppoe_notify', channelId: 'pppoe_monitor' },
            },
        });
    } catch (err) {
        console.error('[ppp-notify] FCM send error:', err.message);
    }
}

async function flushBuffer(ownerKey) {
    state.timers.delete(ownerKey);
    const buf = state.buffers.get(ownerKey);
    if (!buf || !buf.length) return;

    const batch = buf.splice(0, buf.length);

    if (batch.length <= 3) {
        for (const item of batch) {
            const firstLine = item.text.split('\n')[0]?.trim() || 'PPPoE Alert';
            const bodyText = item.text.split('\n').slice(1).join('\n').trim() || item.text;
            const title = item.title || firstLine;
            const userMatch = item.text.match(/(?:User|Username|Nama)\s*:\s*([^\r\n]+)/i);
            const pppUsername = userMatch?.[1]?.trim() || '';
            const saved = pushToInbox(ownerKey, title, bodyText);
            await sendFcmPush(ownerKey, title, bodyText, saved.id, pppUsername);
        }
    } else {
        const downCount = batch.filter(b => /off|down|disconnect|terputus|❌|🔴/i.test(b.text)).length;
        const upCount = batch.length - downCount;
        const summaryTitle = `⚠️ ${batch.length} Aktivitas PPPoE Bersamaan`;
        const summaryBody = `Offline/Down: ${downCount} | Online/Up: ${upCount}\n(Dirangkum otomatis untuk mencegah spam notifikasi)`;
        const saved = pushToInbox(ownerKey, summaryTitle, summaryBody);
        await sendFcmPush(ownerKey, summaryTitle, summaryBody, saved.id);
    }
}

async function resolveOwnerInfo(ownerParam) {
    if (!ownerParam || ownerParam === 'all') return { key: 'all', ownerId: null };
    const now = Date.now();
    const cached = state.ownerAliasCache.get(ownerParam);
    if (cached && now - cached.ts < TOKEN_CACHE_TTL_MS && 'ownerId' in cached) {
        return cached;
    }
    try {
        const u = await db.user.findFirst({
            where: { username: { equals: ownerParam, mode: 'insensitive' } },
            select: { id: true, username: true, ownerId: true, role: true },
        });
        if (!u) return null;

        let resolvedKey = u.username.toLowerCase();
        let resolvedOwnerId = u.role === 'superadmin' ? null : (u.ownerId || u.id);

        if (u.role !== 'admin' && u.role !== 'superadmin' && u.ownerId) {
            const owner = await db.user.findUnique({
                where: { id: u.ownerId },
                select: { id: true, username: true },
            });
            if (owner?.username) {
                resolvedKey = owner.username.toLowerCase();
                resolvedOwnerId = owner.id;
            }
        }
        const entry = { key: resolvedKey, ownerId: resolvedOwnerId, ts: now };
        state.ownerAliasCache.set(ownerParam, entry);
        return entry;
    } catch {
        return null;
    }
}

export async function GET(request) {
    try {
        // GET riwayat Monitoring PPPoE WAJIB diautentikasi (mencegah pembacaan IP/username tanpa login)
        const user = await getUserFromRequest(request);
        if (!user) return unauthorizedResponse();
        if (user.role === 'customer') return forbiddenResponse();

        const since = parseInt(request.nextUrl.searchParams.get('since') || '0', 10) || 0;
        const data = readInboxFile();

        let keysToRead = [];
        if (user.role === 'superadmin') {
            const requestedOwner = (request.nextUrl.searchParams.get('owner') || '').trim().toLowerCase();
            if (requestedOwner && requestedOwner !== 'all') {
                const info = await resolveOwnerInfo(requestedOwner);
                keysToRead = info ? [info.key, 'all'] : ['all'];
            } else {
                keysToRead = Object.keys(data);
            }
        } else {
            // Kunci pembacaan strictly pada tenant user yang sedang login
            let tenantUsername = user.username.toLowerCase();
            if (user.role !== 'admin' && user.ownerId) {
                const owner = await db.user.findUnique({
                    where: { id: user.ownerId },
                    select: { username: true }
                });
                if (owner?.username) tenantUsername = owner.username.toLowerCase();
            }
            keysToRead = [tenantUsername];
        }

        const isScopedStaff = ['staff', 'agent', 'technician', 'partner', 'editor'].includes(user.role);
        let allowedUsernames = null;
        if (isScopedStaff) {
            const myCustomers = await db.customer.findMany({
                where: {
                    OR: [{ agentId: user.id }, { technicianId: user.id }]
                },
                select: { username: true }
            });
            allowedUsernames = new Set(myCustomers.map(c => String(c.username || '').trim().toLowerCase()).filter(Boolean));
        }

        const results = [];
        for (const k of keysToRead) {
            const list = Array.isArray(data[k]) ? data[k] : [];
            for (const item of list) {
                if (item.ts > since) {
                    if (allowedUsernames) {
                        const match = String(item.body || '').match(/(?:User|Username|Nama)\s*:\s*([^\r\n]+)/i);
                        const uname = match?.[1]?.trim().toLowerCase();
                        if (!uname || !allowedUsernames.has(uname)) continue;
                    }
                    results.push(item);
                }
            }
        }
        results.sort((a, b) => a.ts - b.ts);
        return NextResponse.json({ ok: true, notifications: results });
    } catch (error) {
        return NextResponse.json({ ok: false, error: 'Failed to load notifications' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        // 1. Rate Limit per IP
        const clientIp = getClientIp(request);
        const now = Date.now();
        let rate = state.ipRate.get(clientIp);
        if (!rate || now - rate.start > POST_RATE_WINDOW_MS) {
            rate = { count: 1, start: now };
            state.ipRate.set(clientIp, rate);
        } else {
            rate.count += 1;
            if (rate.count > MAX_POSTS_PER_IP_MIN) {
                return NextResponse.json({ ok: false, error: 'Too many requests' }, { status: 429 });
            }
        }

        const rawText = await request.text();
        if (rawText.length > MAX_BODY_CHARS) {
            return NextResponse.json({ ok: false, error: 'Payload too large' }, { status: 413 });
        }

        const text = rawText.trim();
        if (!text) {
            return NextResponse.json({ ok: false, error: 'Empty body' }, { status: 400 });
        }

        const ownerParam = (request.nextUrl.searchParams.get('owner') || '').trim().toLowerCase();
        const sigParam = request.nextUrl.searchParams.get('sig') || request.headers.get('x-webhook-signature') || '';
        const ownerInfo = await resolveOwnerInfo(ownerParam);
        if (!ownerInfo) {
            return NextResponse.json({ ok: false, error: 'Unknown owner' }, { status: 403 });
        }

        let ownerKey = ownerInfo.key;

        // Jika router mengirim ke owner global/superadmin (ownerId === null), arahkan event ke owner asli pelanggan di DB
        if (!ownerInfo.ownerId) {
            const userMatch = text.match(/(?:User|Username|Nama)\s*:\s*([^\r\n]+)/i);
            const pppUser = userMatch?.[1]?.trim();
            if (pppUser) {
                const cust = await db.customer.findFirst({
                    where: { username: { equals: pppUser, mode: 'insensitive' } },
                    select: { owner: { select: { username: true } } }
                });
                if (cust?.owner?.username) {
                    ownerKey = cust.owner.username.toLowerCase();
                }
            }
        }

        // 2. Verifikasi Keaslian Sumber Event Router:
        //    a) Jika sig disertakan, verifikasi HMAC secara constant-time (wajib valid).
        //    b) Jika router lama belum menyertakan sig, pastikan IP pengirim cocok dengan host router
        //       milik tenant ATAU format pesan standar MikroTik merujuk pada pelanggan valid di tenant tersebut.
        if (sigParam) {
            const validRaw = verifyWebhookSignature(ownerParam, sigParam);
            const validResolved = !validRaw && ownerKey !== ownerParam ? verifyWebhookSignature(ownerKey, sigParam) : false;
            if (!validRaw && !validResolved) {
                return NextResponse.json({ ok: false, error: 'Invalid webhook signature' }, { status: 403 });
            }
        } else {
            const config = await getConfig();
            const tenantConns = (config.connections || []).filter(c =>
                !ownerInfo.ownerId ? true : c.ownerId === ownerInfo.ownerId
            );
            const isKnownRouterIp = tenantConns.some(c => c.host === clientIp);

            if (!isKnownRouterIp) {
                // Validasi bahwa payload merujuk pada pelanggan valid di tenant tersebut (mendukung format script lama & baru)
                const userMatch = text.match(/(?:User|Username|Nama)\s*:\s*([^\r\n]+)/i);
                const pppUser = userMatch?.[1]?.trim();
                if (!pppUser) {
                    console.warn(`[ppp-notify] 403 from ${clientIp}: missing User field`);
                    return NextResponse.json({ ok: false, error: 'Forbidden: signature required' }, { status: 403 });
                }

                let existsInTenant = false;
                for (const c of tenantConns) {
                    const cached = getSharedRouterCache(c.id);
                    if (Array.isArray(cached?.secrets) && cached.secrets.some(s => String(s.name || '').toLowerCase() === pppUser.toLowerCase())) {
                        existsInTenant = true;
                        break;
                    }
                }
                if (!existsInTenant) {
                    const dbCust = await db.customer.findFirst({
                        where: {
                            username: { equals: pppUser, mode: 'insensitive' }
                        },
                        select: { id: true }
                    });
                    existsInTenant = Boolean(dbCust);
                }

                if (!existsInTenant) {
                    console.warn(`[ppp-notify] 403 from ${clientIp}: unrecognized PPPoE user "${pppUser}" for owner "${ownerKey}"`);
                    return NextResponse.json({ ok: false, error: 'Forbidden: unrecognized PPPoE user' }, { status: 403 });
                }
            }
        }

        const title = (request.headers.get('x-title') || request.nextUrl.searchParams.get('title') || '').slice(0, 120);

        // Anti-replay: abaikan pesan identik yang dikirim ulang dalam REPLAY_WINDOW_MS
        const nowTs = Date.now();
        const replayKey = `${ownerKey}|${title}|${text}`;
        const lastSeen = state.recent.get(replayKey);
        if (lastSeen && nowTs - lastSeen < REPLAY_WINDOW_MS) {
            return NextResponse.json({ ok: true, owner: ownerKey, duplicate: true });
        }
        state.recent.set(replayKey, nowTs);
        if (state.recent.size > 5000) {
            for (const [k, t] of state.recent) {
                if (nowTs - t > REPLAY_WINDOW_MS) state.recent.delete(k);
            }
        }

        if (!state.buffers.has(ownerKey)) {
            state.buffers.set(ownerKey, []);
        }
        const buf = state.buffers.get(ownerKey);
        buf.push({ text, title, ts: Date.now() });

        if (!state.timers.has(ownerKey)) {
            state.timers.set(ownerKey, setTimeout(() => flushBuffer(ownerKey), BATCH_WINDOW_MS));
        }

        return NextResponse.json({ ok: true, owner: ownerKey, queued: buf.length });
    } catch (error) {
        return NextResponse.json({ ok: false, error: 'Webhook processing error' }, { status: 500 });
    }
}
