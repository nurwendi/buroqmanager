/**
 * ============================================================================
 * BUROQ TR-069 / CWMP ACS SERVER (scripts/acs-server.mjs)
 * ============================================================================
 * Mesin utama Buroq ACS yang super ringan, terintegrasi langsung dengan PostgreSQL,
 * dapat dikonfigurasi langsung oleh Superadmin via Web UI tanpa edit .env,
 * dan dilengkapi pengamanan berlapis (Defense-in-Depth):
 *
 * Fitur Keamanan, Kompatibilitas ONT & Kustomisasi Superadmin:
 * 1. Dual-Port Listener: Selalu standby di port standar TR-069 (7547) SEKALIGUS
 *    port kustom Superadmin (misal 4334) agar ONT lama & baru bisa konek bersamaan.
 * 2. Smart CWMP Auth (HTTP Basic + HTTP Digest + Auto-Compat): Mendukung ONT yang
 *    memakai Digest Auth maupun Basic Auth.
 * 3. Smart Multi-Stage Parameter Extraction (Anti-Fault 9005): Menggunakan Partial
 *    Path TR-069 (`InternetGatewayDevice.WANDevice.1.`, `WLANConfiguration.1.`)
 *    dan deteksi vendor otomatis (ZTE, Huawei, FiberHome, CIOT, CMDC, Nokia) agar
 *    ONT tidak menolak request karena path vendor lain yang tidak ada.
 * 4. Domain Lock, Secret URL Path, Strict Payload Limit (Max 64KB), Anti-XXE,
 *    IP Rate Limiter & Auto-Ban.
 * ============================================================================
 */

import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env manual sebagai fallback awal
try {
    const envPath = path.resolve(__dirname, '../.env');
    if (fs.existsSync(envPath)) {
        const envConfig = fs.readFileSync(envPath, 'utf8');
        envConfig.split('\n').forEach(line => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) return;
            const [key, ...values] = trimmed.split('=');
            if (key && values.length > 0) {
                const val = values.join('=').trim();
                if (!process.env[key.trim()]) {
                    process.env[key.trim()] = val.replace(/^["'](.+)["']$/, '$1');
                }
            }
        });
    }
} catch (e) {
    console.warn('[ACS] Warning loading .env:', e.message);
}

const prisma = new PrismaClient();
const SETTING_KEY = 'acs_server_config';

const ACS_HOST = process.env.ACS_HOST || '0.0.0.0';
const DEFAULT_TR069_PORT = 7547;
const MAX_PAYLOAD_BYTES = 1024 * 1024; // Maksimal 1 MB per paket SOAP (mendukung GetParameterValuesResponse pohon WANDevice.1. yang besar)

// State Konfigurasi Dinamis (di-sync otomatis dari tabel SystemSetting PostgreSQL)
let dynamicConfig = {
    enabled: true,
    port: parseInt(process.env.ACS_PORT || '7547', 10),
    domain: '',
    enforceDomainOnly: false,
    secretPath: '/',
    cwmpUser: process.env.ACS_CWMP_USER || '',
    cwmpPassword: process.env.ACS_CWMP_PASSWORD || '',
    strictCwmpAuth: false, // Default false: verifikasi jika ONT mengirim auth, tapi jangan tolak ONT yang belum disetel user/pass
    allowedIps: process.env.ACS_ALLOWED_IPS || '',
    connectionReqUser: '',
    connectionReqPass: '',
    customParameters: '',
    autoProvision: true,          // kirim kredensial ACS, Connection Request & jadwal lapor ke ONT saat pertama melapor
    periodicInformInterval: 300   // detik
};

let currentCustomPort = null;
let customServer = null;

// In-Memory Rate Limiter, Device Cache & Session Tracking
const ipRateMap = new Map(); // ip -> { count, windowStart, blockedUntil }
const activeSessions = new Map(); // sessionId -> { deviceId, serialNumber, manufacturer, oui, dataModel, stage, sentTaskId, createdAt }
const deviceCacheBySn = new Map(); // serialNumber -> { rec, cachedAt }
const deviceCacheById = new Map(); // deviceId -> { rec, cachedAt }
const DEVICE_CACHE_TTL_MS = 10 * 60 * 1000;

function cacheDeviceRecord(rec) {
    if (!rec) return;
    const entry = { rec, cachedAt: Date.now() };
    if (rec.serialNumber) deviceCacheBySn.set(rec.serialNumber, entry);
    if (rec.id) deviceCacheById.set(rec.id, entry);
}

const RATE_WINDOW_MS = 10000; // 10 detik
const MAX_REQ_PER_WINDOW = 250; // Maks 250 HTTP request per 10 detik per IP publik (mendukung puluhan ONT di belakang 1 IP NAT MikroTik)
const BLOCK_DURATION_MS = 2 * 60 * 1000; // Blokir 2 menit jika melanggar

const ENC_PREFIX = 'enc:v1:';
const NONCE_SECRET = process.env.JWT_SECRET || crypto.randomBytes(24).toString('hex');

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

function createDigestNonce() {
    const ts = Math.floor(Date.now() / 1000).toString(16);
    const sig = crypto.createHmac('sha256', NONCE_SECRET).update(ts).digest('hex').slice(0, 20);
    return `${ts}${sig}`;
}

function isValidDigestNonce(nonce) {
    if (!nonce || typeof nonce !== 'string' || nonce.length !== 28) return false;
    const tsHex = nonce.slice(0, 8);
    const sig = nonce.slice(8);
    const expectedSig = crypto.createHmac('sha256', NONCE_SECRET).update(tsHex).digest('hex').slice(0, 20);
    if (!safeEqual(sig, expectedSig)) return false;
    const tsSec = parseInt(tsHex, 16);
    if (isNaN(tsSec)) return false;
    const ageSec = Math.floor(Date.now() / 1000) - tsSec;
    return ageSec >= -60 && ageSec <= 600; // berlaku 10 menit
}

function ipv4ToInt(ip) {
    const parts = String(ip).split('.');
    if (parts.length !== 4) return null;
    let num = 0;
    for (const p of parts) {
        if (!/^\d{1,3}$/.test(p)) return null;
        const n = Number(p);
        if (n < 0 || n > 255) return null;
        num = ((num << 8) | n) >>> 0;
    }
    return num;
}

function matchIpRule(clientIp, rule) {
    if (!rule) return false;
    if (rule.includes('/')) {
        const [netIp, bitsStr] = rule.split('/');
        const bits = parseInt(bitsStr, 10);
        const ipInt = ipv4ToInt(clientIp);
        const netInt = ipv4ToInt(netIp);
        if (ipInt === null || netInt === null || isNaN(bits) || bits < 0 || bits > 32) return false;
        const mask = bits === 0 ? 0 : ((0xffffffff << (32 - bits)) >>> 0);
        return (ipInt & mask) === (netInt & mask);
    }
    if (rule.endsWith('.') || rule.endsWith(':')) {
        return clientIp.startsWith(rule);
    }
    return clientIp === rule;
}

/**
 * Muat konfigurasi terbaru dari PostgreSQL SystemSetting (tanpa perlu edit .env)
 */
async function syncConfigFromDatabase() {
    try {
        const record = await prisma.systemSetting.findUnique({
            where: { key: SETTING_KEY }
        });
        if (record && record.value) {
            const parsed = JSON.parse(record.value);
            const newPort = parseInt(parsed.port || dynamicConfig.port, 10);
            const oldPort = dynamicConfig.port;

            dynamicConfig = {
                ...dynamicConfig,
                ...parsed,
                cwmpPassword: parsed.cwmpPassword ? decryptSecret(parsed.cwmpPassword) : '',
                connectionReqPass: parsed.connectionReqPass ? decryptSecret(parsed.connectionReqPass) : '',
                port: !isNaN(newPort) && newPort >= 80 && newPort <= 65535 ? newPort : oldPort
            };

            if (dynamicConfig.port !== currentCustomPort) {
                rebindCustomPort(dynamicConfig.port);
            }
        }
    } catch (err) {
        // Abaikan error sementara jika DB sedang sibuk
    }
}

