/**
 * ============================================================================
 * BUROQ ACS CORE ADAPTER (lib/genieacs.js)
 * ============================================================================
 * Modul inti Buroq ACS berbasis PostgreSQL & TR-069 CWMP langsung tanpa
 * ketergantungan layanan eksternal.
 * ============================================================================
 */

import crypto from 'crypto';
import db from '@/lib/db';

export const ACS_DEVICE_SELECT = {
    id: true,
    serialNumber: true,
    oui: true,
    productClass: true,
    manufacturer: true,
    model: true,
    softwareVersion: true,
    hardwareVersion: true,
    pppoeUsername: true,
    externalIp: true,
    ssid: true,
    rxPower: true,
    temperature: true,
    dataModel: true,
    connectionRequestUrl: true,
    connectionReqUser: true,
    connectionReqPass: true,
    lastInform: true
};

/**
 * Guard SSRF: ConnectionRequestURL berasal dari perangkat (tidak tepercaya).
 * Hanya izinkan http(s) ke IPv4 literal non-loopback/non-link-local/non-multicast.
 */
function isSafeConnectionRequestUrl(rawUrl) {
    try {
        const u = new URL(rawUrl);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
        const host = u.hostname;
        const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
        if (!m) return false;
        const [a, b] = [Number(m[1]), Number(m[2])];
        if ([m[1], m[2], m[3], m[4]].some(o => Number(o) > 255)) return false;
        if (a === 0 || a === 127 || a >= 224) return false;
        if (a === 169 && b === 254) return false;
        const port = u.port ? Number(u.port) : (u.protocol === 'https:' ? 443 : 80);
        return port > 0 && port < 65536;
    } catch {
        return false;
    }
}

/**
 * Memicu Connection Request (HTTP Basic / Digest Auth) ke modem ONT
 * agar modem segera menghubungi Buroq ACS Server tanpa menunggu PeriodicInform.
 */
export async function triggerConnectionRequest(device) {
    const url = device?.connectionRequestUrl;
    if (!url || !isSafeConnectionRequestUrl(url)) return false;

    const username = device.connectionReqUser || '';
    const password = device.connectionReqPass || '';

    try {
        const headers = {};
        if (username && password) {
            headers['Authorization'] = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
        }

        const res1 = await fetch(url, {
            method: 'GET',
            headers,
            redirect: 'manual',
            signal: AbortSignal.timeout(3000)
        });

        if (res1.ok || res1.status === 204) return true;

        const wwwAuth = res1.headers.get('www-authenticate') || '';
        if (res1.status === 401 && wwwAuth.toLowerCase().startsWith('digest') && username) {
            const extractParam = (key) => {
                const match = wwwAuth.match(new RegExp(`${key}="([^"]+)"`, 'i'));
                return match ? match[1] : '';
            };

            const realm = extractParam('realm');
            const nonce = extractParam('nonce');
            const qop = extractParam('qop') || 'auth';
            const opaque = extractParam('opaque');

            const parsedUrl = new URL(url);
            const uri = parsedUrl.pathname + (parsedUrl.search || '');
            const nc = '00000001';
            const cnonce = crypto.randomBytes(8).toString('hex');

            const md5 = (str) => crypto.createHash('md5').update(str).digest('hex');
            const ha1 = md5(`${username}:${realm}:${password}`);
            const ha2 = md5(`GET:${uri}`);
            const responseHash = qop
                ? md5(`${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}`)
                : md5(`${ha1}:${nonce}:${ha2}`);

            let digestHeader = `Digest username="${username}", realm="${realm}", nonce="${nonce}", uri="${uri}", response="${responseHash}"`;
            if (qop) digestHeader += `, qop=${qop}, nc=${nc}, cnonce="${cnonce}"`;
            if (opaque) digestHeader += `, opaque="${opaque}"`;

            const res2 = await fetch(url, {
                method: 'GET',
                headers: { Authorization: digestHeader },
                redirect: 'manual',
                signal: AbortSignal.timeout(3000)
            });

            return res2.ok || res2.status === 204;
        }
    } catch {
        // ONT di balik NAT / sedang offline: task tetap tersimpan di PostgreSQL
        // dan otomatis dieksekusi saat Periodic Inform berikutnya.
    }
    return false;
}

/**
 * Format baris AcsDevice (PostgreSQL) langsung ke objek ringan standar UI Web & Mobile
 * tanpa pembungkus objek bersarang yang berat.
 */
