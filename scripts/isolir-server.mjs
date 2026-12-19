import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';
import { RouterOSAPI } from 'node-routeros';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env manually
try {
    const envPath = path.resolve(__dirname, '../.env');
    if (fs.existsSync(envPath)) {
        const envConfig = fs.readFileSync(envPath, 'utf8');
        envConfig.split('\n').forEach(line => {
            const [key, ...values] = line.split('=');
            if (key && values.length > 0) {
                const val = values.join('=').trim();
                process.env[key.trim()] = val.replace(/^["'](.+)["']$/, '$1');
            }
        });
    }
} catch (e) {
    console.warn("Could not load .env file", e);
}

const ENC_PREFIX = 'enc:v1:';

function decryptSecret(stored) {
    if (!stored) return '';
    const str = String(stored);
    if (!str.startsWith(ENC_PREFIX)) return str;
    try {
        const rawSecret = process.env.SECRET_ENCRYPTION_KEY || process.env.JWT_SECRET || 'dev-only-insecure-secret';
        const key = crypto.createHash('sha256').update(`buroq-secret-enc:${rawSecret}`).digest();
        const [ivB64, tagB64, dataB64] = str.slice(ENC_PREFIX.length).split('.');
        if (!ivB64 || !tagB64 || !dataB64) return '';
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
        decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
        return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]).toString('utf8');
    } catch {
        return '';
    }
}

const prisma = new PrismaClient();
const ipRateMap = new Map();

function getRealClientIp(req) {
    const sock = (req.socket.remoteAddress || '').replace('::ffff:', '');
    if (sock === '127.0.0.1' || sock === '::1') {
        const xff = req.headers['x-real-ip'] || req.headers['x-forwarded-for'];
        if (xff) return String(xff).split(',')[0].trim();
    }
    return sock;
}

async function getConfig() {
    try {
        const setting = await prisma.systemSetting.findUnique({
            where: { key: 'mikrotik_config' }
        });

        if (setting) {
            const config = JSON.parse(setting.value);
            if (!Array.isArray(config.connections)) config.connections = [];
            config.connections = config.connections.map(c => ({
                ...c,
                password: c?.password ? decryptSecret(c.password) : ''
            }));
            return config;
        }
    } catch (error) {
        console.error('Error reading config:', error);
    }
    return { connections: [], activeConnectionId: null };
}

const clientCache = new Map();

async function getMikrotikClientForConn(conn) {
    const host = conn?.host || process.env.MIKROTIK_HOST;
    const user = conn?.user || process.env.MIKROTIK_USER;
    const password = conn?.password || process.env.MIKROTIK_PASSWORD;
    const port = conn?.port || process.env.MIKROTIK_PORT || 8728;
    const cacheKey = `${host}:${port}:${user}`;

    if (!host || !user || !password) {
        throw new Error("Mikrotik credentials not configured");
    }

    const existing = clientCache.get(cacheKey);
    if (existing && existing.connected) {
        return existing;
    }

    const client = new RouterOSAPI({
        host,
        user,
        password,
        port: parseInt(port),
        timeout: 6,
    });

    await client.connect();
    clientCache.set(cacheKey, client);
    return client;
}

const PORT = parseInt(process.env.ISOLIR_PORT || '1500', 10); // bisa diubah lewat ISOLIR_PORT di .env
const PUBLIC_DIR = path.resolve(__dirname, '../public');

const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');

    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }

    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    if (pathname === '/api/app-settings') {
        try {
            const setting = await prisma.systemSetting.findUnique({
                where: { key: 'app_settings' }
            });
            if (setting) {
                const parsed = JSON.parse(setting.value);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                // Kembalikan HANYA field publik tampilan (konsisten dengan Next.js /api/app-settings)
                res.end(JSON.stringify({
                    appName: parsed.appName || 'Buroq Billing',
                    logoUrl: parsed.logoUrl || '',
                    faviconUrl: parsed.faviconUrl || '',
                    dashboardBgUrl: parsed.dashboardBgUrl || '',
                    loginBgUrl: parsed.loginBgUrl || '',
                    loginBgUseBing: Boolean(parsed.loginBgUseBing || parsed.loginBgUrl === '/api/bing-wallpaper')
                }));
                return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ appName: 'Buroq Billing', logoUrl: '/logo.png' }));
        } catch (error) {
            console.error(error);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Internal Server Error' }));
        }
        return;
    }

    if (pathname === '/api/bing-wallpaper') {
        try {
            const bingRes = await fetch('https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=id-ID');
            if (bingRes.ok) {
                const bingData = await bingRes.json();
                if (bingData.images && bingData.images.length > 0) {
                    const imageUrl = `https://www.bing.com${bingData.images[0].url}`;
                    res.writeHead(302, { Location: imageUrl });
                    res.end();
                    return;
                }
            }
        } catch (e) {
            console.error('Error fetching Bing wallpaper:', e);
        }
        res.writeHead(302, { Location: 'https://images.unsplash.com/photo-1579546929518-9e396f3cc809?auto=format&fit=crop&w=1920&q=80' });
        res.end();
        return;
    }

    if (pathname === '/api/isolir/contact') {
        try {
            const clientIp = getRealClientIp(req);
            const now = Date.now();
            let rate = ipRateMap.get(clientIp);
            if (!rate || now - rate.ts > 60000) {
                rate = { count: 1, ts: now };
                ipRateMap.set(clientIp, rate);
            } else {
                rate.count += 1;
                if (rate.count > 20) {
                    res.writeHead(429, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'Too many requests' }));
                    return;
                }
            }

            const data = await getContactInfo(clientIp);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(data));
        } catch (error) {
            console.error(error);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Internal Server Error' }));
        }
        return;
    }

    // Serve Static Files (with path traversal protection & excluding uploaded user content)
    if (pathname.match(/\.(png|jpg|jpeg|gif|ico|css|js)$/) && !pathname.startsWith('/uploads/')) {
        const filePath = path.resolve(PUBLIC_DIR, '.' + pathname);
        if (filePath.startsWith(PUBLIC_DIR + path.sep) && fs.existsSync(filePath)) {
            const ext = path.extname(filePath);
            const content = fs.readFileSync(filePath);
            const contentType = {
                '.png': 'image/png',
                '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg',
                '.gif': 'image/gif',
                '.ico': 'image/x-icon',
                '.css': 'text/css',
                '.js': 'text/javascript'
            }[ext] || 'application/octet-stream';

            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content);
            return;
        }
    }

    const htmlPath = path.join(PUBLIC_DIR, 'isolir.html');
    if (fs.existsSync(htmlPath)) {
        const html = fs.readFileSync(htmlPath, 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(html);
    } else {
        res.writeHead(404);
        res.end('Isolir page not found.');
    }
});