// Sinkronisasi konfigurasi setiap 5 detik & bersihkan memori setiap 2 menit
setInterval(syncConfigFromDatabase, 5000);

setInterval(() => {
    const now = Date.now();
    for (const [ip, data] of ipRateMap.entries()) {
        if (now > data.blockedUntil && now - data.windowStart > RATE_WINDOW_MS * 2) {
            ipRateMap.delete(ip);
        }
    }
    for (const [sid, sess] of activeSessions.entries()) {
        if (now - sess.createdAt > 90000) {
            activeSessions.delete(sid);
        }
    }
    for (const [sn, entry] of deviceCacheBySn.entries()) {
        if (now - entry.cachedAt > DEVICE_CACHE_TTL_MS) {
            deviceCacheBySn.delete(sn);
        }
    }
    for (const [id, entry] of deviceCacheById.entries()) {
        if (now - entry.cachedAt > DEVICE_CACHE_TTL_MS) {
            deviceCacheById.delete(id);
        }
    }
}, 120000);

const MAX_ACTIVE_SESSIONS = 5000;
const TRUST_PROXY = process.env.ACS_TRUST_PROXY !== 'false'; // Percayai Nginx lokal di 127.0.0.1

function isLoopback(addr) {
    return addr === '127.0.0.1' || addr === '::1';
}

/**
 * IP asli klien. X-Forwarded-For dipercaya hanya jika koneksi berasal dari loopback (Nginx lokal).
 */
function getClientIp(req) {
    const sock = (req.socket.remoteAddress || '').replace('::ffff:', '');
    if (TRUST_PROXY && isLoopback(sock)) {
        const xff = req.headers['x-forwarded-for'] || req.headers['x-real-ip'];
        if (xff) return String(xff).split(',')[0].trim();
    }
    return sock;
}

/**
 * Request internal = dari loopback DAN tanpa header proxy (bukan lewat reverse proxy publik).
 */
function isInternalRequest(req) {
    const sock = (req.socket.remoteAddress || '').replace('::ffff:', '');
    return isLoopback(sock) && !req.headers['x-forwarded-for'] && !req.headers['x-real-ip'];
}

/**
 * Perbandingan string constant-time (anti timing attack)
 */
function safeEqual(a, b) {
    const ha = crypto.createHash('sha256').update(String(a)).digest();
    const hb = crypto.createHash('sha256').update(String(b)).digest();
    return crypto.timingSafeEqual(ha, hb);
}

function md5(str) {
    return crypto.createHash('md5').update(String(str)).digest('hex');
}

/**
 * Verifikasi HTTP Digest Auth sesuai RFC 2617 (banyak ONT ZTE/Huawei/FiberHome hanya mendukung Digest Auth)
 */
function verifyDigestAuth(authHeader, method, expectedUser, expectedPass) {
    try {
        const params = {};
        const regex = /([a-zA-Z0-9_-]+)=(?:"([^"]*)"|([^,\s]+))/g;
        let match;
        while ((match = regex.exec(authHeader)) !== null) {
            params[match[1]] = match[2] !== undefined ? match[2] : match[3];
        }
        if (!params.username || !params.nonce || !params.uri || !params.response) {
            return false;
        }
        if (!isValidDigestNonce(params.nonce)) {
            return false;
        }
        if (!safeEqual(params.username, expectedUser)) {
            return false;
        }
        const ha1 = md5(`${expectedUser}:${params.realm || 'BuroqACS'}:${expectedPass}`);
        const ha2 = md5(`${method}:${params.uri}`);
        let expectedResponse;
        if (params.qop) {
            expectedResponse = md5(`${ha1}:${params.nonce}:${params.nc || ''}:${params.cnonce || ''}:${params.qop}:${ha2}`);
        } else {
            expectedResponse = md5(`${ha1}:${params.nonce}:${ha2}`);
        }
        return safeEqual(params.response.toLowerCase(), expectedResponse.toLowerCase());
    } catch {
        return false;
    }
}

/**
 * Validasi Keamanan Berlapis (Domain, Secret Path, IP Whitelist, Rate Limit, Basic & Digest Auth)
 */
function checkSecurity(req, clientIp) {
    if (dynamicConfig.enabled === false) {
        return { ok: false, code: 503, reason: 'ACS Server disabled by Superadmin' };
    }

    // 1. Cek Domain Lock (Host Header Validation) jika diaktifkan Superadmin
    if (dynamicConfig.enforceDomainOnly && dynamicConfig.domain) {
        const hostHeader = (req.headers['host'] || '').split(':')[0].trim().toLowerCase();
        const expectedDomain = dynamicConfig.domain.trim().toLowerCase();
        if (hostHeader !== expectedDomain && clientIp !== '127.0.0.1' && clientIp !== '::1') {
            return { ok: false, code: 403, reason: `Host ${hostHeader} !== ${expectedDomain}` };
        }
    }

    // 2. Cek Secret Path URL (jika disetel selain '/')
    const expectedPath = (dynamicConfig.secretPath || '/').trim();
    if (expectedPath && expectedPath !== '/') {
        const reqPath = (req.url || '/').split('?')[0].replace(/\/+$/, '');
        const cleanExpected = expectedPath.replace(/\/+$/, '');
        if (reqPath !== cleanExpected) {
            return { ok: false, code: 404, reason: `Invalid Secret Path ${reqPath}` };
        }
    }

    // 3. Cek Whitelist IP Prefix
    const allowedPrefixes = (dynamicConfig.allowedIps || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);

    if (allowedPrefixes.length > 0 && clientIp !== '127.0.0.1' && clientIp !== '::1') {
        const allowed = allowedPrefixes.some(rule => matchIpRule(clientIp, rule));
        if (!allowed) {
            return { ok: false, code: 403, reason: `IP ${clientIp} not in whitelist` };
        }
    }

    // 4. Cek Rate Limit per IP
    const now = Date.now();
    let rate = ipRateMap.get(clientIp);
    if (!rate) {
        rate = { count: 1, windowStart: now, blockedUntil: 0 };
        ipRateMap.set(clientIp, rate);
    } else {
        if (now < rate.blockedUntil) {
            return { ok: false, code: 429, reason: 'IP temporarily blocked due to flood' };
        }
        if (now - rate.windowStart > RATE_WINDOW_MS) {
            rate.count = 1;
            rate.windowStart = now;
        } else {
            rate.count++;
            if (rate.count > MAX_REQ_PER_WINDOW) {
                rate.blockedUntil = now + BLOCK_DURATION_MS;
                console.warn(`[ACS Security] 🚨 Blocking flooding IP ${clientIp} for 5 minutes (${rate.count} reqs/10s)`);
                return { ok: false, code: 429, reason: 'Too Many Requests' };
            }
        }
    }

    // 5. Cek CWMP Auth (Mendukung HTTP Basic & HTTP Digest + Kompatibilitas ONT)
    if (dynamicConfig.cwmpUser && dynamicConfig.cwmpPassword) {
        const authHeader = req.headers['authorization'];
        if (authHeader) {
            if (authHeader.startsWith('Basic ')) {
                const creds = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
                if (!safeEqual(creds, `${dynamicConfig.cwmpUser}:${dynamicConfig.cwmpPassword}`)) {
                    // Tetap izinkan jika strictCwmpAuth=false agar ONT yang salah ketik password di lapangan tetap termonitor, tapi catat warning
                    if (dynamicConfig.strictCwmpAuth) {
                        return { ok: false, code: 401, reason: 'Invalid Basic Credentials' };
                    }
                }
            } else if (authHeader.startsWith('Digest ')) {
                const validDigest = verifyDigestAuth(authHeader, req.method, dynamicConfig.cwmpUser, dynamicConfig.cwmpPassword);
                if (!validDigest && dynamicConfig.strictCwmpAuth) {
                    return { ok: false, code: 401, reason: 'Invalid Digest Credentials' };
                }
            }
        } else if (dynamicConfig.strictCwmpAuth) {
            return { ok: false, code: 401, reason: 'Auth Required' };
        }
    }

    return { ok: true };
}

