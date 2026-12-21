import { NextResponse } from 'next/server';
import { getConfig, saveConfig, isDisallowedRouterHost } from '@/lib/config';
import db from '@/lib/db';
import { getUserFromRequest, unauthorizedResponse, forbiddenResponse } from '@/lib/api-auth';
import { tenantOwnerId } from '@/lib/permissions';

const SETTINGS_KEY = 'billing_config';

async function getBillingSettings(ownerId = null) {
    try {
        if (ownerId) {
            const tenantSetting = await db.systemSetting.findUnique({
                where: { key: `${SETTINGS_KEY}:${ownerId}` }
            });
            if (tenantSetting) {
                return JSON.parse(tenantSetting.value);
            }
        }

        const setting = await db.systemSetting.findUnique({
            where: { key: SETTINGS_KEY }
        });

        if (setting) {
            return JSON.parse(setting.value);
        }

        return {
            companyName: 'Mikrotik Manager',
            companyAddress: 'Jalan Raya Internet No. 1',
            companyContact: '',
            invoiceFooter: 'Terima kasih atas kepercayaan Anda.',
            logoUrl: '',
            autoDropDate: 10,
            isolir: {
                poolName: 'DROPPOOL',
                poolRange: '10.100.0.2-10.100.1.254',
                gatewayIp: '10.100.0.1',
                networkCidr: '10.100.0.0/23',
                billingIp: '103.150.33.243',
                appPort: '1500'
            }
        };
    } catch (error) {
        return {
            companyName: 'Mikrotik Manager',
            companyAddress: '',
            companyContact: '',
            invoiceFooter: '',
            logoUrl: '',
            autoDropDate: 10
        };
    }
}

export async function GET(request) {
    const user = await getUserFromRequest(request);
    if (!user) {
        return unauthorizedResponse();
    }

    const effectiveOwnerId = user.role === 'superadmin'
        ? null
        : tenantOwnerId(user);

    const settings = await getBillingSettings(effectiveOwnerId);
    const config = await getConfig();

    // Hanya superadmin yang dapat membaca konfigurasi email SMTP global
    const emailConfig = user.role === 'superadmin' && config.email
        ? { ...config.email, password: config.email.password ? '******' : '' }
        : {};

    return NextResponse.json({
        ...settings,
        email: emailConfig
    });
}

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return unauthorizedResponse();
        if (user.role !== 'superadmin' && user.role !== 'admin') {
            return forbiddenResponse();
        }

        const body = await request.json();
        const { email, ...billingSettings } = body;

        // Validasi skema logoUrl agar tidak menerima javascript: / data: berbahaya
        if (billingSettings.logoUrl && !/^(https?:\/\/|\/)/i.test(String(billingSettings.logoUrl).trim())) {
            return NextResponse.json({ error: 'Format URL logo tidak valid' }, { status: 400 });
        }

        // Superadmin menyimpan konfigurasi global, Admin menyimpan di namespace tenant sendiri
        const targetKey = user.role === 'superadmin' ? SETTINGS_KEY : `${SETTINGS_KEY}:${user.id}`;

        await db.systemSetting.upsert({
            where: { key: targetKey },
            update: { value: JSON.stringify(billingSettings) },
            create: { key: targetKey, value: JSON.stringify(billingSettings) }
        });

        // Pengaturan SMTP global HANYA boleh diubah oleh Superadmin
        if (email && user.role === 'superadmin') {
            if (email.host && isDisallowedRouterHost(email.host)) {
                return NextResponse.json({ error: 'Host SMTP tidak valid' }, { status: 400 });
            }
            const oldConfig = await getConfig();
            const newEmailConfig = { ...email };

            if (newEmailConfig.password === '******') {
                newEmailConfig.password = oldConfig.email?.password || '';
            }

            await saveConfig({
                ...oldConfig,
                email: newEmailConfig
            });
        }

        return NextResponse.json({ message: 'Pengaturan berhasil disimpan.' });
    } catch (error) {
        console.error('Save billing settings error:', error);
        return NextResponse.json({ error: 'Gagal menyimpan pengaturan.' }, { status: 500 });
    }
}
