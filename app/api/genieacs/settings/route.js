import { NextResponse } from 'next/server';
import { getUserFromRequest } from '@/lib/api-auth';
import { encryptSecret, decryptSecret } from '@/lib/security';
import db from '@/lib/db';

const SETTING_KEY = 'acs_server_config';

export const DEFAULT_ACS_CONFIG = {
    enabled: true,
    port: parseInt(process.env.ACS_PORT || '7547', 10),
    domain: '',
    enforceDomainOnly: false,
    secretPath: '/',
    cwmpUser: process.env.ACS_CWMP_USER || '',
    cwmpPassword: process.env.ACS_CWMP_PASSWORD || '',
    allowedIps: process.env.ACS_ALLOWED_IPS || '',
    connectionReqUser: '',
    connectionReqPass: '',
    customParameters: ''
};

export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || user.role !== 'superadmin') {
            return NextResponse.json({ error: 'Hanya superadmin yang bisa melakukan ini.' }, { status: 403 });
        }

        const record = await db.systemSetting.findUnique({
            where: { key: SETTING_KEY }
        });

        let config = { ...DEFAULT_ACS_CONFIG };
        if (record && record.value) {
            try {
                config = { ...DEFAULT_ACS_CONFIG, ...JSON.parse(record.value) };
            } catch {}
        }

        const plainCwmpPass = config.cwmpPassword ? decryptSecret(config.cwmpPassword) : '';
        const plainConnReqPass = config.connectionReqPass ? decryptSecret(config.connectionReqPass) : '';

        const maskedConfig = {
            ...config,
            cwmpPassword: plainCwmpPass ? '******' : '',
            connectionReqPass: plainConnReqPass ? '******' : ''
        };

        let serverStatus = { online: false, port: config.port, activeSessions: 0 };
        try {
            let healthRes = await fetch(`http://127.0.0.1:${config.port}/health`, {
                signal: AbortSignal.timeout(1200)
            }).catch(() => null);
            if (!healthRes || !healthRes.ok) {
                healthRes = await fetch(`http://127.0.0.1:7547/health`, {
                    signal: AbortSignal.timeout(1200)
                }).catch(() => null);
            }
            if (healthRes && healthRes.ok) {
                const healthData = await healthRes.json();
                serverStatus = {
                    online: true,
                    port: Array.isArray(healthData.ports) ? healthData.ports.join(', ') : (healthData.port || config.port),
                    activeSessions: healthData.activeSessions || 0,
                    blockedIps: healthData.blockedIps || 0
                };
            }
        } catch {}

        return NextResponse.json({ config: maskedConfig, serverStatus });
    } catch (error) {
        return NextResponse.json({ error: 'Gagal memuat pengaturan ACS.' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || user.role !== 'superadmin') {
            return NextResponse.json({ error: 'Hanya superadmin yang bisa melakukan ini.' }, { status: 403 });
        }

        const body = await request.json();

        const portNum = parseInt(body.port, 10);
        if (isNaN(portNum) || portNum < 80 || portNum > 65535) {
            return NextResponse.json({ error: 'Port harus berupa angka antara 80 - 65535' }, { status: 400 });
        }

        let cleanPath = String(body.secretPath || '/').trim();
        if (!cleanPath.startsWith('/')) cleanPath = '/' + cleanPath;
        if (!/^\/[A-Za-z0-9._~\/-]{0,100}$/.test(cleanPath)) {
            return NextResponse.json({ error: 'Secret path hanya boleh huruf, angka, . _ ~ - dan /' }, { status: 400 });
        }

        const cleanDomain = String(body.domain || '')
            .trim()
            .replace(/^https?:\/\//i, '')
            .replace(/[\/:].*$/, '');
        if (cleanDomain && !/^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/.test(cleanDomain)) {
            return NextResponse.json({ error: 'Format domain tidak valid' }, { status: 400 });
        }

        const cleanIps = String(body.allowedIps || '').trim();
        if (cleanIps && !/^[0-9a-fA-F.\/:,\s]+$/.test(cleanIps)) {
            return NextResponse.json({ error: 'Whitelist IP hanya boleh berisi angka, titik, garis miring CIDR, titik dua, dan koma' }, { status: 400 });
        }

        const cleanParams = String(body.customParameters || '')
            .split('\n').map(s => s.trim()).filter(Boolean);
        if (cleanParams.length > 50 || cleanParams.some(p => !/^[A-Za-z0-9_.\-{}]{1,256}$/.test(p))) {
            return NextResponse.json({ error: 'Parameter tambahan tidak valid (maks 50 baris, hanya karakter path TR-069)' }, { status: 400 });
        }

        const existingRecord = await db.systemSetting.findUnique({ where: { key: SETTING_KEY } });
        let existingParsed = {};
        if (existingRecord?.value) {
            try { existingParsed = JSON.parse(existingRecord.value); } catch {}
        }

        const rawCwmpPass = String(body.cwmpPassword ?? '').trim();
        const resolvedCwmpPass = rawCwmpPass === '******'
            ? (existingParsed.cwmpPassword || '')
            : (rawCwmpPass ? encryptSecret(rawCwmpPass) : '');

        const rawConnReqPass = String(body.connectionReqPass ?? '').trim();
        const resolvedConnReqPass = rawConnReqPass === '******'
            ? (existingParsed.connectionReqPass || '')
            : (rawConnReqPass ? encryptSecret(rawConnReqPass) : '');

        const newConfig = {
            enabled: body.enabled !== false,
            port: portNum,
            domain: cleanDomain,
            enforceDomainOnly: Boolean(body.enforceDomainOnly && cleanDomain),
            secretPath: cleanPath,
            cwmpUser: String(body.cwmpUser || '').trim(),
            cwmpPassword: resolvedCwmpPass,
            allowedIps: cleanIps,
            connectionReqUser: String(body.connectionReqUser || '').trim(),
            connectionReqPass: resolvedConnReqPass,
            customParameters: cleanParams.join('\n'),
            updatedAt: new Date().toISOString()
        };

        await db.systemSetting.upsert({
            where: { key: SETTING_KEY },
            update: { value: JSON.stringify(newConfig) },
            create: { key: SETTING_KEY, value: JSON.stringify(newConfig) }
        });

        try {
            await fetch(`http://127.0.0.1:7547/reload`, {
                method: 'POST',
                signal: AbortSignal.timeout(1000)
            }).catch(() => {});
        } catch {}

        return NextResponse.json({
            success: true,
            config: {
                ...newConfig,
                cwmpPassword: newConfig.cwmpPassword ? '******' : '',
                connectionReqPass: newConfig.connectionReqPass ? '******' : ''
            },
            message: 'Konfigurasi Server ACS berhasil disimpan & diterapkan secara otomatis!'
        });
    } catch (error) {
        return NextResponse.json({ error: 'Gagal menyimpan pengaturan ACS.' }, { status: 500 });
    }
}