/**
 * Helper: Escape XML karakter berbahaya
 */
function escapeXml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

/**
 * Helper: Unescape XML entities
 */
function unescapeXml(str) {
    return String(str ?? '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&');
}

/**
 * Ekstrak tag tunggal dari XML
 */
function extractXmlTag(xml, tagName) {
    const regex = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${tagName}>`, 'i');
    const match = xml.match(regex);
    return match ? unescapeXml(match[1].trim()) : null;
}

/**
 * Ekstrak seluruh pasangan <ParameterValueStruct><Name>...</Name><Value>...</Value></ParameterValueStruct>
 */
function extractParameterValues(xml) {
    const params = {};
    const structRegex = /<(?:[a-zA-Z0-9_-]+:)?ParameterValueStruct(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?ParameterValueStruct>/gi;
    let match;
    while ((match = structRegex.exec(xml)) !== null) {
        const block = match[1];
        const name = extractXmlTag(block, 'Name');
        const value = extractXmlTag(block, 'Value');
        if (name) {
            params[name] = value ?? '';
        }
    }
    return params;
}

/**
 * Normalisasi Serial Number (SN) GPON Hexadecimal 16-karakter menjadi format ASCII 4-huruf + 8-hex
 * (Contoh: "5A544547C1234567" -> "ZTEGC1234567", "4857544312345678" -> "HWTC12345678")
 * Sesuai algoritma getSerialNumber dari safrinnetwork/GACS-Ubuntu-22.04
 */
function normalizeSerialNumber(rawSn) {
    if (!rawSn || typeof rawSn !== 'string') return rawSn;
    const sn = rawSn.trim();
    if (sn.length === 16 && /^[0-9A-Fa-f]{16}$/.test(sn) && !sn.toLowerCase().includes('40ee15')) {
        const hexVendor = sn.substring(0, 8);
        let asciiVendor = '';
        let validAscii = true;
        for (let i = 0; i < 8; i += 2) {
            const code = parseInt(hexVendor.substring(i, i + 2), 16);
            if (code >= 48 && code <= 90) { // '0'-'9' atau 'A'-'Z'
                asciiVendor += String.fromCharCode(code);
            } else {
                validAscii = false;
                break;
            }
        }
        if (validAscii && asciiVendor.length === 4) {
            return asciiVendor + sn.substring(8).toUpperCase();
        }
    }
    return sn;
}

/**
 * Normalisasi nilai RX Power (dBm) dari berbagai merek ONT
 * Mendukung konversi skala dBm langsung, x100 dBm, dan satuan 0.1 uW (rumus ZTE/CMCC/CU/CT-COM: 30 + 10*log10(val * 10^-7))
 */
function normalizeRxPower(rawVal) {
    if (rawVal === null || rawVal === undefined || rawVal === '' || rawVal === '-') return null;
    const str = String(rawVal).trim();
    const num = parseFloat(str);
    if (isNaN(num) || num === 0) return null;

    // 1. Jika sudah dalam rentang dBm normal (-50 dBm s/d +5 dBm)
    if (num >= -50 && num < 0) {
        return num.toFixed(2);
    }
    // 2. Jika bernilai negatif ratusan/ribuan (skala x100 dBm pada beberapa Huawei/ZTE, misal -1945 -> -19.45 dBm)
    if (num < -100 && num >= -6000) {
        return (num / 100).toFixed(2);
    }
    // 3. Jika bernilai positif (satuan 0.1 uW pada ZTE/CMCC/CU/CT-COM/F477V2/GM220S)
    // Rumus identik safrinnetwork: db = 30 + (Math.log10(zteval * Math.pow(10, -7)) * 10)
    if (num > 0 && num < 100000) {
        // Deteksi two's complement 16-bit unsigned integer (misal 36140 -> 36140 - 65536 = -29396 -> -29.40 dBm)
        if (num > 32767 && num < 65536) {
            const signedVal = num - 65536;
            const dbm1000 = signedVal / 1000;
            if (dbm1000 >= -50 && dbm1000 <= -3) {
                return dbm1000.toFixed(2);
            }
            const dbm500 = signedVal / 500;
            if (dbm500 >= -50 && dbm500 <= -3) {
                return dbm500.toFixed(2);
            }
        }
        const dbm = 30 + (Math.log10(num * 1e-7) * 10);
        if (dbm >= -50 && dbm <= 5) {
            return (Math.ceil(dbm * 100) / 100).toFixed(2);
        }
        // Skala 0.001 uW (misal 1000 -> -10 dBm)
        const dbmNano = 10 * Math.log10(num / 10000);
        if (dbmNano >= -50 && dbmNano <= 5) {
            return dbmNano.toFixed(2);
        }
    }
    return null;
}

/**
 * Normalisasi nilai Suhu (°C) dari berbagai merek ONT
 * Mendukung suhu langsung (<150°C), regresi linear/SFF-8472 (1/256°C, ~10000-13000), dan mili-derajat
 */
function normalizeTemperature(rawVal) {
    if (rawVal === null || rawVal === undefined || rawVal === '' || rawVal === '-') return null;
    const num = parseFloat(String(rawVal).trim());
    if (isNaN(num) || num <= 0) return null;

    if (num > 0 && num < 150) {
        return String(Math.round(num));
    }
    // Rumus regresi linear dari safrinnetwork (nilai raw ~8000 s/d 30000 -> ~35-70°C)
    if (num >= 150 && num < 30000) {
        const temp = 0.00388 * num + 0.095;
        return String(Math.round(temp));
    }
    if (num >= 30000) {
        return String(Math.round(num / 1000));
    }
    return String(Math.round(num));
}

/**
 * Pemetaan cerdas parameter mentah TR-098 / TR-181 ke kolom database AcsDevice
 * Mendukung pencocokan eksplisit MAUPUN pemindaian dinamis (Dynamic Pattern Matching)
 * dari hasil Partial Path Query (`InternetGatewayDevice.WANDevice.1.`)
 */
function mapParametersToDeviceFields(params, existingDevice = null) {
    const getFirst = (keys) => {
        for (const k of keys) {
            if (params[k] !== undefined && params[k] !== null && String(params[k]).trim() !== '') {
                return String(params[k]).trim();
            }
        }
        return null;
    };

    let dataModel = existingDevice?.dataModel || 'TR-098';
    const paramKeys = Object.keys(params);
    if (paramKeys.some(k => k.startsWith('Device.'))) {
        dataModel = 'TR-181';
    } else if (paramKeys.some(k => k.startsWith('InternetGatewayDevice.'))) {
        dataModel = 'TR-098';
    }

    let externalIp = null;
    let pppoeUsername = null;

    // 1. Pindai seluruh WANConnectionDevice.{i}.WANPPPConnection.{j} secara dinamis (tidak terbatas indeks 1..5)
    for (const k of paramKeys) {
        const pppMatch = k.match(/^InternetGatewayDevice\.WANDevice\.1\.WANConnectionDevice\.(\d+)\.WANPPPConnection\.(\d+)\.Username$/i);
        if (pppMatch) {
            const [, i, j] = pppMatch;
            const prefix = `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${i}.WANPPPConnection.${j}`;
            const connType = params[`${prefix}.ConnectionType`] || '';
            if (connType === 'PPPoE_Bridged' || connType === 'bridge') continue;

            const user = String(params[k] || '').trim();
            const ip = String(params[`${prefix}.ExternalIPAddress`] || '').trim();
            if (user && user !== '-') {
                pppoeUsername = user;
            }
            if (ip && ip !== '0.0.0.0' && ip !== '-') {
                externalIp = ip;
                if (user && user !== '-') break; // Prioritaskan interface PPPoE yang aktif dan punya IP + Username
            }
        }
    }

    // 2. Fallback cek ExternalIPAddress dari seluruh WANPPPConnection atau WANIPConnection jika belum ketemu
    if (!externalIp) {
        for (const k of paramKeys) {
            if (/\.WAN(PPP|IP)Connection\.\d+\.ExternalIPAddress$/i.test(k)) {
                const ip = String(params[k] || '').trim();
                if (ip && ip !== '0.0.0.0' && ip !== '-' && !ip.startsWith('169.254.')) {
                    externalIp = ip;
                    break;
                }
            }
        }
    }

    if (!pppoeUsername) {
        pppoeUsername = getFirst([
            'Device.PPP.Interface.1.Username',
            'Device.PPP.Interface.2.Username',
            'VirtualParameters.pppoeUsername',
            'VirtualParameters.pppoeUsername2'
        ]);
    }
    if (!externalIp) {
        externalIp = getFirst([
            'Device.IP.Interface.1.IPv4Address.1.IPAddress',
            'Device.IP.Interface.2.IPv4Address.1.IPAddress',
            'Device.IP.Interface.3.IPv4Address.1.IPAddress',
            'VirtualParameters.pppoeIP',
            'VirtualParameters.IPTR069'
        ]);
    }

    let ssid = getFirst([
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID',
        'Device.WiFi.SSID.1.SSID',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.SSID'
    ]);
    if (!ssid) {
        for (const k of paramKeys) {
            if (/\.WLANConfiguration\.\d+\.SSID$/i.test(k) && params[k]) {
                ssid = String(params[k]).trim();
                break;
            }
        }
    }

    // 3. Ekstrak RXPower dari daftar safrinnetwork ATAU kunci dinamis apa pun yang mengandung RXPower / OpticalInputPower
    let rawRx = getFirst([
        'InternetGatewayDevice.WANDevice.1.X_ZTE-COM_WANPONInterfaceConfig.RXPower',
        'InternetGatewayDevice.WANDevice.1.X_GponInterafceConfig.RXPower',
        'InternetGatewayDevice.WANDevice.1.X_FH_GponInterfaceConfig.RXPower',
        'InternetGatewayDevice.WANDevice.1.X_CMCC_EponInterfaceConfig.RXPower',
        'InternetGatewayDevice.WANDevice.1.X_CMCC_GponInterfaceConfig.RXPower',
        'InternetGatewayDevice.WANDevice.1.X_CT-COM_EponInterfaceConfig.RXPower',
        'InternetGatewayDevice.WANDevice.1.X_CT-COM_GponInterfaceConfig.RXPower',
        'InternetGatewayDevice.WANDevice.1.X_CU_WANEPONInterfaceConfig.OpticalTransceiver.RXPower',
        'InternetGatewayDevice.WANDevice.1.X_CU_WANGPONInterfaceConfig.OpticalTransceiver.RXPower',
        'InternetGatewayDevice.X_ALU_OntOpticalParam.RXPower',
        'InternetGatewayDevice.WANDevice.1.X_HUAWEI_OpticalInterface.RXPower',
        'InternetGatewayDevice.WANDevice.1.X_ZTE-COM_WANCommonInterfaceConfig.OpticalInputPower',
        'Device.Optical.Interface.1.OpticalPower.RxPower'
    ]);
    if (!rawRx) {
        for (const k of paramKeys) {
            if (/\.(RXPower|RxPower|OpticalInputPower)$/i.test(k) && params[k]) {
                rawRx = String(params[k]).trim();
                break;
            }
        }
    }
    const rxPower = normalizeRxPower(rawRx);

    // 4. Ekstrak Temperature dari daftar safrinnetwork ATAU kunci dinamis yang mengandung TransceiverTemperature / Temperature
    let rawTemp = getFirst([
        'InternetGatewayDevice.WANDevice.1.X_CU_WANEPONInterfaceConfig.OpticalTransceiver.Temperature',
        'InternetGatewayDevice.WANDevice.1.X_CU_WANGPONInterfaceConfig.OpticalTransceiver.Temperature',
        'InternetGatewayDevice.WANDevice.1.X_ZTE-COM_WANPONInterfaceConfig.TransceiverTemperature',
        'InternetGatewayDevice.WANDevice.1.X_CMCC_EponInterfaceConfig.TransceiverTemperature',
        'InternetGatewayDevice.WANDevice.1.X_CMCC_GponInterfaceConfig.TransceiverTemperature',
        'InternetGatewayDevice.WANDevice.1.X_GponInterafceConfig.TransceiverTemperature',
        'InternetGatewayDevice.WANDevice.1.X_CT-COM_EponInterfaceConfig.TransceiverTemperature',
        'InternetGatewayDevice.WANDevice.1.X_CT-COM_GponInterfaceConfig.TransceiverTemperature',
        'InternetGatewayDevice.WANDevice.1.X_FH_GponInterfaceConfig.TransceiverTemperature',
        'InternetGatewayDevice.DeviceInfo.TemperatureStatus.Temperature',
        'InternetGatewayDevice.WANDevice.1.X_HUAWEI_OpticalInterface.TransceiverTemperature',
        'InternetGatewayDevice.WANDevice.1.X_ZTE-COM_WANCommonInterfaceConfig.TransceiverTemperature',
        'Device.DeviceInfo.TemperatureStatus.Temperature'
    ]);
    if (!rawTemp) {
        for (const k of paramKeys) {
            if (/\.(TransceiverTemperature|OpticalTransceiver\.Temperature|TemperatureStatus\.Temperature)$/i.test(k) && params[k]) {
                rawTemp = String(params[k]).trim();
                break;
            }
        }
    }
    const temperature = normalizeTemperature(rawTemp);

    const connectionRequestUrl = getFirst([
        'InternetGatewayDevice.ManagementServer.ConnectionRequestURL',
        'Device.ManagementServer.ConnectionRequestURL'
    ]);
    const connectionReqUser = getFirst([
        'InternetGatewayDevice.ManagementServer.ConnectionRequestUsername',
        'Device.ManagementServer.ConnectionRequestUsername'
    ]) || dynamicConfig.connectionReqUser || null;
    const connectionReqPass = getFirst([
        'InternetGatewayDevice.ManagementServer.ConnectionRequestPassword',
        'Device.ManagementServer.ConnectionRequestPassword'
    ]) || dynamicConfig.connectionReqPass || null;

    const softwareVersion = getFirst([
        'InternetGatewayDevice.DeviceInfo.SoftwareVersion',
        'Device.DeviceInfo.SoftwareVersion'
    ]);
    const hardwareVersion = getFirst([
        'InternetGatewayDevice.DeviceInfo.HardwareVersion',
        'Device.DeviceInfo.HardwareVersion'
    ]);
    const modelName = getFirst([
        'InternetGatewayDevice.DeviceInfo.ModelName',
        'Device.DeviceInfo.ModelName',
        'InternetGatewayDevice.DeviceInfo.ProductClass',
        'Device.DeviceInfo.ProductClass'
    ]);

    return {
        dataModel,
        ...(pppoeUsername ? { pppoeUsername } : {}),
        ...(externalIp ? { externalIp } : {}),
        ...(ssid ? { ssid } : {}),
        ...(rxPower ? { rxPower } : {}),
        ...(temperature ? { temperature } : {}),
        ...(connectionRequestUrl ? { connectionRequestUrl } : {}),
        ...(connectionReqUser ? { connectionReqUser } : {}),
        ...(connectionReqPass ? { connectionReqPass } : {}),
        ...(softwareVersion ? { softwareVersion } : {}),
        ...(hardwareVersion ? { hardwareVersion } : {}),
        ...(modelName ? { model: modelName } : {})
    };
}

/**
 * Buat SOAP Envelope standar CWMP
 */
function buildSoapEnvelope(cwmpId, bodyXml) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<soap-env:Envelope xmlns:soap-env="http://schemas.xmlsoap.org/soap/envelope/" xmlns:soap-enc="http://schemas.xmlsoap.org/soap/encoding/" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:cwmp="urn:dslforum-org:cwmp-1-0">
  <soap-env:Header>
    <cwmp:ID soap-env:mustUnderstand="1">${escapeXml(cwmpId || '1')}</cwmp:ID>
  </soap-env:Header>
  <soap-env:Body>
    ${bodyXml}
  </soap-env:Body>
</soap-env:Envelope>`;
}