async function getContactInfo(clientIp) {
    if (!clientIp) return { phone: '628123456789', name: 'Admin', role: 'Default' };

    let pppoeUsername = null;
    let matchedRouterOwnerId = null;
    let contactNumber = '';
    let contactName = 'Admin';
    let contactRole = 'Default';

    try {
        const config = await getConfig();
        const connections = config.connections || [];
        const cleanIp = clientIp.replace('::ffff:', '');

        const orderedConns = [];
        if (config.activeConnectionId) {
            const active = connections.find(c => c.id === config.activeConnectionId);
            if (active) orderedConns.push(active);
        }
        for (const c of connections) {
            if (!orderedConns.some(o => o.id === c.id)) {
                orderedConns.push(c);
            }
        }

        for (const conn of orderedConns) {
            try {
                const client = await getMikrotikClientForConn(conn);
                const activeConnections = await client.write('/ppp/active/print', [
                    '?address=' + cleanIp
                ]);
                if (activeConnections && activeConnections.length > 0) {
                    pppoeUsername = activeConnections[0].name;
                    matchedRouterOwnerId = conn.ownerId || null;
                    break;
                }
            } catch {
                // Continue to next router
            }
        }
    } catch (e) {
        console.error("Mikrotik lookup error:", e.message);
    }

    if (pppoeUsername) {
        const customer = await prisma.customer.findFirst({
            where: {
                OR: [
                    { username: pppoeUsername },
                    { customerId: pppoeUsername }
                ],
                ...(matchedRouterOwnerId ? { ownerId: matchedRouterOwnerId } : {})
            },
            include: { agent: true, technician: true, owner: true }
        });

        if (customer) {
            if (customer.agent && customer.agent.phone) {
                contactNumber = customer.agent.phone;
                contactName = customer.agent.fullName || customer.agent.username;
                contactRole = 'Agen';
            } else if (customer.technician && customer.technician.phone) {
                contactNumber = customer.technician.phone;
                contactName = customer.technician.fullName || customer.technician.username;
                contactRole = 'Teknisi';
            } else if (customer.owner && customer.owner.phone) {
                contactNumber = customer.owner.phone;
                contactName = customer.owner.fullName || customer.owner.username;
                contactRole = 'Admin';
            }
        }
    }

    if (!contactNumber && matchedRouterOwnerId) {
        const routerOwner = await prisma.user.findUnique({
            where: { id: matchedRouterOwnerId }
        });
        if (routerOwner && routerOwner.phone) {
            contactNumber = routerOwner.phone;
            contactName = routerOwner.fullName || routerOwner.username;
            contactRole = 'Admin';
        }
    }

    if (!contactNumber) {
        const staff = await prisma.user.findFirst({
            where: {
                role: { in: ['admin', 'superadmin', 'editor', 'manager'] },
                phone: { not: '' }
            },
            orderBy: { createdAt: 'asc' }
        });

        if (staff && staff.phone) {
            contactNumber = staff.phone;
            contactName = staff.fullName || staff.username;
            contactRole = 'Admin';
        }
    }

    if (!contactNumber) contactNumber = '628123456789';

    let p = contactNumber.replace(/\D/g, '');
    if (p.startsWith('0')) p = '62' + p.substring(1);

    // Jangan mengekspos username PPPoE internal pada respons publik
    return {
        phone: p,
        name: contactName,
        role: contactRole
    };
}

// Pesan jelas bila port dipakai program lain (sering: billing/Next.js ikut jalan di port yang sama)
server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
        console.error(`[isolir] Port ${PORT} sudah dipakai program lain. Cek: sudo ss -ltnp | grep :${PORT}`);
        console.error('[isolir] Pastikan .env TIDAK berisi PORT=' + PORT + ' untuk aplikasi billing (billing memakai port 2000).');
    } else {
        console.error('[isolir] Gagal menjalankan server:', err);
    }
    process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Isolir Server running at http://0.0.0.0:${PORT}`);
});
