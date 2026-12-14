
'use client';
import { cachedFetch } from '@/lib/cached-fetch';
import { notify, confirmDialog } from '@/lib/notify';
import { useState, useEffect } from 'react';
import { ShieldAlert, ShieldCheck, RefreshCw, AlertTriangle, CheckCircle } from 'lucide-react';
import Link from 'next/link';

import HeaderBanner from '@/components/HeaderBanner';
import { useLanguage } from '@/contexts/LanguageContext';

export default function DropUsersPage() {
    const { t } = useLanguage();
    const [activeTab, setActiveTab] = useState('unpaid'); // 'unpaid', 'dropped', 'inactive'
    const [usersToDrop, setUsersToDrop] = useState([]);
    const [droppedUsers, setDroppedUsers] = useState([]);
    const [inactiveUsers, setInactiveUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [selectedIds, setSelectedIds] = useState(new Set());
    const [processing, setProcessing] = useState(false);
    const [appSettings, setAppSettings] = useState({ appName: 'Buroq Manager', logoUrl: '', dashboardBgUrl: '' });

    useEffect(() => {
        fetchData();
        fetchInactiveUsers();
        fetchAppSettings();
    }, []);

    const fetchAppSettings = async () => {
        try {
            const res = await cachedFetch('/api/app-settings');
            if (res.ok) {
                setAppSettings(await res.json());
            }
        } catch (error) {
            console.error('Failed to fetch app settings');
        }
    };

    const fetchData = async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/drop-users');
            const data = await res.json();
            if (data.usersToDrop) setUsersToDrop(data.usersToDrop);
            if (data.droppedUsers) setDroppedUsers(data.droppedUsers);
            setSelectedIds(new Set());
        } catch (error) {
            console.error('Failed to fetch data', error);
        } finally {
            setLoading(false);
        }
    };

    const fetchInactiveUsers = async () => {
        try {
            const res = await fetch('/api/cleanup-inactive');
            const data = await res.json();
            if (Array.isArray(data)) setInactiveUsers(data);
        } catch (error) {
            console.error('Failed to fetch inactive users', error);
        }
    };

    const handleSelectAll = (e, list) => {
        if (e.target.checked) {
            setSelectedIds(new Set(list.map(u => u.username)));
        } else {
            setSelectedIds(new Set());
        }
    };

    const handleSelectOne = (username) => {
        const newSelected = new Set(selectedIds);
        if (newSelected.has(username)) {
            newSelected.delete(username);
        } else {
            newSelected.add(username);
        }
        setSelectedIds(newSelected);
    };

    const handleProcess = async (action) => {
        let list;
        if (action === 'drop') list = usersToDrop;
        else if (action === 'restore') list = droppedUsers;
        else if (action === 'delete_inactive') list = inactiveUsers;

        const selectedUsers = list.filter(u => selectedIds.has(u.username));

        if (selectedUsers.length === 0) return;

        let confirmMsg = t('dropUsers.confirmAction', { action: action.toUpperCase(), count: selectedUsers.length });
        if (action === 'delete_inactive') {
            confirmMsg = t('dropUsers.confirmDeleteInactive', { count: selectedUsers.length });
        }

        if (!await confirmDialog(confirmMsg)) return;

        setProcessing(true);
        try {
            let res;
            if (action === 'delete_inactive') {
                res = await fetch('/api/cleanup-inactive', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ usernames: Array.from(selectedIds) })
                });
            } else {
                res = await fetch('/api/drop-users', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action,
                        users: selectedUsers
                    })
                });
            }

            const result = await res.json();

            if (result.success || (result.deleted && result.deleted.length > 0)) {
                notify(t('dropUsers.processSuccess'));
                fetchData();
                fetchInactiveUsers();
                setSelectedIds(new Set());
            } else {
                notify('Terjadi kesalahan: ' + (result.error || 'Unknown error'));
            }
        } catch (error) {
            console.error('Process failed', error);
            notify(t('dropUsers.processFailed'));
        } finally {
            setProcessing(false);
        }
    };

    const renderTable = (data, type) => (
        <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-2xl border border-white/20 dark:border-white/5 overflow-hidden shadow-lg">
            <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200/50 dark:divide-white/10">
                    <thead className="bg-black/5 dark:bg-white/5 text-gray-700 dark:text-gray-300 border-b border-gray-200/50 dark:border-white/10">
                        <tr>
                            <th className="px-6 py-3 text-left">
                                <input
                                    type="checkbox"
                                    onChange={(e) => handleSelectAll(e, data)}
                                    className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                                />
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('common.username')}</th>
                            {type === 'inactive' ? (
                                <>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('dropUsers.lastSeen')}</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('common.status')}</th>
                                </>
                            ) : (
                                <>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{type === 'drop' ? t('dropUsers.currentProfile') : t('dropUsers.originalProfile')}</th>
                                    {type === 'drop' && <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('dropUsers.dbName')}</th>}
                                </>
                            )}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200/50 dark:divide-white/10 bg-transparent text-gray-900 dark:text-gray-100">
                        {data.length === 0 ? (
                            <tr>
                                <td colSpan={4} className="px-6 py-4 text-center text-gray-500 dark:text-gray-400 italic">{t('common.noData')}</td>
                            </tr>
                        ) : (
                            data.map((user) => (
                                <tr key={user.username} className={selectedIds.has(user.username) ? 'bg-primary/5' : ''}>
                                    <td className="px-6 py-4 whitespace-nowrap">
                                        <input
                                            type="checkbox"
                                            checked={selectedIds.has(user.username)}
                                            onChange={() => handleSelectOne(user.username)}
                                            className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                                        />
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">{user.username}</td>

                                    {type === 'inactive' ? (
                                        <>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 dark:text-gray-300">
                                                {user.lastSeen === 'Never' ? t('dropUsers.never') : new Date(user.lastSeen).toLocaleDateString()}
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm">
                                                <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200">
                                                    {user.status}
                                                </span>
                                            </td>
                                        </>
                                    ) : (
                                        <>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm">
                                                {type === 'drop' ? (
                                                    <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 dark:bg-green-950/40 text-green-800 dark:text-green-300">
                                                        {user.currentProfile}
                                                    </span>
                                                ) : (
                                                    <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-yellow-100 dark:bg-yellow-950/40 text-yellow-800 dark:text-yellow-300">
                                                        {user.originalProfile}
                                                    </span>
                                                )}
                                            </td>
                                            {type === 'drop' && (
                                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 dark:text-gray-300">{user.name}</td>
                                            )}
                                        </>
                                    )}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );

    return (
        <div className="space-y-6">
            {/* Global Header Banner */}
            <HeaderBanner showActionsOnMobile
                title={t('dropUsers.title')}
                description={t('dropUsers.description')}
                icon={ShieldAlert}
            >
                <button onClick={() => { fetchData(); fetchInactiveUsers(); }} className="p-2.5 bg-white/20 backdrop-blur-md border border-white/30 rounded-2xl text-white shadow-lg hover:bg-white/30 transition-all">
                    <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
                </button>
            </HeaderBanner>


                {/* Tabs */}
                <div className="flex space-x-4 mb-6 border-b border-border overflow-x-auto">
                    <button
                        onClick={() => { setActiveTab('unpaid'); setSelectedIds(new Set()); }}
                        className={`pb-2 px-4 text-sm font-medium transition-colors relative whitespace-nowrap ${activeTab === 'unpaid'
                            ? 'text-red-600 border-b-2 border-red-600'
                            : 'text-muted-foreground hover:text-foreground'
                            }`}
                    >
                        <div className="flex items-center">
                            <AlertTriangle className="w-4 h-4 mr-2" />
                            {t('dropUsers.tabUnpaid')}
                            <span className="ml-2 bg-red-100 text-red-600 py-0.5 px-2 rounded-full text-xs">
                                {usersToDrop.length}
                            </span>
                        </div>
                    </button>
                    <button
                        onClick={() => { setActiveTab('dropped'); setSelectedIds(new Set()); }}
                        className={`pb-2 px-4 text-sm font-medium transition-colors relative whitespace-nowrap ${activeTab === 'dropped'
                            ? 'text-green-600 border-b-2 border-green-600'
                            : 'text-muted-foreground hover:text-foreground'
                            }`}
                    >
                        <div className="flex items-center">
                            <ShieldCheck className="w-4 h-4 mr-2" />
                            {t('dropUsers.tabIsolated')}
                            <span className="ml-2 bg-green-100 text-green-600 py-0.5 px-2 rounded-full text-xs">
                                {droppedUsers.length}
                            </span>
                        </div>
                    </button>
                    <button
                        onClick={() => { setActiveTab('inactive'); setSelectedIds(new Set()); }}
                        className={`pb-2 px-4 text-sm font-medium transition-colors relative whitespace-nowrap ${activeTab === 'inactive'
                            ? 'text-foreground border-b-2 border-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                            }`}
                    >
                        <div className="flex items-center">
                            <AlertTriangle className="w-4 h-4 mr-2" />
                            {t('dropUsers.tabInactive')}
                            <span className="ml-2 bg-gray-200 text-gray-800 py-0.5 px-2 rounded-full text-xs">
                                {inactiveUsers.length}
                            </span>
                        </div>
                    </button>
                </div>

                {/* Toolbar */}
                {selectedIds.size > 0 && (
                    <div className="mb-4 p-4 bg-primary/10 rounded-2xl flex items-center justify-between animate-fade-in-up border border-primary/20">
                        <span className="text-sm font-medium text-accent">
                            {t('dropUsers.selectedCount', { count: selectedIds.size })}
                        </span>
                        <div className="flex space-x-2">
                            {activeTab === 'unpaid' && (
                                <button
                                    onClick={() => handleProcess('drop')}
                                    disabled={processing}
                                    className="flex items-center px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 transition"
                                >
                                    {processing ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : <ShieldAlert className="w-4 h-4 mr-2" />}
                                    {t('dropUsers.dropBtn')}
                                </button>
                            )}
                            {activeTab === 'dropped' && (
                                <button
                                    onClick={() => handleProcess('restore')}
                                    disabled={processing}
                                    className="flex items-center px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 transition"
                                >
                                    {processing ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : <CheckCircle className="w-4 h-4 mr-2" />}
                                    {t('dropUsers.restoreBtn')}
                                </button>
                            )}
                            {activeTab === 'inactive' && (
                                <button
                                    onClick={() => handleProcess('delete_inactive')}
                                    disabled={processing}
                                    className="flex items-center px-4 py-2 bg-red-800 text-white rounded hover:bg-red-900 transition shadow-lg"
                                >
                                    {processing ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : <ShowTrashIcon />}
                                    {t('dropUsers.deletePermanentBtn')}
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {/* Content */}
                {loading && usersToDrop.length === 0 && droppedUsers.length === 0 && inactiveUsers.length === 0 ? (
                    <div className="text-center py-12">
                        <RefreshCw className="w-8 h-8 animate-spin mx-auto text-gray-400 mb-2" />
                        <p className="text-gray-500">{t('pppoe.loadingData')}</p>
                    </div>
                ) : (
                    activeTab === 'unpaid' ? renderTable(usersToDrop, 'drop') :
                        activeTab === 'dropped' ? renderTable(droppedUsers, 'restore') :
                            renderTable(inactiveUsers, 'inactive')
                )}
        </div>
    );
}

function ShowTrashIcon() {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-trash-2 w-4 h-4 mr-2"><path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" /><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" /><line x1="10" x2="10" y1="11" y2="17" /><line x1="14" x2="14" y1="11" y2="17" /></svg>
    )
}