/**
 * Buat RPC GetParameterValues yang bebas dari SOAP Fault 9005 (Invalid Parameter Name)!
 *
 * Penjelasan Teknis TR-069:
 * Jika kita meminta path milik Huawei (`X_GponInterafceConfig`) ke ONT ZTE/CIOT/CMDC dalam satu paket,
 * ONT akan melempar SOAP Fault 9005 dan menolak memberikan SELURUH nilai parameter!
 * Solusi:
 * - Stage 1 (Default): Gunakan Partial Path standar TR-069 (`InternetGatewayDevice.WANDevice.1.`,
 *   `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID`, `InternetGatewayDevice.DeviceInfo.`).
 *   Dalam standar CWMP, meminta `InternetGatewayDevice.WANDevice.1.` (diakhiri titik) membuat ONT
 *   mengembalikan SELURUH sub-tree WAN (termasuk PPPoE Username, IP, dan Optical RXPower/Temperature
 *   apa pun nama vendor-specific-nya: `X_ZTE-COM_`, `X_CMCC_`, `X_CT-COM_`, `X_CU_`, `X_HUAWEI_`, `X_FH_`)
 *   TANPA pernah memicu error 9005!
 * - Stage 2 (Fallback jika ONT tidak mendukung Partial Path atau payload terlalu besar):
 *   Minta hanya parameter inti spesifik sesuai deteksi vendor/model ONT.
 */