export function parseAcsDevice(d) {
    if (!d) return null;
    if (d.serial !== undefined && d.pppoe_user !== undefined) return d;

    return {
        _id: d.id,
        id: d.id,
        serial: d.serialNumber || '-',
        model: d.model || d.productClass || '-',
        manufacturer: d.manufacturer || '-',
        softwareVersion: d.softwareVersion || '-',
        hardwareVersion: d.hardwareVersion || '-',
        dataModel: d.dataModel || 'TR-098',
        lastInform: d.lastInform ? new Date(d.lastInform).toISOString() : new Date().toISOString(),
        ip: d.externalIp || 'N/A',
        pppoe_user: d.pppoeUsername || '-',
        ssid: d.ssid || '-',
        rx_power: d.rxPower || '-',
        temp: d.temperature || '-'
    };
}

// Alias kompatibilitas untuk route yang mengimpor nama fungsi lama
export const parseGenieACSDevice = parseAcsDevice;

/**
 * Cari daftar perangkat ONT langsung dari PostgreSQL (Buroq ACS)
 */
export async function findDevices(options = {}) {
    let whereClause = {
        NOT: { serialNumber: 'DISCOVERYSERVICE' }
    };

    const idFilter = options?.id || options?._id;
    const pppoeFilter = options?.pppoeUsername;
    const searchFilter = typeof options?.search === 'string' ? options.search.trim() : '';

    if (idFilter) {
        whereClause = {
            OR: [
                { id: String(idFilter) },
                { serialNumber: String(idFilter) }
            ]
        };
    } else if (pppoeFilter) {
        const cleanUser = String(pppoeFilter).split('@')[0].trim();
        whereClause = {
            OR: [
                { pppoeUsername: { equals: String(pppoeFilter).trim(), mode: 'insensitive' } },
                { pppoeUsername: { equals: cleanUser, mode: 'insensitive' } },
                { pppoeUsername: { startsWith: `${cleanUser}@`, mode: 'insensitive' } }
            ]
        };
    } else if (searchFilter) {
        whereClause = {
            AND: [
                { NOT: { serialNumber: 'DISCOVERYSERVICE' } },
                {
                    OR: [
                        { serialNumber: { contains: searchFilter, mode: 'insensitive' } },
                        { pppoeUsername: { contains: searchFilter, mode: 'insensitive' } },
                        { ssid: { contains: searchFilter, mode: 'insensitive' } },
                        { model: { contains: searchFilter, mode: 'insensitive' } },
                        { manufacturer: { contains: searchFilter, mode: 'insensitive' } },
                        { externalIp: { contains: searchFilter, mode: 'insensitive' } },
                        { oui: { contains: searchFilter, mode: 'insensitive' } }
                    ]
                }
            ]
        };
    }

    const rows = await db.acsDevice.findMany({
        where: whereClause,
        select: ACS_DEVICE_SELECT,
        orderBy: { lastInform: 'desc' },
        ...(options?.limit ? { take: Number(options.limit) } : {})
    });

    return rows.map(parseAcsDevice);
}

/**
 * Ambil detail 1 perangkat berdasarkan ID atau Serial Number
 */
export async function getDevice(deviceId) {
    if (!deviceId) return null;
    const row = await db.acsDevice.findFirst({
        where: {
            OR: [
                { id: String(deviceId) },
                { serialNumber: String(deviceId) }
            ]
        },
        select: ACS_DEVICE_SELECT
    });
    return row ? parseAcsDevice(row) : null;
}

/**
 * Buat antrean tugas Reboot di PostgreSQL & picu Connection Request ke ONT
 */
export async function rebootDevice(deviceId) {
    const device = await db.acsDevice.findFirst({
        where: {
            OR: [{ id: deviceId }, { serialNumber: deviceId }]
        },
        select: ACS_DEVICE_SELECT
    });

    if (!device) {
        throw new Error(`Device ${deviceId} not found`);
    }

    await db.acsTask.deleteMany({
        where: {
            deviceId: device.id,
            type: 'reboot',
            status: 'pending'
        }
    });

    const task = await db.acsTask.create({
        data: {
            deviceId: device.id,
            type: 'reboot',
            payload: JSON.stringify({ command: 'reboot' }),
            status: 'pending'
        }
    });

    // Tunggu hasil Connection Request (maks ~6 dtk) agar pengguna tahu modem langsung dihubungi atau menunggu jadwal lapor
    const contacted = await triggerConnectionRequest(device).catch(() => false);
    return { task, contacted, lastInform: device.lastInform, hasConnectionUrl: !!device.connectionRequestUrl };
}

/**
 * Tentukan urutan kandidat path password Wi-Fi paling akurat berdasarkan vendor/model ONT.
 * Setiap kandidat dicoba satu per satu secara atomik oleh Buroq ACS Server (anti-SOAP Fault 9005).
 */
