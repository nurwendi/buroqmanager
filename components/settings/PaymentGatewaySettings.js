'use client';

import { useState, useEffect } from 'react';
import { Save, Lock, CreditCard, RefreshCw, Key, ShieldCheck, ExternalLink } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import Select from '@/components/ui/form-select';

export default function PaymentGatewaySettings() {
    const [config, setConfig] = useState({
        provider: 'tripay',
        merchantId: '',
        clientKey: '',
        serverKey: '',
        isSandbox: true,
    });
    const { t } = useLanguage();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState({ type: '', text: '' });

    useEffect(() => {
        fetchConfig();
    }, []);

    const fetchConfig = async () => {
        try {
            setLoading(true);
            const res = await fetch('/api/settings/payment-gateway');
            if (res.ok) {
                const data = await res.json();
                if (data.config) {
                    setConfig(prev => ({
                        ...prev,
                        ...data.config,
                    }));
                }
            }
        } catch (error) {
            console.error('Failed to fetch gateway config', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (e) => {
        e.preventDefault();
        setSaving(true);
        setMessage({ type: '', text: '' });

        try {
            const res = await fetch('/api/settings/payment-gateway', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(config),
            });

            if (res.ok) {
                setMessage({ type: 'success', text: t('appSettings.gatewaySaved') });
                fetchConfig();
            } else {
                setMessage({ type: 'error', text: t('routers.failedToSaveSettings') });
            }
        } catch (error) {
            setMessage({ type: 'error', text: t('routers.errorSavingSettings') });
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <div className="p-8 text-left text-gray-500">{t('appSettings.loadingSettings')}</div>;

    const isTripay = config.provider === 'tripay';

    return (
        <div className="w-full text-left bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl p-6 border border-white/20 dark:border-white/5">
            <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                    <CreditCard className="text-pink-600 dark:text-pink-400" size={24} />
                    <div>
                        <h2 className="text-xl font-semibold text-gray-800 dark:text-white">{t('appSettings.paymentGateway')}</h2>
                        <p className="text-xs text-gray-500">{t('appSettings.keyChangesNote')}</p>
                    </div>
                </div>
            </div>

            {message.text && (
                <div className={`p-4 mb-6 rounded-lg ${message.type === 'success' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                    {message.text}
                </div>
            )}

            <form onSubmit={handleSave} className="space-y-6">

                {/* Provider Selection */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{t('appSettings.provider')}</label>
                        <Select
                            value={config.provider}
                            onChange={(e) => setConfig({ ...config, provider: e.target.value })}
                            className="w-full px-4 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-medium"
                        >
                            <option value="tripay">Tripay (QRIS Realtime, Mandiri, BCA, BRI, Alfamart)</option>
                            <option value="midtrans">Midtrans (GoPay, VA, QRIS, Indomaret)</option>
                        </Select>
                    </div>

                    <div className="flex flex-col justify-end">
                        <label className="relative inline-flex items-center cursor-pointer pb-2">
                            <input
                                type="checkbox"
                                checked={config.isSandbox}
                                onChange={(e) => setConfig({ ...config, isSandbox: e.target.checked })}
                                className="sr-only peer"
                            />
                            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-pink-600"></div>
                            <span className="ml-3 text-sm font-medium text-gray-900 dark:text-gray-300">
                                {t('appSettings.sandboxMode')} ({config.isSandbox ? 'ON' : 'LIVE'})
                            </span>
                        </label>
                    </div>
                </div>

                {/* Petunjuk Callback Webhook */}
                <div className="bg-blue-50/70 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800/50 rounded-xl p-4 text-xs text-blue-900 dark:text-blue-200">
                    <span className="font-bold flex items-center gap-1.5 mb-1">
                        <ShieldCheck size={16} /> URL Callback Webhook untuk {isTripay ? 'Tripay' : 'Midtrans'}:
                    </span>
                    <p className="font-mono bg-white/60 dark:bg-black/30 p-2 rounded border border-blue-200/50 dark:border-blue-700/50 select-all">
                        {isTripay ? 'https://bbs.buroqnet.id/api/webhooks/tripay' : 'https://bbs.buroqnet.id/api/webhooks/midtrans'}
                    </p>
                    <p className="mt-1 text-gray-500 dark:text-gray-400">
                        Salin URL ini dan tempelkan ke menu pengaturan Callback / Notification URL pada dashboard {isTripay ? 'Tripay' : 'Midtrans'} Anda.
                    </p>
                </div>

                {/* Kredensial API */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                            {isTripay ? 'Kode Merchant (Merchant Code)' : 'Merchant ID'}
                        </label>
                        <input
                            type="text"
                            value={config.merchantId || ''}
                            onChange={(e) => setConfig({ ...config, merchantId: e.target.value })}
                            className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                            placeholder={isTripay ? 'T12345' : 'G-12345678'}
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                            {isTripay ? 'API Key' : 'Client Key'}
                        </label>
                        <div className="relative">
                            <Key size={18} className="absolute left-3 top-2.5 text-gray-400" />
                            <input
                                type="text"
                                value={config.clientKey || ''}
                                onChange={(e) => setConfig({ ...config, clientKey: e.target.value })}
                                className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-mono text-xs"
                                placeholder={isTripay ? 'DEV-...' : 'SB-Mid-client-...'}
                            />
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                            {isTripay ? 'Private Key' : 'Server Key'}
                        </label>
                        <div className="relative">
                            <Lock size={18} className="absolute left-3 top-2.5 text-gray-400" />
                            <input
                                type="password"
                                value={config.serverKey || ''}
                                onChange={(e) => setConfig({ ...config, serverKey: e.target.value })}
                                className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-mono text-xs"
                                placeholder={isTripay ? 'xxxx-xxxx-xxxx-xxxx' : 'SB-Mid-server-...'}
                            />
                        </div>
                    </div>
                </div>

                <div className="pt-4 border-t border-gray-100 dark:border-gray-700">
                    <button
                        type="submit"
                        disabled={saving}
                        className="flex items-center gap-2 bg-pink-600 text-white px-6 py-2.5 rounded-lg hover:bg-pink-700 disabled:opacity-50 transition-all shadow-md font-semibold text-sm"
                    >
                        <Save size={18} />
                        {saving ? t('common.saving') : t('appSettings.saveConfiguration')}
                    </button>
                    <p className="mt-2 text-xs text-gray-500">
                        {t('appSettings.keyChangesNote')}
                    </p>
                </div>

            </form>
        </div>
    );
}