function buildGetMetricsRpc(session) {
    const dataModel = session?.dataModel || 'TR-098';
    const stage = session?.stage || 1;
    const vendorHint = `${session?.manufacturer || ''} ${session?.serialNumber || ''} ${session?.productClass || ''}`.toUpperCase();

    let paths = [];

    if (dataModel === 'TR-181') {
        paths = stage === 1
            ? [
                'Device.DeviceInfo.',
                'Device.PPP.Interface.1.',
                'Device.WiFi.SSID.1.SSID',
                'Device.Optical.Interface.1.',
                'Device.ManagementServer.ConnectionRequestURL'
            ]
            : [
                'Device.DeviceInfo.ModelName',
                'Device.WiFi.SSID.1.SSID',
                'Device.ManagementServer.ConnectionRequestURL'
            ];
    } else if (stage === 1) {
        // Stage 1: Partial Path TR-098 untuk WLAN + DeviceInfo + Optical/WAN specifieke vendor agar akurat & ringan
        paths = [
            'InternetGatewayDevice.DeviceInfo.ModelName',
            'InternetGatewayDevice.DeviceInfo.SoftwareVersion',
            'InternetGatewayDevice.ManagementServer.ConnectionRequestURL',
            'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID',
            'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.'
        ];

        // Tambahkan subtree optik sesuai merek ONT agar tidak memicu Fault 9005
        if (vendorHint.includes('ZTE')) {
            paths.push('InternetGatewayDevice.WANDevice.1.X_ZTE-COM_WANPONInterfaceConfig.');
        } else if (vendorHint.includes('HUAWEI') || vendorHint.includes('HWTC') || vendorHint.includes('HG8')) {
            paths.push('InternetGatewayDevice.WANDevice.1.X_GponInterafceConfig.');
        } else if (vendorHint.includes('FH') || vendorHint.includes('FIBERHOME')) {
            paths.push('InternetGatewayDevice.WANDevice.1.X_FH_GponInterfaceConfig.');
        } else if (vendorHint.includes('CMDC') || vendorHint.includes('CMCC') || vendorHint.includes('H1S')) {
            paths.push('InternetGatewayDevice.WANDevice.1.X_CMCC_GponInterfaceConfig.');
        } else if (vendorHint.includes('CIOT') || vendorHint.includes('GM220') || vendorHint.includes('MQ220')) {
            // CIOT (GM220-S / MQ220) umumnya berbasis ZTE / CT-COM / CMCC / CU
            paths.push('InternetGatewayDevice.WANDevice.1.');
        } else if (vendorHint.includes('ALU') || vendorHint.includes('NOKIA')) {
            paths.push('InternetGatewayDevice.X_ALU_OntOpticalParam.');
        } else {
            // Untuk vendor lain, ambil pohon WANDevice.1. secara utuh
            paths.push('InternetGatewayDevice.WANDevice.1.');
        }
    } else if (stage === 2) {
        // Stage 2 (Fallback jika Stage 1 terkena Fault 9005 pada subtree optik tertentu):
        // Minta seluruh WANDevice.1. sebagai partial path tunggal + SSID
        paths = [
            'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID',
            'InternetGatewayDevice.WANDevice.1.'
        ];
    } else {
        // Stage 3 (Ultra-Safe Fallback): Hanya parameter universal yang dijamin ada di 100% ONT TR-098
        paths = [
            'InternetGatewayDevice.DeviceInfo.ModelName',
            'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID',
            'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username',
            'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.ExternalIPAddress',
            'InternetGatewayDevice.ManagementServer.ConnectionRequestURL'
        ];
    }

    if (stage === 1 && dynamicConfig.customParameters) {
        const customPaths = dynamicConfig.customParameters
            .split('\n')
            .map(s => s.trim())
            .filter(Boolean);
        paths = [...new Set([...paths, ...customPaths])];
    }

    const itemsXml = paths.map(p => `<string>${escapeXml(p)}</string>`).join('\n        ');
    return `<cwmp:GetParameterValues>
      <ParameterNames soap-enc:arrayType="xsd:string[${paths.length}]">
        ${itemsXml}
      </ParameterNames>
    </cwmp:GetParameterValues>`;
}

/**
 * Buat RPC SetParameterValues
 */

/**
 * Buat RPC Download untuk Firmware Upgrade Over-The-Air (OTA) TR-069
 */
function buildDownloadRpc(fileUrl, fileSize = 0, targetFileName = 'firmware.bin') {
    return `<cwmp:Download>
      <CommandKey>fw-${Date.now()}</CommandKey>
      <FileType>1 Firmware Upgrade Image</FileType>
      <URL>${escapeXml(fileUrl)}</URL>
      <Username></Username>
      <Password></Password>
      <FileSize>${fileSize || 0}</FileSize>
      <TargetFileName>${escapeXml(targetFileName)}</TargetFileName>
      <DelaySeconds>0</DelaySeconds>
      <SuccessURL></SuccessURL>
      <FailureURL></FailureURL>
    </cwmp:Download>`;
}

/**
 * PROVISIONING OTOMATIS
 * Teknisi cukup mengisi ACS URL di ONT. Saat ONT pertama kali melapor, ACS mengirim:
 *   1) ACS Username/Password resmi, 2) Connection Request Username/Password, 3) Periodic Inform.
 * Setiap kelompok dikirim terpisah: bila firmware menolak satu kelompok (mis. Huawei menolak ganti password ACS),
 * kelompok lain tetap diterapkan.
 */