function buildWifiPasswordCandidates(device) {
    if (device.dataModel === 'TR-181') {
        return [
            'Device.WiFi.AccessPoint.1.Security.KeyPassphrase',
            'Device.WiFi.AccessPoint.1.Security.PreSharedKey'
        ];
    }

    const hint = `${device.manufacturer || ''} ${device.model || ''} ${device.productClass || ''} ${device.serialNumber || ''}`.toUpperCase();

    // Huawei (HG8245H, HG8145V5, EG8141A5, HWTC) menggunakan PreSharedKey.1.PreSharedKey atau KeyPassphrase
    if (hint.includes('HUAWEI') || hint.includes('HWTC') || hint.includes('HG8') || hint.includes('EG8')) {
        return [
            'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.PreSharedKey',
            'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.KeyPassphrase',
            'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.KeyPassphrase'
        ];
    }

    // CMCC / CMDC / H1s-3 / CIOT / ZTE / FiberHome umumnya menggunakan KeyPassphrase atau PreSharedKey.1.KeyPassphrase
    if (hint.includes('H1S') || hint.includes('CMCC') || hint.includes('CMDC') || hint.includes('CIOT')) {
        return [
            'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.KeyPassphrase',
            'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.KeyPassphrase',
            'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.PreSharedKey'
        ];
    }

    // Default ZTE / FiberHome / Nokia / Universal TR-098
    return [
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.KeyPassphrase',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.KeyPassphrase',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.PreSharedKey'
    ];
}

/**
 * Antrekan pembaruan SSID dan/atau Password Wi-Fi secara atomik & bebas race-condition.
 * Memisahkan RPC SSID dan RPC Password (dengan fallback otomatis multi-vendor) agar
 * ONT seperti H1s-3, Huawei, ZTE, CIOT, dan FiberHome tidak pernah menolak paket
 * akibat SOAP Fault 9005 (Invalid parameter name).
 */
export async function queueWifiUpdate(deviceId, { ssid, password }) {
    const device = await db.acsDevice.findFirst({
        where: {
            OR: [{ id: String(deviceId) }, { serialNumber: String(deviceId) }]
        },
        select: ACS_DEVICE_SELECT
    });

    if (!device) {
        throw new Error(`Perangkat ${deviceId} tidak ditemukan`);
    }

    const cleanSsid = typeof ssid === 'string' ? ssid.trim() : '';
    const cleanPassword = typeof password === 'string' ? password : '';
    const ssidChanged = Boolean(cleanSsid && cleanSsid !== device.ssid);
    const shouldSendSsid = Boolean(cleanSsid && (ssidChanged || !cleanPassword));

    // Bersihkan task Wi-Fi pending lama pada perangkat ini agar tidak terblokir antrean usang
    await db.acsTask.deleteMany({
        where: {
            deviceId: device.id,
            type: { in: ['setParameterValues', 'wifiPassword'] },
            status: 'pending'
        }
    });

    const createdTasks = [];

    if (shouldSendSsid) {
        const ssidPath = device.dataModel === 'TR-181'
            ? 'Device.WiFi.SSID.1.SSID'
            : 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID';

        const ssidTask = await db.acsTask.create({
            data: {
                deviceId: device.id,
                type: 'setParameterValues',
                payload: JSON.stringify([[ssidPath, cleanSsid, 'xsd:string']]),
                status: 'pending'
            }
        });
        createdTasks.push(ssidTask);

        await db.acsDevice.update({
            where: { id: device.id },
            data: { ssid: cleanSsid }
        });
    }

    if (cleanPassword) {
        const candidates = buildWifiPasswordCandidates(device);
        const passTask = await db.acsTask.create({
            data: {
                deviceId: device.id,
                type: 'wifiPassword',
                payload: JSON.stringify({
                    password: cleanPassword,
                    candidates
                }),
                status: 'pending'
            }
        });
        createdTasks.push(passTask);
    }

    // Picu Connection Request sekali saja setelah seluruh task tersimpan
    triggerConnectionRequest(device).catch(() => {});

    return createdTasks;
}

/**
 * Antrekan satu parameter TR-069 generik
 */
export async function setParameter(deviceId, parameterName, value) {
    const device = await db.acsDevice.findFirst({
        where: {
            OR: [{ id: String(deviceId) }, { serialNumber: String(deviceId) }]
        },
        select: ACS_DEVICE_SELECT
    });

    if (!device) {
        throw new Error(`Device ${deviceId} not found`);
    }

    if (parameterName.endsWith('.SSID') && value) {
        await db.acsDevice.update({
            where: { id: device.id },
            data: { ssid: String(value) }
        });
    }

    const task = await db.acsTask.create({
        data: {
            deviceId: device.id,
            type: 'setParameterValues',
            payload: JSON.stringify([[parameterName, String(value), 'xsd:string']]),
            status: 'pending'
        }
    });

    triggerConnectionRequest(device).catch(() => {});
    return task;
}
