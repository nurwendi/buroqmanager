import { headers, cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import db from '@/lib/db';
import { getConfig } from '@/lib/config';
import { verifyToken, isValidSessionPayload } from '@/lib/security';
import PrintButton from '@/components/PrintButton';
import CompanyLogo from '@/components/CompanyLogo';
import ThermalInvoicePrint from '@/components/ThermalInvoicePrint';
import { tenantOwnerId } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

function maskPhonePublic(phone) {
    if (!phone || phone.length < 7) return phone || '';
    return phone.slice(0, 4) + '****' + phone.slice(-3);
}

async function getInvoiceSettings(ownerId = null) {
    const defaultSettings = {
        companyName: 'Mikrotik Manager',
        companyAddress: '',
        companyContact: '',
        invoiceFooter: 'Terima kasih atas kepercayaan Anda.',
        logoUrl: ''
    };

    try {
        const [tenantConfigRow, billingConfigRow, billingSettingsRow, mikrotikConfig] = await Promise.all([
            ownerId ? db.systemSetting.findUnique({ where: { key: `billing_config:${ownerId}` } }) : Promise.resolve(null),
            db.systemSetting.findUnique({ where: { key: 'billing_config' } }),
            db.systemSetting.findUnique({ where: { key: 'billing_settings' } }),
            getConfig()
        ]);

        let parsedTenantConfig = {};
        if (tenantConfigRow?.value) {
            try { parsedTenantConfig = JSON.parse(tenantConfigRow.value); } catch {}
        }

        let parsedBillingConfig = {};
        if (billingConfigRow?.value) {
            try { parsedBillingConfig = JSON.parse(billingConfigRow.value); } catch {}
        }

        let parsedBillingSettings = {};
        if (billingSettingsRow?.value) {
            try { parsedBillingSettings = JSON.parse(billingSettingsRow.value); } catch {}
        }

        return {
            ...defaultSettings,
            ...(mikrotikConfig?.invoiceSettings || {}),
            ...parsedBillingSettings,
            ...parsedBillingConfig,
            ...parsedTenantConfig
        };
    } catch (error) {
        console.error('Gagal memuat pengaturan invoice:', error);
        return defaultSettings;
    }
}

async function getSafeBaseUrl() {
    if (process.env.NEXT_PUBLIC_APP_URL) {
        return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
    }
    const headersList = await headers();
    const rawHost = (headersList.get('host') || 'localhost:2000').trim();
    const safeHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : 'localhost:2000';
    const protoHeader = headersList.get('x-forwarded-proto');
    const protocol = protoHeader === 'https' ? 'https' : 'http';
    return `${protocol}://${safeHost}`;
}

export default async function InvoicePage({ params }) {
    const { id: rawId } = await params;
    const id = decodeURIComponent(rawId || '');

    // Cek apakah pengunjung sedang login (admin/staff/customer)
    let sessionUser = null;
    try {
        const cookieStore = await cookies();
        const tokenVal = cookieStore.get('auth_token')?.value;
        if (tokenVal) {
            const decoded = await verifyToken(tokenVal);
            if (decoded && isValidSessionPayload(decoded)) {
                sessionUser = decoded;
            }
        }
    } catch {}

    // Akses publik tanpa login HANYA diizinkan melalui CUID unik (payment.id),
    // BUKAN nomor invoice sekuensial (INV/YY/MM/...) agar tidak dapat di-scrape massal.
    let paymentRecord = await db.payment.findUnique({
        where: { id }
    });

    if (!paymentRecord && sessionUser) {
        paymentRecord = await db.payment.findFirst({
            where: {
                invoiceNumber: id,
                ...(sessionUser.role === 'customer'
                    ? { username: sessionUser.pppoeUsername || sessionUser.username }
                    : (sessionUser.role !== 'superadmin'
                        ? { ownerId: tenantOwnerId(sessionUser) }
                        : {}))
            }
        });
    }

    if (!paymentRecord) {
        notFound();
    }

    let customerRecord = null;
    if (paymentRecord.ownerId) {
        customerRecord = await db.customer.findFirst({
            where: {
                username: paymentRecord.username,
                ownerId: paymentRecord.ownerId
            }
        });
    }
    if (!customerRecord) {
        customerRecord = await db.customer.findFirst({
            where: { username: paymentRecord.username }
        });
    }

    const settings = await getInvoiceSettings(paymentRecord.ownerId);
    const isAuthenticatedStaff = Boolean(sessionUser && sessionUser.role !== 'customer');

    const payment = {
        id: paymentRecord.id,
        invoiceNumber: paymentRecord.invoiceNumber,
        username: paymentRecord.username,
        amount: Number(paymentRecord.amount) || 0,
        method: paymentRecord.method,
        status: paymentRecord.status,
        date: paymentRecord.date ? paymentRecord.date.toISOString() : new Date().toISOString(),
        month: paymentRecord.month,
        year: paymentRecord.year,
        notes: paymentRecord.notes || ''
    };

    const customer = customerRecord ? {
        name: customerRecord.name || payment.username,
        address: isAuthenticatedStaff ? (customerRecord.address || '') : '',
        phone: isAuthenticatedStaff ? (customerRecord.phone || '') : maskPhonePublic(customerRecord.phone || ''),
        customerId: customerRecord.customerId || '',
        customerNumber: customerRecord.customerId || ''
    } : {};

    const baseUrl = await getSafeBaseUrl();

    const absoluteLogoUrl = settings.logoUrl
        ? (/^https?:\/\//i.test(settings.logoUrl) ? settings.logoUrl : `${baseUrl}${settings.logoUrl.startsWith('/') ? '' : '/'}${settings.logoUrl}`)
        : null;

    const formatCurrency = (amount) => {
        return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' }).format(Number(amount) || 0);
    };

    const formatDate = (dateString) => {
        return new Date(dateString).toLocaleDateString('id-ID', {
            year: 'numeric', month: 'short', day: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
    };

    const isPaid = payment.status === 'completed' || payment.status === 'paid';

    return (
        <div className="min-h-screen bg-gray-100 dark:bg-gray-900 py-10 px-4 print:bg-white print:p-0 print:min-h-0 transition-colors">
            <div className="max-w-2xl mx-auto bg-white dark:bg-gray-800 rounded-lg shadow-xl overflow-hidden print:hidden border dark:border-gray-700">
                <div className="bg-gray-50 dark:bg-gray-700/50 px-6 py-4 border-b border-gray-200 dark:border-gray-700 flex justify-end">
                    <PrintButton />
                </div>

                <div className="p-8">
                    <div className="flex justify-between items-start mb-8 border-b border-gray-200 dark:border-gray-700 pb-6">
                        <div>
                            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">TAGIHAN</h1>
                            <p className="text-gray-500 dark:text-gray-400">#{payment.invoiceNumber || payment.id}</p>
                        </div>
                        <div className="text-right">
                            {absoluteLogoUrl && (
                                <div className="flex justify-end mb-3">
                                    <CompanyLogo src={absoluteLogoUrl} alt="Company Logo" />
                                </div>
                            )}
                            <h2 className="font-bold text-xl text-gray-800 dark:text-gray-200">{settings.companyName || 'Mikrotik Manager'}</h2>
                            <p className="text-sm text-gray-500 dark:text-gray-400 whitespace-pre-line">{settings.companyAddress}</p>
                            {settings.companyContact && <p className="text-sm text-gray-500 dark:text-gray-400">{settings.companyContact}</p>}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-8 mb-8">
                        <div>
                            <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">Tagihan Kepada:</p>
                            <p className="text-lg font-bold text-gray-900 dark:text-white">
                                {customer.name || payment.username}
                            </p>
                            {customer.address && (
                                <p className="text-sm text-gray-600 dark:text-gray-300 mt-1 whitespace-pre-line">{customer.address}</p>
                            )}
                            {customer.phone && (
                                <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">{customer.phone}</p>
                            )}
                            {(customer.customerId || customer.customerNumber) && (
                                <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
                                    No. Pelanggan: {customer.customerId || customer.customerNumber}
                                </p>
                            )}
                        </div>
                        <div className="text-right">
                            <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">Tanggal:</p>
                            <p className="text-gray-900 dark:text-white">{formatDate(payment.date)}</p>
                            <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-2 mb-1">Status:</p>
                            <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${isPaid
                                ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300'
                                : 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300'
                                }`}>
                                {isPaid ? 'LUNAS' : 'BELUM BAYAR'}
                            </span>
                        </div>
                    </div>

                    <div className="bg-gray-50 dark:bg-gray-700/30 rounded-lg p-6 mb-8">
                        <div className="flex justify-between items-center mb-4">
                            <span className="text-gray-600 dark:text-gray-300">Deskripsi</span>
                            <span className="text-gray-600 dark:text-gray-300 font-medium">Jumlah</span>
                        </div>
                        <div className="flex justify-between items-center py-4 border-t border-gray-200 dark:border-gray-600">
                            <span className="text-gray-900 dark:text-white font-medium">Pembayaran Layanan Internet</span>
                            <span className="text-gray-900 dark:text-white font-bold">{formatCurrency(payment.amount)}</span>
                        </div>
                        <div className="flex justify-between items-center pt-4 border-t border-gray-200 dark:border-gray-600">
                            <span className="text-lg font-bold text-gray-900 dark:text-white">Total</span>
                            <span className="text-lg font-bold text-blue-600 dark:text-blue-400">{formatCurrency(payment.amount)}</span>
                        </div>
                    </div>

                    {settings.invoiceFooter && (
                        <div className="text-center text-sm text-gray-500 dark:text-gray-400 mt-8 pt-4 border-t border-gray-100 dark:border-gray-700">
                            <p>{settings.invoiceFooter}</p>
                        </div>
                    )}
                </div>
            </div>

            <ThermalInvoicePrint
                payment={payment}
                customer={customer}
                settings={settings}
            />
        </div>
    );
}