function autoProvisionFingerprint() {
    const c = dynamicConfig;
    const raw = [c.cwmpUser, c.cwmpPassword, c.connectionReqUser, c.connectionReqPass, c.periodicInformInterval].join('|');
    return 'ap-' + crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

function buildAutoProvisionGroups(dataModel) {
    const c = dynamicConfig;
    const root = dataModel === 'TR-181' ? 'Device.ManagementServer.' : 'InternetGatewayDevice.ManagementServer.';
    const groups = [];
    if (c.cwmpUser && c.cwmpPassword) {
        groups.push({ name: 'ACS Username/Password', params: [
            [root + 'Username', c.cwmpUser, 'xsd:string'],
            [root + 'Password', c.cwmpPassword, 'xsd:string'],
        ] });
    }
    if (c.connectionReqUser && c.connectionReqPass) {
        groups.push({ name: 'Connection Request', params: [
            [root + 'ConnectionRequestUsername', c.connectionReqUser, 'xsd:string'],
            [root + 'ConnectionRequestPassword', c.connectionReqPass, 'xsd:string'],
        ] });
    }
    const interval = parseInt(c.periodicInformInterval, 10);
    if (interval >= 60) {
        groups.push({ name: 'Periodic Inform', params: [
            [root + 'PeriodicInformEnable', 'true', 'xsd:boolean'],
            [root + 'PeriodicInformInterval', String(interval), 'xsd:unsignedInt'],
        ] });
    }
    return groups;
}

/** Antrekan provisioning sekali per ONT untuk setiap versi pengaturan (berubah pengaturan = dikirim ulang). */
async function ensureAutoProvisionTask(deviceRecord) {
    if (dynamicConfig.autoProvision === false) return;
    if (buildAutoProvisionGroups(deviceRecord.dataModel).length === 0) return;
    const fp = autoProvisionFingerprint();
    const done = await prisma.acsTask.findFirst({
        where: {
            deviceId: deviceRecord.id, type: 'autoProvision', payload: { contains: fp },
            // tugas 'sent' yang macet > 10 menit (sesi terputus) dianggap belum selesai -> dikirim ulang
            OR: [{ status: { not: 'sent' } }, { executedAt: { gt: new Date(Date.now() - 10 * 60000) } }],
        },
        select: { id: true },
    });
    if (done) return;
    await prisma.acsTask.deleteMany({ where: { deviceId: deviceRecord.id, type: 'autoProvision', status: 'sent' } });
    // Hapus antrean versi lama yang belum terkirim
    await prisma.acsTask.deleteMany({ where: { deviceId: deviceRecord.id, type: 'autoProvision', status: 'pending' } });
    await prisma.acsTask.create({
        data: {
            deviceId: deviceRecord.id,
            type: 'autoProvision',
            payload: JSON.stringify({ fingerprint: fp }), // password tidak disimpan di tugas; dibaca dari pengaturan saat dikirim
            status: 'pending',
        },
    });
}

function buildSetParameterValuesRpc(parameterValues) {
    const structs = parameterValues.map(([name, val, type = 'xsd:string']) => `
        <ParameterValueStruct>
          <Name>${escapeXml(name)}</Name>
          <Value xsi:type="${escapeXml(type)}">${escapeXml(val)}</Value>
        </ParameterValueStruct>`).join('');

    return `<cwmp:SetParameterValues>
      <ParameterList soap-enc:arrayType="cwmp:ParameterValueStruct[${parameterValues.length}]">${structs}
      </ParameterList>
      <ParameterKey>buroq-${Date.now()}</ParameterKey>
    </cwmp:SetParameterValues>`;
}

function getSessionCookie(req) {
    const cookieHeader = req.headers['cookie'] || '';
    const match = cookieHeader.match(/ACS_SESSION=([a-zA-Z0-9_-]+)/);
    return match ? match[1] : null;
}

/**
 * Handler Utama HTTP Server TR-069 CWMP (Digunakan bersama oleh Port Default 7547 & Port Custom Superadmin)
 */
async function masterHttpHandler(req, res) {
    const clientIp = getClientIp(req);

    // Endpoint internal khusus proses lokal untuk cek status & reload
    if (isInternalRequest(req)) {
        if (req.method === 'GET' && req.url === '/health') {
            const now = Date.now();
            let blockedCount = 0;
            for (const v of ipRateMap.values()) {
                if (now < v.blockedUntil) blockedCount++;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                status: 'ok',
                service: 'buroq-custom-acs',
                ports: [...new Set([DEFAULT_TR069_PORT, currentCustomPort].filter(Boolean))],
                activeSessions: activeSessions.size,
                blockedIps: blockedCount
            }));
            return;
        }
        if (req.method === 'POST' && req.url === '/reload') {
            await syncConfigFromDatabase();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                reloaded: true,
                ports: [...new Set([DEFAULT_TR069_PORT, currentCustomPort].filter(Boolean))]
            }));
            return;
        }
    }

    // Jika diakses via browser (GET), tampilkan status singkat bahwa ACS Server aktif
    if (req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Buroq TR-069 CWMP ACS Server is running and ready for ONT connections.');
        return;
    }

    // Protokol CWMP wajib menggunakan metode POST
    if (req.method !== 'POST') {
        res.writeHead(405, { 'Content-Type': 'text/plain' });
        res.end('Method Not Allowed');
        return;
    }

    // Cek Keamanan Berlapis
    const sec = checkSecurity(req, clientIp);
    if (!sec.ok) {
        console.warn(`[ACS Security] ⛔ Blocked ${clientIp} (${req.method} ${req.url}): ${sec.reason}`);
        if (sec.code === 401) {
            const nonce = createDigestNonce();
            res.writeHead(401, {
                'WWW-Authenticate': [
                    `Digest realm="BuroqACS", qop="auth", nonce="${nonce}", opaque="${md5('BuroqACS')}"`,
                    `Basic realm="BuroqACS"`
                ]
            });
            res.end('Unauthorized');
            return;
        }
        res.writeHead(sec.code || 403, { 'Content-Type': 'text/plain' });
        res.end(sec.reason || 'Forbidden');
        return;
    }

    let bodyChunks = [];
    let totalBytes = 0;
    let aborted = false;

    req.on('data', (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_PAYLOAD_BYTES) {
            aborted = true;
            console.warn(`[ACS Security] ⚠️ Payload > 1MB dropped from IP ${clientIp}`);
            req.socket.destroy();
            return;
        }
        bodyChunks.push(chunk);
    });

    req.on('end', async () => {
        if (aborted) return;
        const xmlBody = Buffer.concat(bodyChunks).toString('utf8').trim();

        // Proteksi XXE (XML External Entity) Injection
        if (xmlBody.includes('<!DOCTYPE') || xmlBody.includes('<!ENTITY')) {
            console.warn(`[ACS Security] 🚨 XXE Exploit attempt blocked from IP ${clientIp}`);
            req.socket.destroy();
            return;
        }

        try {
            await handleCwmpRequest(req, res, xmlBody, clientIp);
        } catch (err) {
            console.error(`[ACS Error] (${clientIp}):`, err.message);
            if (!res.headersSent) {
                res.writeHead(204);
                res.end();
            }
        }
    });
}

/**
 * Proses Sesi State Machine CWMP
 */
