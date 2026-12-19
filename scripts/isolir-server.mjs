import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';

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

const prisma = new PrismaClient();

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
