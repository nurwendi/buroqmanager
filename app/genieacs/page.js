'use client';

import { cachedFetch } from '@/lib/cached-fetch';
import { notify, confirmDialog } from '@/lib/notify';
/**
 * ============================================================================
 * HALAMAN MANAJEMEN PERANGKAT BUROQ ACS / TR-069 (app/genieacs/page.js)
 * ============================================================================
 * Halaman ini menampilkan daftar perangkat ONT/ONU pelanggan dari server ACS,
 * termasuk sinyal optik (RX Power), suhu perangkat, SSID Wi-Fi, tombol
 * untuk mengubah nama/sandi Wi-Fi dan me-reboot perangkat, serta Panel
 * Pengaturan Server ACS khusus untuk Superadmin (tanpa perlu edit .env).
 * ============================================================================
 */

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Router, Hourglass, Power, Search, Wifi, Settings, Shield, Globe, Lock, Copy, Check, X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

import HeaderBanner from '@/components/HeaderBanner';

const ALLOWED_ROLES = ['superadmin'];

export default function GenieAcsPage() {
    const { t } = useLanguage();
    const router = useRouter();
    const [devices, setDevices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [accessDenied, setAccessDenied] = useState(false);
    const [userRole, setUserRole] = useState(null);

    // State khusus Superadmin untuk Konfigurasi Server ACS
    const [showSettingsModal, setShowSettingsModal] = useState(false);
    const [savingSettings, setSavingSettings] = useState(false);
    const [copiedUrl, setCopiedUrl] = useState(false);
    const [serverStatus, setServerStatus] = useState({ online: false, port: 7547, activeSessions: 0, blockedIps: 0 });
    const [acsConfig, setAcsConfig] = useState({
        enabled: true,
        port: 7547,
        domain: '',
        enforceDomainOnly: false,
        secretPath: '/',
        cwmpUser: '',
        cwmpPassword: '',
        allowedIps: '',
        connectionReqUser: '',
        connectionReqPass: '',
        customParameters: '',
        autoProvision: true,
        periodicInformInterval: 300,
        strictCwmpAuth: false
    });
    const [provisionStats, setProvisionStats] = useState(null);

    useEffect(() => {
        checkPermission();
    }, []);

    const checkPermission = async () => {
        try {
            const res = await cachedFetch('/api/auth/me');
            if (res.ok) {
                const data = await res.json();
                const role = data.user?.role;
                setUserRole(role);
                if (!ALLOWED_ROLES.includes(role)) {
                    setAccessDenied(true);
                    setLoading(false);
                    router.push('/');
                    return;
                }
                fetchDevices();
                if (role === 'superadmin') {
                    fetchAcsSettings();
                }
            } else {
                router.push('/login');
            }
        } catch (e) {
            console.error('Auth check failed', e);
            setLoading(false);
        }
    };

    const fetchAcsSettings = async () => {
        try {
            const res = await fetch('/api/genieacs/settings');
            if (res.ok) {
                const data = await res.json();
                if (data.config) setAcsConfig(data.config);
                if (data.serverStatus) setServerStatus(data.serverStatus);
                if (data.provisionStats) setProvisionStats(data.provisionStats);
            }
        } catch (e) {
            console.error('Failed to load ACS settings', e);
        }
    };

    const handleSaveAcsSettings = async (e) => {
        e.preventDefault();
        setSavingSettings(true);
        try {
            const res = await fetch('/api/genieacs/settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(acsConfig)
            });
            const data = await res.json();
            if (res.ok) {
                setAcsConfig(data.config);
                notify(data.message || 'Konfigurasi Server ACS berhasil disimpan!');
                setShowSettingsModal(false);
                fetchAcsSettings();
            } else {
                notify(data.error || 'Gagal menyimpan pengaturan ACS');
            }
        } catch (err) {
            notify('Error: ' + err.message);
        } finally {
            setSavingSettings(false);
        }
    };

    const getPreviewAcsUrl = () => {
        const hostPart = acsConfig.domain
            ? acsConfig.domain.trim()
            : (typeof window !== 'undefined' ? window.location.hostname : 'IP-SERVER');
        const portPart = acsConfig.port && Number(acsConfig.port) !== 80 ? `:${acsConfig.port}` : '';
        const pathPart = acsConfig.secretPath && acsConfig.secretPath !== '/'
            ? (acsConfig.secretPath.startsWith('/') ? acsConfig.secretPath : `/${acsConfig.secretPath}`)
            : '';
        return `http://${hostPart}${portPart}${pathPart}`;
    };

    const copyAcsUrl = () => {
        navigator.clipboard.writeText(getPreviewAcsUrl());
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2000);
    };

    const fetchDevices = async (query = '') => {
        setLoading(true);
        try {
            const url = query ? `/api/genieacs/devices?search=${query}` : '/api/genieacs/devices';
            const res = await fetch(url);
            if (res.ok) {
                setDevices(await res.json());
            } else {
                setDevices([]);
            }
        } catch (e) {
            setDevices([]);
        }
        setLoading(false);
    };

    const handleSearch = (e) => {
        e.preventDefault();
        fetchDevices(search);
    };

    const handleReboot = async (deviceId, serial) => {
        if (!await confirmDialog(t('genieacs.rebootConfirm', { sn: serial }))) return;

        try {
            const res = await fetch('/api/genieacs/reboot', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ deviceId })
            });

            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                notify(data.message || t('genieacs.rebootSuccess'), data.contacted === false ? 'warning' : 'success');
            } else {
                notify(data.error || t('genieacs.rebootError'), 'error');
            }
        } catch (e) {
            notify('Error: ' + e.message);
        }
    };

    const [editingDevice, setEditingDevice] = useState(null);
    const [wifiForm, setWifiForm] = useState({ ssid: '', password: '' });

    const openEditWifi = (device) => {
        setEditingDevice(device);
        setWifiForm({ ssid: device.ssid || '', password: '' });
    };

    const handleSaveWifi = async (e) => {
        e.preventDefault();
        if (!await confirmDialog(t('genieacs.wifiConfirm'))) return;

        try {
            const res = await fetch('/api/genieacs/wifi', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    deviceId: editingDevice.id,
                    ssid: wifiForm.ssid,
                    password: wifiForm.password
                })
            });

            const data = await res.json();
            if (res.ok) {
                notify(t('genieacs.wifiSuccess'));
                setEditingDevice(null);
                fetchDevices(search);
            } else {
                notify(data.error || t('genieacs.wifiError'));
            }
        } catch (err) {
            notify('Error: ' + err.message);
        }
    };

    if (accessDenied) {
        return (
            <div className="p-8 text-center">
                <div className="bg-red-50 text-red-600 p-4 rounded-xl inline-block border border-red-100 mb-4">
                    <Power size={48} className="mx-auto mb-2" />
                    <h2 className="text-xl font-bold">{t('genieacs.accessDenied')}</h2>
                    <p>{t('genieacs.restricted')}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <HeaderBanner
                title={t('genieacs.title')}
                description="Kelola perangkat ONU / ONT TR-069 secara langsung melalui Buroq ACS Server."
                icon={Router}
            >
                <div className="flex flex-wrap items-center gap-2">
                    <form onSubmit={handleSearch} className="flex gap-2">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-white/60" size={16} />
                            <input
                                className="pl-9 pr-4 py-1.5 border border-white/30 rounded-lg bg-black/40 backdrop-blur-md text-white placeholder-white/60 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-orange-500"
                                placeholder={t('genieacs.placeholder')}
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                            />
                        </div>
                        <button
                            type="submit"
                            className="bg-orange-600 text-white px-3 py-1.5 rounded-lg flex items-center justify-center hover:bg-orange-700 transition-colors shadow-md text-xs sm:text-sm font-semibold border border-orange-500/30"
                        >
                            {t('common.search')}
                        </button>
                        <button
                            type="button"
                            onClick={() => { setSearch(''); fetchDevices(); if (userRole === 'superadmin') fetchAcsSettings(); }}
                            className="bg-white/20 backdrop-blur-sm text-white p-1.5 rounded-lg hover:bg-white/30 transition-all border border-white/30 flex items-center justify-center"
                            title={t('common.refresh')}
                        >
                            <Hourglass size={16} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </form>

                    {userRole === 'superadmin' && (
                        <button
                            type="button"
                            onClick={() => { fetchAcsSettings(); setShowSettingsModal(true); }}
                            className="bg-slate-900/80 hover:bg-slate-900 text-white px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all border border-white/30 text-xs sm:text-sm font-semibold shadow-md"
                            title="Pengaturan Server ACS (Superadmin)"
                        >
                            <Settings size={15} />
                            <span>Setting Server ACS</span>
                        </button>
                    )}
                </div>
            </HeaderBanner>

            {/* Mobile Controls Section (Visible only on mobile) */}
            <div className="flex flex-col gap-3 p-4 bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-xl border border-white/20 dark:border-white/5 md:hidden mb-6 print:hidden">
                <form onSubmit={handleSearch} className="flex flex-col gap-2">
                    <div className="relative w-full">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={16} />
                        <input
                            className="w-full pl-9 pr-4 py-2 border border-gray-300 dark:border-gray-650 rounded-lg bg-white dark:bg-gray-750 text-xs text-gray-900 dark:text-white focus:outline-none"
                            placeholder={t('genieacs.placeholder')}
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                        />
                    </div>
                    <div className="flex gap-2">
                        <button
                            type="submit"
                            className="flex-1 bg-orange-600 text-white px-3 py-2 rounded-lg flex items-center justify-center gap-1.5 hover:bg-orange-700 transition-colors shadow-md text-xs font-semibold"
                        >
                            {t('common.search')}
                        </button>
                        <button
                            type="button"
                            onClick={() => { setSearch(''); fetchDevices(); }}
                            className="bg-gray-100 text-gray-600 px-3 py-2 rounded-lg hover:bg-gray-200 flex items-center justify-center"
                            title={t('common.refresh')}
                        >
                            <Hourglass size={14} className={loading ? 'animate-spin' : ''} />
                        </button>
                        {userRole === 'superadmin' && (
                            <button
                                type="button"
                                onClick={() => { fetchAcsSettings(); setShowSettingsModal(true); }}
                                className="bg-slate-800 text-white px-3 py-2 rounded-lg flex items-center gap-1 text-xs font-semibold"
                            >
                                <Settings size={14} /> ACS
                            </button>
                        )}
                    </div>
                </form>
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-gray-50 dark:bg-gray-700/50 border-b border-gray-200 dark:border-gray-700 text-xs uppercase text-gray-500 dark:text-gray-400">
                                <th className="px-6 py-4 font-semibold">{t('common.status') || 'Status'}</th>
                                <th className="px-6 py-4 font-semibold">{t('genieacs.device') || 'Device'}</th>
                                <th className="px-6 py-4 font-semibold">User / IP / SN</th>
                                <th className="px-6 py-4 font-semibold">SSID</th>
                                <th className="px-6 py-4 font-semibold">Metrics</th>
                                <th className="px-6 py-4 font-semibold text-right">{t('common.actions') || 'Actions'}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                            {devices.length === 0 && !loading ? (
                                <tr>
                                    <td colSpan="6" className="px-6 py-8 text-center text-gray-500">
                                        {t('genieacs.noDevices')}
                                    </td>
                                </tr>
                            ) : (
                                devices.map(device => {
                                    const isOnline = (Date.now() - new Date(device.lastInform).getTime()) < 300000;
                                    const rx = parseFloat(device.rx_power);
                                    const rxColor = !isNaN(rx) && rx < -25 ? 'text-red-600' : 'text-green-600';
                                    
                                    return (
                                        <tr key={device.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                                            <td className="px-6 py-4 whitespace-nowrap">
                                                <span className={`px-2.5 py-1 rounded-full border text-xs font-bold uppercase tracking-wide ${isOnline
                                                    ? 'bg-green-100 text-green-700 border-green-200'
                                                    : 'bg-gray-100 text-gray-500 border-gray-200'
                                                }`}>
                                                    {isOnline ? 'Online' : 'Offline'}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-3">
                                                    <div className="p-2 bg-gray-50 rounded-lg text-orange-500">
                                                        <Router size={16} />
                                                    </div>
                                                    <div>
                                                        <div className="font-bold text-gray-900 dark:text-white text-sm">
                                                            {device.model || t('genieacs.unknownDevice')}
                                                        </div>
                                                        <div className="text-xs text-gray-500">
                                                            {device.manufacturer}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex flex-col gap-0.5 text-xs">
                                                    <div className="flex items-center gap-1.5"><span className="text-gray-400 w-8">User:</span><span className="font-semibold">{device.pppoe_user}</span></div>
                                                    <div className="flex items-center gap-1.5"><span className="text-gray-400 w-8">IP:</span><span className="font-mono">{device.ip}</span></div>
                                                    <div className="flex items-center gap-1.5"><span className="text-gray-400 w-8">SN:</span><span className="font-mono">{device.serial}</span></div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-2">
                                                    <Wifi size={14} className="text-blue-500" />
                                                    <span className="font-bold text-gray-700 dark:text-gray-200 text-sm" title={device.ssid}>
                                                        {device.ssid || '-'}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex flex-col gap-1 text-xs">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="text-gray-400 w-10">Signal:</span>
                                                        <span className={`font-bold ${rxColor}`}>
                                                            {device.rx_power !== '-' ? device.rx_power + ' dBm' : '-'}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="text-gray-400 w-10">Temp:</span>
                                                        <span className="font-semibold">
                                                            {device.temp !== '-' ? `${device.temp}\u00B0C` : '-'}
                                                        </span>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 text-right whitespace-nowrap">
                                                <div className="flex items-center justify-end gap-2">
                                                    <button
                                                        onClick={() => openEditWifi(device)}
                                                        className="p-2 text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors border border-blue-100"
                                                        title={t('users.wifiSettingsShort') || 'WiFi'}
                                                    >
                                                        <Wifi size={16} />
                                                    </button>
                                                    <button
                                                        onClick={() => handleReboot(device.id, device.serial)}
                                                        className="p-2 text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors border border-red-100"
                                                        title={t('users.rebootShort') || 'Reboot'}
                                                    >
                                                        <Power size={16} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Mobile Card View */}
            <div className="grid grid-cols-1 gap-4 md:hidden">
                {devices.map(device => {
                    let bgClass = "bg-white dark:bg-gray-800";
                    const rx = parseFloat(device.rx_power);
                    if (!isNaN(rx)) {
                        bgClass = rx < -25 ? "bg-red-50 dark:bg-red-900/10" : "bg-green-50 dark:bg-green-900/10";
                    }

                    return (
                        <div key={device.id} className={`${bgClass} rounded-2xl shadow-sm border border-gray-200 dark:border-gray-700 flex flex-col overflow-hidden`}>
                            <div className="p-4 border-b border-gray-100/50 dark:border-gray-700/50 bg-white/60 dark:bg-gray-800/60 backdrop-blur-sm">
                                <div className="flex justify-between items-start mb-3">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2 bg-white dark:bg-gray-700 rounded-lg shadow-sm border border-gray-100 dark:border-gray-600 text-orange-500">
                                            <Router size={20} />
                                        </div>
                                        <div>
                                            <h3 className="font-bold text-gray-800 dark:text-white text-sm leading-tight">{device.model || t('genieacs.unknownDevice')}</h3>
                                            <p className="text-xs text-gray-500 uppercase tracking-wide mt-0.5">{device.manufacturer}</p>
                                        </div>
                                    </div>
                                    <span className={`px-2 py-0.5 rounded-md border text-xs font-bold uppercase tracking-wide ${(Date.now() - new Date(device.lastInform).getTime()) < 300000
                                        ? 'bg-green-100 text-green-700 border-green-200'
                                        : 'bg-gray-100 text-gray-500 border-gray-200 dark:bg-gray-700 dark:text-gray-400 dark:border-gray-600'
                                        }`}>
                                        {(Date.now() - new Date(device.lastInform).getTime()) < 300000 ? 'Online' : 'Offline'}
                                    </span>
                                </div>

                                <div className="flex flex-col gap-1.5 text-xs text-gray-600 mt-3 bg-white/50 dark:bg-gray-900/50 p-2.5 rounded-lg border border-gray-100/50 dark:border-gray-700/50">
                                    <div className="flex items-center justify-between">
                                        <span className="text-gray-400">User</span>
                                        <span className="font-semibold text-gray-800 dark:text-gray-200">{device.pppoe_user}</span>
                                    </div>
                                    <div className="flex items-center justify-between">
                                        <span className="text-gray-400">IP</span>
                                        <span className="font-mono text-gray-800 dark:text-gray-200">{device.ip}</span>
                                    </div>
                                    <div className="flex items-center justify-between">
                                        <span className="text-gray-400">SN</span>
                                        <span className="font-mono text-gray-800 dark:text-gray-200">{device.serial}</span>
                                    </div>
                                </div>
                            </div>

                            <div className="px-4 py-3 flex-1 flex items-center">
                                <div className="w-full bg-white/70 dark:bg-gray-800/70 rounded-xl p-3 border border-gray-100 dark:border-gray-700 flex items-center justify-between text-xs gap-2">
                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                        <Wifi size={14} className="text-blue-500 flex-shrink-0" />
                                        <div className="flex flex-col truncate">
                                            <span className="text-xs text-gray-400 leading-none mb-0.5">SSID</span>
                                            <span className="font-bold text-gray-700 dark:text-gray-200 truncate" title={device.ssid}>{device.ssid || '-'}</span>
                                        </div>
                                    </div>
                                    <div className="w-px h-8 bg-gray-200 dark:bg-gray-700 mx-1"></div>
                                    <div className="flex flex-col items-center min-w-[50px]">
                                        <span className="text-xs text-gray-400 leading-none mb-0.5">Signal</span>
                                        <span className={`font-bold ${parseFloat(device.rx_power) < -25 ? 'text-red-500' : 'text-green-500'}`}>
                                            {device.rx_power !== '-' ? device.rx_power + ' dBm' : '-'}
                                        </span>
                                    </div>
                                    <div className="w-px h-8 bg-gray-200 dark:bg-gray-700 mx-1"></div>
                                    <div className="flex flex-col items-end min-w-[40px]">
                                        <span className="text-xs text-gray-400 leading-none mb-0.5">Temp</span>
                                        <span className="font-bold text-gray-700 dark:text-gray-200">
                                            {device.temp !== '-' ? `${device.temp}\u00B0C` : '-'}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            <div className="px-4 pb-4 pt-1 flex gap-3">
                                <button
                                    onClick={() => openEditWifi(device)}
                                    className="flex-1 flex justify-center items-center gap-2 text-xs font-semibold text-blue-700 bg-blue-50 dark:bg-blue-900/30 dark:text-blue-400 hover:bg-blue-100 py-2.5 rounded-lg transition-colors border border-blue-100 dark:border-blue-800"
                                >
                                    <Wifi size={14} /> {t('users.wifiSettingsShort') || 'WiFi'}
                                </button>
                                <button
                                    onClick={() => handleReboot(device.id, device.serial)}
                                    className="flex-1 flex justify-center items-center gap-2 text-xs font-semibold text-red-700 bg-red-50 dark:bg-red-900/30 dark:text-red-400 hover:bg-red-100 py-2.5 rounded-lg transition-colors border border-red-100 dark:border-red-800"
                                >
                                    <Power size={14} /> {t('users.rebootShort') || 'Reboot'}
                                </button>
                            </div>
                        </div>
                    );
                })}

                {!loading && devices.length === 0 && (
                    <div className="p-8 text-center text-gray-500 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-dashed dark:border-gray-700">
                        {t('genieacs.noDevices')}
                    </div>
                )}
            </div>

            {/* Edit Wi-Fi Modal */}
            {editingDevice && (
                <div className="fixed inset-0 flex items-center justify-center z-50 p-4 popup-overlay">
                    <div className="popup-panel w-full max-w-md p-6">
                        <h2 className="text-xl font-bold mb-4 dark:text-white">{t('genieacs.editWifiTitle')}</h2>
                        <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                            {t('genieacs.deviceInfo')}: {editingDevice.serial} <br />
                            {t('genieacs.wifiNote')}
                        </p>

                        <form onSubmit={handleSaveWifi} className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium mb-1 dark:text-gray-200">{t('genieacs.ssidName')}</label>
                                <input
                                    className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 py-2"
                                    value={wifiForm.ssid}
                                    onChange={e => setWifiForm({ ...wifiForm, ssid: e.target.value })}
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium mb-1 dark:text-gray-200">{t('genieacs.newPassword')}</label>
                                <input
                                    className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 py-2"
                                    type="text"
                                    placeholder={t('genieacs.leaveEmpty')}
                                    value={wifiForm.password}
                                    onChange={e => setWifiForm({ ...wifiForm, password: e.target.value })}
                                    minLength={8}
                                />
                                <p className="text-xs text-gray-400 mt-1">{t('genieacs.minChars')}</p>
                            </div>

                            <div className="flex justify-end gap-3 mt-6">
                                <button
                                    type="button"
                                    onClick={() => setEditingDevice(null)}
                                    className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
                                >
                                    {t('common.cancel')}
                                </button>
                                <button
                                    type="submit"
                                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                                >
                                    {t('genieacs.saveChanges') || t('common.save')}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal Pengaturan Server ACS Khusus Superadmin (Tanpa Perlu Edit .env) */}
            {showSettingsModal && userRole === 'superadmin' && (
                <div className="fixed inset-0 flex items-center justify-center z-50 p-4 overflow-y-auto popup-overlay">
                    <div className="popup-panel w-full max-w-2xl my-8 overflow-hidden">
                        {/* Header Modal */}
                        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-orange-500/20 text-orange-400 rounded-lg border border-orange-500/30">
                                    <Shield size={20} />
                                </div>
                                <div>
                                    <h2 className="text-lg font-bold">Pengaturan Buroq ACS Server</h2>
                                    <p className="text-xs text-slate-400">Khusus Superadmin • Tersimpan di Database & Langsung Aktif Tanpa Edit .env</p>
                                </div>
                            </div>
                            <button
                                onClick={() => setShowSettingsModal(false)}
                                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleSaveAcsSettings} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
                            {/* Status Daemon & URL Preview Box */}
                            <div className="p-4 rounded-xl bg-slate-50 dark:bg-gray-900 border border-slate-200 dark:border-gray-700 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <span className={`w-2.5 h-2.5 rounded-full ${serverStatus.online ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                                        <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                                            Daemon ACS: {serverStatus.online ? `Aktif (Port ${serverStatus.port})` : 'Menunggu Service PM2 (acs-server)'}
                                        </span>
                                    </div>
                                    <div className="text-xs text-slate-500">
                                        Sesi Aktif: <b>{serverStatus.activeSessions || 0}</b> • IP Diblokir: <b className="text-red-600">{serverStatus.blockedIps || 0}</b>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">
                                        URL ACS untuk Diisi di Modem ONT / OLT (TR-069):
                                    </label>
                                    <div className="flex items-center gap-2">
                                        <code className="flex-1 bg-white dark:bg-gray-800 px-3 py-2 rounded-lg border border-slate-200 dark:border-gray-700 text-xs sm:text-sm font-mono font-bold text-blue-600 dark:text-blue-400 select-all">
                                            {getPreviewAcsUrl()}
                                        </code>
                                        <button
                                            type="button"
                                            onClick={copyAcsUrl}
                                            className="px-3 py-2 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg border border-blue-200 dark:border-blue-800 text-xs font-semibold flex items-center gap-1 hover:bg-blue-100"
                                        >
                                            {copiedUrl ? <Check size={14} /> : <Copy size={14} />}
                                            {copiedUrl ? 'Disalin' : 'Salin'}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Bagian 1: Domain, Port & Secret Path */}
                            <div className="space-y-3">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                                    <Globe size={14} className="text-blue-500" />
                                    1. Pengaturan Domain, Port & URL Rahasia
                                </h3>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="sm:col-span-2">
                                        <label className="block text-xs font-semibold mb-1 dark:text-gray-200">
                                            Domain / Subdomain ACS (Opsional)
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="Contoh: acs.domainanda.com"
                                            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm"
                                            value={acsConfig.domain}
                                            onChange={e => setAcsConfig({ ...acsConfig, domain: e.target.value })}
                                        />
                                        <p className="text-xs text-gray-400 mt-1">
                                            Kosongkan jika ingin tetap menggunakan IP Server.
                                        </p>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold mb-1 dark:text-gray-200">
                                            Port CWMP ACS
                                        </label>
                                        <input
                                            type="number"
                                            min="80"
                                            max="65535"
                                            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm font-mono font-bold"
                                            value={acsConfig.port}
                                            onChange={e => setAcsConfig({ ...acsConfig, port: e.target.value })}
                                            required
                                        />
                                        <p className="text-xs text-gray-400 mt-1">
                                            Default: 7547 (Bisa diubah misal 9547).
                                        </p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center pt-1">
                                    <div>
                                        <label className="block text-xs font-semibold mb-1 dark:text-gray-200">
                                            Secret URL Path (Anti-Scanner)
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="/ atau /tr069-rahasia"
                                            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm font-mono"
                                            value={acsConfig.secretPath}
                                            onChange={e => setAcsConfig({ ...acsConfig, secretPath: e.target.value })}
                                        />
                                        <p className="text-xs text-gray-400 mt-1">
                                            Jika diisi <code>/cwmp-rahasia</code>, bot yang menembak <code>/</code> langsung diputus.
                                        </p>
                                    </div>

                                    <div className="pt-2">
                                        <label className="flex items-start gap-2.5 cursor-pointer select-none p-2.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900/50">
                                            <input
                                                type="checkbox"
                                                className="mt-1 rounded text-blue-600"
                                                checked={Boolean(acsConfig.enforceDomainOnly)}
                                                onChange={e => setAcsConfig({ ...acsConfig, enforceDomainOnly: e.target.checked })}
                                                disabled={!acsConfig.domain}
                                            />
                                            <div className="text-xs">
                                                <span className="font-bold block text-gray-800 dark:text-gray-200">
                                                    Tolak Akses via IP Langsung (Wajib Domain)
                                                </span>
                                                <span className="text-gray-400 text-xs">
                                                    Memblokir semua scanner/hacker yang menembak IP VPS tanpa nama domain di atas.
                                                </span>
                                            </div>
                                        </label>
                                    </div>
                                </div>
                            </div>

                            <hr className="border-gray-200 dark:border-gray-700" />

                            {/* Bagian 2: Keamanan Autentikasi & Whitelist IP */}
                            <div className="space-y-3">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                                    <Lock size={14} className="text-emerald-500" />
                                    2. Keamanan Autentikasi CWMP & Firewall IP Whitelist
                                </h3>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-semibold mb-1 dark:text-gray-200">
                                            CWMP Username (Diisi di ONT)
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="Kosongkan jika tanpa auth"
                                            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm"
                                            value={acsConfig.cwmpUser}
                                            onChange={e => setAcsConfig({ ...acsConfig, cwmpUser: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold mb-1 dark:text-gray-200">
                                            CWMP Password (Diisi di ONT)
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="Kosongkan jika tanpa auth"
                                            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm"
                                            value={acsConfig.cwmpPassword}
                                            onChange={e => setAcsConfig({ ...acsConfig, cwmpPassword: e.target.value })}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold mb-1 dark:text-gray-200">
                                        Whitelist IP / Subnet Router yang Diizinkan (Pisahkan dengan koma)
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="Contoh: 10., 172., 192.168., 103.120.45."
                                        className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm font-mono"
                                        value={acsConfig.allowedIps}
                                        onChange={e => setAcsConfig({ ...acsConfig, allowedIps: e.target.value })}
                                    />
                                    <p className="text-xs text-gray-400 mt-1">
                                        Kosongkan jika mengizinkan semua IP. Jika diisi prefix IP MikroTik Anda, koneksi dari IP asing luar negeri akan langsung diputus.
                                    </p>
                                </div>
                            </div>

                            <hr className="border-gray-200 dark:border-gray-700" />

                            {/* Provisioning otomatis */}
                            <div className="space-y-3">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                    Provisioning Otomatis ONT
                                </h3>
                                <label className="flex items-start gap-3 text-sm dark:text-gray-200">
                                    <input
                                        type="checkbox"
                                        className="mt-1"
                                        checked={acsConfig.autoProvision !== false}
                                        onChange={e => setAcsConfig({ ...acsConfig, autoProvision: e.target.checked })}
                                    />
                                    <span>
                                        <b>Isi otomatis pengaturan ONT</b>
                                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                                            Teknisi cukup mengisi ACS URL di ONT (username/password boleh kosong atau sementara).
                                            Saat ONT pertama kali melapor, ACS mengirim CWMP Username/Password di atas, Connection Request di bawah, dan jadwal lapor.
                                            Jika pengaturan diubah, ONT akan menerima versi baru saat melapor berikutnya.
                                        </span>
                                    </span>
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div>
                                        <label className="block text-xs font-semibold mb-1 dark:text-gray-200">Connection Request Username</label>
                                        <input
                                            type="text"
                                            placeholder="mis. buroqcr"
                                            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm"
                                            value={acsConfig.connectionReqUser || ''}
                                            onChange={e => setAcsConfig({ ...acsConfig, connectionReqUser: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold mb-1 dark:text-gray-200">Connection Request Password</label>
                                        <input
                                            type="text"
                                            placeholder="Password rumit"
                                            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm"
                                            value={acsConfig.connectionReqPass || ''}
                                            onChange={e => setAcsConfig({ ...acsConfig, connectionReqPass: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold mb-1 dark:text-gray-200">Jadwal lapor ONT (detik)</label>
                                        <input
                                            type="number"
                                            min={60}
                                            max={86400}
                                            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm"
                                            value={acsConfig.periodicInformInterval ?? 300}
                                            onChange={e => setAcsConfig({ ...acsConfig, periodicInformInterval: e.target.value })}
                                        />
                                    </div>
                                </div>
                                {provisionStats && (
                                    <p className="text-xs text-gray-600 dark:text-gray-300">
                                        ONT terprovisioning: <b>{provisionStats.completed - provisionStats.partial}</b> lengkap
                                        {provisionStats.partial > 0 && <> • <b className="text-amber-700 dark:text-amber-300">{provisionStats.partial}</b> sebagian (firmware menolak sebagian pengaturan)</>}
                                        {provisionStats.failed > 0 && <> • <b className="text-red-600">{provisionStats.failed}</b> gagal</>}
                                        {provisionStats.pending > 0 && <> • {provisionStats.pending} menunggu ONT melapor</>}
                                    </p>
                                )}
                                <label className="flex items-start gap-3 text-sm dark:text-gray-200">
                                    <input
                                        type="checkbox"
                                        className="mt-1"
                                        checked={!!acsConfig.strictCwmpAuth}
                                        onChange={e => setAcsConfig({ ...acsConfig, strictCwmpAuth: e.target.checked })}
                                    />
                                    <span>
                                        <b>Tolak ONT dengan password ACS salah</b>
                                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                                            Aktifkan hanya setelah semua ONT terprovisioning. Jika aktif, ONT baru tidak bisa lagi masuk hanya dengan ACS URL.
                                        </span>
                                    </span>
                                </label>
                            </div>

                            <hr className="border-gray-200 dark:border-gray-700" />

                            {/* Bagian 3: Parameter Tambahan */}
                            <div className="space-y-2">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                    3. Parameter TR-069 Tambahan (Opsional - 1 Baris per Parameter)
                                </h3>
                                <textarea
                                    rows={3}
                                    placeholder="Parameter standar ZTE/Huawei/Fiberhome sudah otomatis diambil. Tambahkan di sini jika ada path khusus vendor baru."
                                    className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 py-2 text-xs font-mono"
                                    value={acsConfig.customParameters}
                                    onChange={e => setAcsConfig({ ...acsConfig, customParameters: e.target.value })}
                                />
                            </div>

                            {/* Footer Actions */}
                            <div className="flex justify-end gap-3 pt-3 border-t border-gray-200 dark:border-gray-700">
                                <button
                                    type="button"
                                    onClick={() => setShowSettingsModal(false)}
                                    className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg font-medium"
                                >
                                    {t('common.cancel')}
                                </button>
                                <button
                                    type="submit"
                                    disabled={savingSettings}
                                    className="px-5 py-2 text-sm bg-orange-600 text-white rounded-lg hover:bg-orange-700 font-semibold shadow-md disabled:opacity-50"
                                >
                                    {savingSettings ? 'Menyimpan & Menerapkan...' : 'Simpan & Terapkan Langsung'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