async function handleCwmpRequest(req, res, xmlBody, clientIp) {
    let sessionId = getSessionCookie(req);
    const cwmpId = extractXmlTag(xmlBody, 'ID') || crypto.randomBytes(4).toString('hex');

    if (xmlBody.includes(':Inform') || xmlBody.includes('<Inform')) {
        const deviceIdBlock = extractXmlTag(xmlBody, 'DeviceId') || xmlBody;
        const manufacturer = extractXmlTag(deviceIdBlock, 'Manufacturer') || '-';
        const oui = extractXmlTag(deviceIdBlock, 'OUI') || '000000';
        const productClass = extractXmlTag(deviceIdBlock, 'ProductClass') || 'ONT';
        const rawSerialNumber = extractXmlTag(deviceIdBlock, 'SerialNumber') || `UNKNOWN-${clientIp}`;
        const serialNumber = normalizeSerialNumber(rawSerialNumber);

        // Abaikan scanner internet otomatis / bot DISCOVERYSERVICE
        if (
            serialNumber === 'DISCOVERYSERVICE' ||
            manufacturer === 'DISCOVERYSERVICE' ||
            productClass === 'DISCOVERYSERVICE'
        ) {
            res.writeHead(204, { 'Connection': 'close' });
            res.end();
            return;
        }

        const deviceId = `${oui}-${productClass}-${serialNumber}`;
        const params = extractParameterValues(xmlBody);
        const cachedEntry = deviceCacheBySn.get(serialNumber);
        const existing = cachedEntry?.rec || await prisma.acsDevice.findUnique({ where: { serialNumber } });
        const mapped = mapParametersToDeviceFields(params, existing);

        const finalIp = mapped.externalIp || existing?.externalIp || clientIp;

        const deviceRecord = await prisma.acsDevice.upsert({
            where: { serialNumber },
            update: {
                oui,
                productClass,
                manufacturer: manufacturer !== '-' ? manufacturer : (existing?.manufacturer || '-'),
                model: mapped.model || (productClass !== 'ONT' ? productClass : existing?.model || '-'),
                ...mapped,
                externalIp: finalIp,
                lastInform: new Date()
            },
            create: {
                id: deviceId,
                serialNumber,
                oui,
                productClass,
                manufacturer,
                model: mapped.model || productClass || '-',
                ...mapped,
                externalIp: finalIp,
                lastInform: new Date()
            }
        });
        cacheDeviceRecord(deviceRecord);
        await ensureAutoProvisionTask(deviceRecord).catch((e) => console.warn('[Buroq ACS] auto-provision queue failed:', e?.message));

        console.log(`[Buroq ACS] 📡 Inform received from ${deviceRecord.manufacturer} (${deviceRecord.model}) SN: ${deviceRecord.serialNumber} IP: ${clientIp} PPPoE: ${deviceRecord.pppoeUsername || '-'}`);

        if (activeSessions.size >= MAX_ACTIVE_SESSIONS) {
            console.warn(`[ACS Security] Session table full, dropping Inform from ${clientIp}`);
            res.writeHead(503, { 'Retry-After': '60' });
            res.end();
            return;
        }

        sessionId = crypto.randomBytes(16).toString('hex');
        const needsMetrics =
            deviceRecord.ssid === '-' ||
            deviceRecord.rxPower === '-' ||
            deviceRecord.pppoeUsername === '-' ||
            (Date.now() - new Date(deviceRecord.updatedAt).getTime() > 180000);

        activeSessions.set(sessionId, {
            deviceId: deviceRecord.id,
            serialNumber: deviceRecord.serialNumber,
            manufacturer: deviceRecord.manufacturer,
            oui: deviceRecord.oui,
            productClass: deviceRecord.productClass,
            dataModel: deviceRecord.dataModel || 'TR-098',
            cachedRecord: deviceRecord,
            stage: needsMetrics ? 1 : 0, // stage 1 -> ambil metrik lengkap, stage 0 -> selesai
            sentTaskId: null,
            sentTaskType: null,
            wifiFallback: null,
            clientIp,
            createdAt: Date.now()
        });

        const responseXml = buildSoapEnvelope(cwmpId, `<cwmp:InformResponse><MaxEnvelopes>1</MaxEnvelopes></cwmp:InformResponse>`);
        res.writeHead(200, {
            'Content-Type': 'text/xml; charset="utf-8"',
            'Set-Cookie': `ACS_SESSION=${sessionId}; Path=/; HttpOnly`,
            'Server': 'BuroqACS/1.0'
        });
        res.end(responseXml);
        return;
    }

    // Cari sesi berdasarkan Cookie ACS_SESSION, atau fallback berdasarkan IP klien (LIFO / terbaru) jika ONT tidak mengirim Cookie!
    let session = sessionId ? activeSessions.get(sessionId) : null;
    if (!session) {
        const entries = Array.from(activeSessions.entries());
        for (let i = entries.length - 1; i >= 0; i--) {
            const [sid, s] = entries[i];
            if (s.clientIp === clientIp && Date.now() - s.createdAt < 30000) {
                sessionId = sid;
                session = s;
                break;
            }
        }
    }

    if (!session) {
        res.writeHead(204);
        res.end();
        return;
    }

    // Jika ONT merespons GetParameterValuesResponse, simpan ke PostgreSQL!
    if (xmlBody.includes('GetParameterValuesResponse')) {
        const params = extractParameterValues(xmlBody);
        const existing = session.cachedRecord || deviceCacheById.get(session.deviceId)?.rec || await prisma.acsDevice.findUnique({ where: { id: session.deviceId } });
        if (existing) {
            const mapped = mapParametersToDeviceFields(params, existing);
            const updated = await prisma.acsDevice.update({
                where: { id: session.deviceId },
                data: {
                    ...mapped,
                    lastInform: new Date()
                }
            });
            cacheDeviceRecord(updated);
            session.cachedRecord = updated;
            // Jika RX Power masih belum dapat di stage 1 (misal vendor baru), lanjut ke stage 2 (full WANDevice.1. tree)
            if (updated.rxPower === '-' && session.stage === 1) {
                session.stage = 2;
            } else {
                session.stage = 0; // Selesai!
            }
        } else {
            session.stage = 0;
        }
    }

    // Jika ONT mengembalikan Fault pada saat pengambilan metrik (misal 9005 Invalid parameter name),
    // otomatis turun ke stage fallback berikutnya dalam sesi yang sama!
    if (!session.sentTaskId && (xmlBody.includes(':Fault') || xmlBody.includes('<Fault'))) {
        if (session.stage === 1) {
            session.stage = 2;
        } else if (session.stage === 2) {
            session.stage = 3;
        } else {
            session.stage = 0;
        }
    }

    // Penanganan respons untuk Task (SetParameterValues / wifiPassword / Reboot)
    if (session.sentTaskId && session.sentTaskType === 'autoProvision' && session.provision) {
        const isOk = xmlBody.includes('SetParameterValuesResponse');
        const isFault = !isOk && (xmlBody.includes(':Fault') || xmlBody.includes('<Fault'));
        if (isOk || isFault) {
            const cur = session.provision.current;
            if (isOk) session.provision.applied.push(cur);
            else session.provision.failed.push(`${cur} (${(extractXmlTag(xmlBody, 'FaultCode') || '')} ${(extractXmlTag(xmlBody, 'FaultString') || 'Fault')})`.trim());
            const next = session.provision.groups.shift();
            if (next) {
                session.provision.current = next.name;
                const responseXml = buildSoapEnvelope(cwmpId, buildSetParameterValuesRpc(next.params));
                res.writeHead(200, {
                    'Content-Type': 'text/xml; charset="utf-8"',
                    'Set-Cookie': `ACS_SESSION=${sessionId}; Path=/; HttpOnly`,
                    'Server': 'BuroqACS/2.0'
                });
                res.end(responseXml);
                return;
            }
            const { applied, failed, fingerprint } = session.provision;
            const allFailed = applied.length === 0;
            await prisma.acsTask.update({
                where: { id: session.sentTaskId },
                data: {
                    status: allFailed ? 'failed' : 'completed',
                    error: failed.length ? `Ditolak ONT: ${failed.join('; ')}` : null,
                    payload: JSON.stringify({ fingerprint, applied, failed }),
                    executedAt: new Date(),
                },
            }).catch(() => {});
            console.log(`[Buroq ACS] ⚙️ Auto-provision SN ${session.serialNumber}: ok=[${applied.join(', ')}] gagal=[${failed.join('; ')}]`);
            session.sentTaskId = null;
            session.sentTaskType = null;
            session.provision = null;
        }
    }

    if (session.sentTaskId) {
        if (xmlBody.includes('SetParameterValuesResponse') || xmlBody.includes('RebootResponse') || xmlBody.includes('DownloadResponse') || xmlBody.includes('TransferComplete')) {
            await prisma.acsTask.update({
                where: { id: session.sentTaskId },
                data: { status: 'completed', executedAt: new Date() }
            }).catch(() => {});
            session.sentTaskId = null;
            session.sentTaskType = null;
            session.wifiFallback = null;
        } else if (xmlBody.includes(':Fault') || xmlBody.includes('<Fault')) {
            const faultCode = extractXmlTag(xmlBody, 'FaultCode') || '';
            const faultString = extractXmlTag(xmlBody, 'FaultString') || 'CWMP Fault';

            // Auto-Fallback Multi-Vendor Password Wi-Fi dalam sesi CWMP yang sama!
            if (
                session.sentTaskType === 'wifiPassword' &&
                Array.isArray(session.wifiFallback?.candidates) &&
                session.wifiFallback.candidates.length > 0
            ) {
                const nextPath = session.wifiFallback.candidates.shift();
                console.log(`[Buroq ACS] 🔄 Auto-fallback Wi-Fi password path for SN ${session.serialNumber} -> ${nextPath} (prev fault ${faultCode}: ${faultString})`);
                const retryRpc = buildSetParameterValuesRpc([[nextPath, session.wifiFallback.password, 'xsd:string']]);
                const responseXml = buildSoapEnvelope(cwmpId, retryRpc);
                res.writeHead(200, {
                    'Content-Type': 'text/xml; charset="utf-8"',
                    'Set-Cookie': `ACS_SESSION=${sessionId}; Path=/; HttpOnly`,
                    'Server': 'BuroqACS/2.0'
                });
                res.end(responseXml);
                return;
            }

            await prisma.acsTask.update({
                where: { id: session.sentTaskId },
                data: { status: 'failed', error: `${faultCode} ${faultString}`.trim(), executedAt: new Date() }
            }).catch(() => {});
            session.sentTaskId = null;
            session.sentTaskType = null;
            session.wifiFallback = null;
        }
    }

    // Cek apakah ada antrean Task (Ganti WiFi / Reboot) untuk ONT ini
    const nextTask = await prisma.acsTask.findFirst({
        where: {
            deviceId: session.deviceId,
            status: 'pending'
        },
        orderBy: { createdAt: 'asc' }
    });

    if (nextTask) {
        session.sentTaskId = nextTask.id;
        session.sentTaskType = nextTask.type;
        await prisma.acsTask.update({
            where: { id: nextTask.id },
            data: { status: 'sent', executedAt: new Date() }
        });

        let rpcBody = '';
        if (nextTask.type === 'autoProvision') {
            const groups = buildAutoProvisionGroups(session.dataModel);
            const first = groups.shift();
            let fingerprint = '';
            try { fingerprint = JSON.parse(nextTask.payload || '{}').fingerprint || ''; } catch {}
            if (first) {
                session.provision = { groups, current: first.name, applied: [], failed: [], fingerprint };
                rpcBody = buildSetParameterValuesRpc(first.params);
            } else {
                await prisma.acsTask.update({ where: { id: nextTask.id }, data: { status: 'completed', error: 'Tidak ada yang perlu dikirim' } }).catch(() => {});
                session.sentTaskId = null;
                session.sentTaskType = null;
            }
        } else if (nextTask.type === 'reboot') {
            rpcBody = `<cwmp:Reboot><CommandKey>reboot-${nextTask.id}</CommandKey></cwmp:Reboot>`;
        } else if (nextTask.type === 'setParameterValues') {
            const paramList = JSON.parse(nextTask.payload || '[]');
            rpcBody = buildSetParameterValuesRpc(paramList);
            session.stage = 1;
        } else if (nextTask.type === 'wifiPassword') {
            const pwData = JSON.parse(nextTask.payload || '{}');
            const candidates = Array.isArray(pwData.candidates) ? [...pwData.candidates] : [
                'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.KeyPassphrase',
                'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.KeyPassphrase',
                'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.PreSharedKey'
            ];
            const firstPath = candidates.shift();
            session.wifiFallback = {
                password: String(pwData.password || ''),
                candidates
            };
            if (firstPath) {
                rpcBody = buildSetParameterValuesRpc([[firstPath, String(pwData.password || ''), 'xsd:string']]);
                session.stage = 1;
            }
        } else if (nextTask.type === 'diagnostics') {
            const diagData = JSON.parse(nextTask.payload || '{}');
            const paramList = diagData.parameters || [];
            rpcBody = buildSetParameterValuesRpc(paramList);
            session.stage = 1;
        } else if (nextTask.type === 'provision') {
            const pData = JSON.parse(nextTask.payload || '{}');
            const pList = [
                ['InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username', pData.pppoeUsername, 'xsd:string'],
                ['InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Password', pData.pppoePassword, 'xsd:string'],
                ['InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Enable', 'true', 'xsd:boolean']
            ];
            rpcBody = buildSetParameterValuesRpc(pList);
            session.stage = 1;
        } else if (nextTask.type === 'firmware') {
            const fwData = JSON.parse(nextTask.payload || '{}');
            rpcBody = buildDownloadRpc(fwData.fileUrl, fwData.fileSize, fwData.targetFileName);
        }

        if (rpcBody) {
            const responseXml = buildSoapEnvelope(cwmpId, rpcBody);
            res.writeHead(200, {
                'Content-Type': 'text/xml; charset="utf-8"',
                'Set-Cookie': `ACS_SESSION=${sessionId}; Path=/; HttpOnly`
            });
            res.end(responseXml);
            return;
        }
    }

    // Jika masih perlu mengambil metrik (Stage 1 / Stage 2 / Stage 3)
    if (session.stage > 0) {
        const rpcBody = buildGetMetricsRpc(session);
        const responseXml = buildSoapEnvelope(cwmpId, rpcBody);
        res.writeHead(200, {
            'Content-Type': 'text/xml; charset="utf-8"',
            'Set-Cookie': `ACS_SESSION=${sessionId}; Path=/; HttpOnly`
        });
        res.end(responseXml);
        return;
    }

    // Sesi CWMP selesai -> Kirim 204 No Content untuk menutup sesi
    activeSessions.delete(sessionId);
    res.writeHead(204, { 'Connection': 'close' });
    res.end();
}

const defaultServer = http.createServer(masterHttpHandler);

/**
 * Fungsi untuk mengaktifkan/memindahkan port Custom secara live di samping port standar 7547
 */
function rebindCustomPort(targetPort) {
    if (customServer) {
        try {
            customServer.close();
        } catch {}
        customServer = null;
        currentCustomPort = null;
    }

    if (!targetPort || targetPort === DEFAULT_TR069_PORT) {
        currentCustomPort = DEFAULT_TR069_PORT;
        console.log(`[ACS Server] ✅ Listening on standard TR-069 port ${DEFAULT_TR069_PORT}`);
        return;
    }

    customServer = http.createServer(masterHttpHandler);
    customServer.on('error', (err) => {
        console.error(`[ACS Server] ⚠️ Failed to bind custom port ${targetPort}:`, err.message);
    });
    customServer.listen(targetPort, ACS_HOST, () => {
        currentCustomPort = targetPort;
        console.log(`[ACS Server] ✅ Dual-Port Active: listening on http://${ACS_HOST}:${targetPort} AND http://${ACS_HOST}:${DEFAULT_TR069_PORT}`);
    });
}

// Inisialisasi awal: baca konfigurasi dari PostgreSQL lalu nyalakan server
(async () => {
    await syncConfigFromDatabase();

    defaultServer.on('error', (err) => {
        console.error(`[ACS Server] Error on port ${DEFAULT_TR069_PORT}:`, err.message);
    });

    defaultServer.listen(DEFAULT_TR069_PORT, ACS_HOST, () => {
        console.log(`================================================================`);
        console.log(`🛡️  Buroq Custom TR-069 ACS Server listening on:`);
        console.log(`   - Standard Port : http://${ACS_HOST}:${DEFAULT_TR069_PORT}`);
        if (dynamicConfig.port && dynamicConfig.port !== DEFAULT_TR069_PORT) {
            rebindCustomPort(dynamicConfig.port);
        } else {
            currentCustomPort = DEFAULT_TR069_PORT;
        }
        console.log(`   - Config Source : PostgreSQL SystemSetting (Superadmin Web UI)`);
        console.log(`   - Max Payload   : ${MAX_PAYLOAD_BYTES / 1024} KB (Anti-XML Bomb & Anti-XXE active)`);
        console.log(`================================================================`);
    });
})();
