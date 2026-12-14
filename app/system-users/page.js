'use client';

import { cachedFetch } from '@/lib/cached-fetch';
import { notify } from '@/lib/notify';
import { useState, useEffect } from 'react';
import { Edit2, Plus, Trash2, Shield, ShieldAlert, User, Users } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import HeaderBanner from '@/components/HeaderBanner';
import Select from '@/components/ui/form-select';

export default function SystemUsersPage() {
    const { t, resolvedLanguage } = useLanguage();
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [userToDelete, setUserToDelete] = useState(null);
    const [editMode, setEditMode] = useState(false);
    const [selectedUser, setSelectedUser] = useState(null);
    const [formData, setFormData] = useState({
        username: '',
        password: '',
        role: 'technician',
        isAgent: false,
        isTechnician: false,
        agentRate: 0,
        technicianRate: 0,
        prefix: '',
        fullName: '',
        phone: '',
        address: '',
        agentNumber: ''
    });
    const [error, setError] = useState('');

    const [currentUserRole, setCurrentUserRole] = useState(null);
    const [userSuffix, setUserSuffix] = useState('');

    useEffect(() => {
        fetchUsers();
        cachedFetch('/api/auth/me')
            .then(res => res.json())
            .then(data => {
                if (!data?.user) return; // sesi habis / tidak valid
                setCurrentUserRole(data.user.role);
                setUserSuffix(data.user.suffix || '');
            })
            .catch(err => console.error('Failed to fetch user role', err));
    }, []);

    const fetchUsers = async () => {
        try {
            const res = await fetch('/api/admin/users');
            const data = await res.json();
            if (Array.isArray(data)) {
                setUsers(data);
            }
        } catch (error) {
            console.error('Failed to fetch users', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');

        try {
            const url = editMode ? `/api/admin/users/${selectedUser.id}` : '/api/admin/users';
            const method = editMode ? 'PUT' : 'POST';

            const body = { ...formData };
            if (editMode && !body.password) {
                delete body.password;
            }

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });

            const data = await res.json();

            if (res.ok) {
                setShowModal(false);
                resetForm();
                fetchUsers();
            } else {
                setError(data.error || t('messages.unknownError'));
            }
        } catch (error) {
            setError(t('messages.errorSavingUser'));
        }
    };

    const handleEdit = (user) => {
        setSelectedUser(user);
        setFormData({
            username: user.username || '',
            password: '',
            role: (!user.role || ['viewer', 'staff', 'agent'].includes(user.role)) ? 'technician' : user.role,
            isAgent: user.isAgent || false,
            isTechnician: user.isTechnician || false,
            agentRate: user.agentRate || 0,
            technicianRate: user.technicianRate || 0,
            prefix: user.prefix || '',
            fullName: user.fullName || '',
            phone: user.phone || '',
            address: user.address || '',
            agentNumber: user.agentNumber || ''
        });
        setEditMode(true);
        setShowModal(true);
        setError('');
    };

    const handleDelete = (user) => {
        setUserToDelete(user);
        setShowDeleteModal(true);
    };

    const confirmDelete = async () => {
        if (!userToDelete) return;

        try {
            const res = await fetch(`/api/admin/users/${userToDelete.id}`, {
                method: 'DELETE',
            });
            if (res.ok) {
                setShowDeleteModal(false);
                setUserToDelete(null);
                fetchUsers();
            } else {
                notify(t('messages.failedToDeleteUser'));
            }
        } catch (error) {
            console.error('Failed to delete user', error);
            notify(t('messages.failedToDeleteUser'));
        }
    };

    const resetForm = () => {
        setFormData({
            username: '',
            password: '',
            role: 'technician',
            isAgent: false,
            isTechnician: false,
            agentRate: 0,
            technicianRate: 0,
            prefix: '',
            fullName: '',
            phone: '',
            address: '',
            agentNumber: ''
        });
        setEditMode(false);
        setSelectedUser(null);
        setError('');
    };

    const handleCloseModal = () => {
        setShowModal(false);
        resetForm();
    };

    const [generatingIds, setGeneratingIds] = useState(false);

    const handleGenerateIds = async () => {
        if (generatingIds) return;
        setGeneratingIds(true);
        try {
            const res = await fetch('/api/admin/users/generate-ids', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({})
            });
            const data = await res.json();
            if (res.ok) {
                notify(data.message || 'Berhasil men-generate ID Staf.');
                fetchUsers();
            } else {
                notify(data.error || 'Gagal men-generate ID Staf.');
            }
        } catch (err) {
            notify('Terjadi kesalahan saat men-generate ID Staf.');
        } finally {
            setGeneratingIds(false);
        }
    };

    const getRoleBadgeColor = (role) => {
        switch (role) {
            case 'admin': return 'bg-purple-100 text-purple-800';
            case 'manager': return 'bg-teal-100 text-teal-800';
            case 'editor': return 'bg-blue-100 text-blue-800';
            case 'staff': case 'agent': case 'technician': return 'bg-orange-100 text-orange-800';
            default: return 'bg-gray-100 text-gray-800';
        }
    };

    return (
        <div className="space-y-6">
            <HeaderBanner
                title={t('systemUsers.title')}
                description="Kelola pengguna sistem, staf lapangan, agen pemasaran, dan teknisi beserta komisi masing-masing."
                icon={Users}
            >
                <div className="flex items-center gap-2">
                    <button
                        onClick={handleGenerateIds}
                        disabled={generatingIds}
                        className="bg-white/20 backdrop-blur-sm text-white px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 hover:bg-white/30 transition-all shadow-md text-xs sm:text-sm font-semibold border border-white/30 disabled:opacity-50"
                        title="Generate ID otomatis (OwnerID + 3 digit) untuk staf yang belum memiliki ID"
                    >
                        <Shield size={16} />
                        <span>{generatingIds ? 'Memproses...' : 'Generate ID Staf'}</span>
                    </button>
                    <button
                        onClick={() => {
                            setEditMode(false);
                            const defaultRole = currentUserRole === 'superadmin' ? 'admin' : 'staff';
                            setFormData({ 
                                username: '', 
                                password: '', 
                                role: defaultRole, 
                                isAgent: defaultRole === 'technician', 
                                isTechnician: defaultRole === 'technician', 
                                agentRate: 0, 
                                technicianRate: 0, 
                                prefix: '',
                                fullName: '',
                                phone: '',
                                address: '',
                                agentNumber: ''
                            });
                            setShowModal(true);
                        }}
                        className="bg-primary/80 backdrop-blur-sm text-white px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 hover:opacity-90 transition-all shadow-md text-xs sm:text-sm font-semibold border border-accent-500/30"
                    >
                        <Plus size={16} /> {t('systemUsers.addUser')}
                    </button>
                </div>
            </HeaderBanner>

            {/* Mobile Controls Section */}
            <div className="flex flex-col gap-2 p-4 bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-xl border border-white/20 dark:border-white/5 md:hidden mb-6 print:hidden">
                <button
                    onClick={() => {
                        setEditMode(false);
                        const defaultRole = currentUserRole === 'superadmin' ? 'admin' : 'staff';
                        setFormData({ 
                            username: '', 
                            password: '', 
                            role: defaultRole, 
                            isAgent: defaultRole === 'technician', 
                            isTechnician: defaultRole === 'technician', 
                            agentRate: 0, 
                            technicianRate: 0, 
                            prefix: '',
                            fullName: '',
                            phone: '',
                            address: '',
                            agentNumber: ''
                        });
                        setShowModal(true);
                    }}
                    className="w-full bg-accent text-white px-3 py-2 rounded-lg flex items-center justify-center gap-1.5 hover:opacity-90 transition-all shadow-md text-xs font-semibold"
                >
                    <Plus size={14} />
                    <span>{t('systemUsers.addUser')}</span>
                </button>
                <button
                    onClick={handleGenerateIds}
                    disabled={generatingIds}
                    className="w-full bg-blue-600/80 text-white px-3 py-2 rounded-lg flex items-center justify-center gap-1.5 hover:opacity-90 transition-all shadow-md text-xs font-semibold disabled:opacity-50"
                >
                    <Shield size={14} />
                    <span>{generatingIds ? 'Memproses...' : 'Generate ID Staf'}</span>
                </button>
            </div>

            <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl overflow-hidden border border-white/20 dark:border-white/5">
                {/* Mobile Card View */}
                <div className="md:hidden p-4 flex flex-col gap-3">
                    {loading ? (
                        <div className="text-center py-4 text-gray-500 dark:text-gray-400">{t('messages.loading')}</div>
                    ) : users.length === 0 ? (
                        <div className="text-center py-4 text-gray-500 dark:text-gray-400">{t('systemUsers.noUsers')}</div>
                    ) : (
                        users.map((user) => (
                            <div
                                key={user.id}
                                className="rounded-xl p-3 bg-white/50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-700/50 shadow-sm"
                            >
                                <div className="flex justify-between items-start mb-3">
                                    <div className="flex items-center gap-3">
                                        <div className="bg-blue-100 dark:bg-blue-900/30 p-2 rounded-lg">
                                            <User size={18} className="text-blue-600 dark:text-blue-400" />
                                        </div>
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <span className="font-bold text-gray-900 dark:text-white text-[15px]">{user.username}</span>
                                                {user.agentNumber && (
                                                    <span className="px-1.5 py-0.5 rounded text-xs font-mono font-bold bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                                        ID: {user.agentNumber}
                                                    </span>
                                                )}
                                            </div>
                                            {user.fullName && <div className="text-xs text-gray-500 dark:text-gray-400 font-medium">{user.fullName}</div>}
                                        </div>
                                    </div>
                                    <div className="flex gap-1.5">
                                        <button
                                            onClick={() => handleEdit(user)}
                                            className="p-1.5 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 dark:bg-blue-900/20 dark:text-blue-400"
                                        >
                                            <Edit2 size={16} />
                                        </button>
                                        {user.username !== 'admin' && (
                                            <button
                                                onClick={() => handleDelete(user)}
                                                className="p-1.5 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="flex gap-2 mb-3">
                                    <span className={`px-2 py-0.5 text-xs font-bold rounded-full uppercase tracking-wider ${getRoleBadgeColor(user.role).replace('text-', 'dark:text-').replace('bg-', 'dark:bg-Opacity-')} `}>
                                        {user.role === 'admin' ? t('systemUsers.adminOwner') :
                                            user.role === 'manager' ? t('systemUsers.managerNoUsers') :
                                                user.role === 'editor' ? t('systemUsers.editorCanEdit') :
                                                    ['staff', 'agent', 'technician'].includes(user.role) ? 'Teknisi' : user.role}
                                    </span>
                                    {user.isAgent && (
                                        <span className="px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-400">
                                            {t('systemUsers.agent')}
                                        </span>
                                    )}
                                    {user.isTechnician && (
                                        <span className="px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-indigo-100 text-indigo-800 dark:bg-indigo-900/20 dark:text-indigo-400">
                                            {t('systemUsers.tech')}
                                        </span>
                                    )}
                                </div>

                                 <div className="grid grid-cols-2 gap-2 mb-3">
                                    <div className="p-2 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-100 dark:border-gray-700">
                                        <p className="text-xs text-gray-500 uppercase font-bold mb-0.5">{t('systemUsers.owner') || 'Owner'}</p>
                                        <p className="text-[12px] font-bold text-gray-700 dark:text-gray-300">{user.ownerName || '-'}</p>
                                    </div>
                                    <div className="p-2 bg-blue-50/50 dark:bg-blue-900/10 rounded-lg border border-blue-100 dark:border-blue-800/30">
                                        <p className="text-xs text-blue-600 dark:text-blue-400 uppercase font-bold mb-0.5">ID Pengguna</p>
                                        <p className="text-[12px] font-mono font-bold text-blue-700 dark:text-blue-300">{user.agentNumber || '-'}</p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2 mb-3">
                                    {user.isAgent && (
                                        <div className="p-2 bg-green-50/50 dark:bg-green-900/10 rounded-lg border border-green-100/50 dark:border-green-800/20">
                                            <p className="text-xs text-green-600 dark:text-green-400 uppercase font-bold mb-0.5">{t('systemUsers.agent')} Rate</p>
                                            <p className="text-[13px] font-mono font-bold text-green-700 dark:text-green-300">{user.agentRate}%</p>
                                        </div>
                                    )}
                                    {user.isTechnician && (
                                        <div className="p-2 bg-indigo-50/50 dark:bg-indigo-900/10 rounded-lg border border-indigo-100/50 dark:border-indigo-800/20">
                                            <p className="text-xs text-indigo-600 dark:text-indigo-400 uppercase font-bold mb-0.5">{t('systemUsers.tech')} Rate</p>
                                            <p className="text-[13px] font-mono font-bold text-indigo-700 dark:text-indigo-300">{user.technicianRate}%</p>
                                        </div>
                                    )}
                                </div>

                                <div className="flex justify-between items-center pt-2.5 border-t border-white/40 dark:border-gray-700/50">
                                    {user.phone ? (
                                        <div className="flex flex-col">
                                            <span className="text-xs text-gray-400 uppercase tracking-wider">{t('systemUsers.phone')}</span>
                                            <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{user.phone}</span>
                                        </div>
                                    ) : <div></div>}
                                    <div className="text-right flex flex-col">
                                        <span className="text-xs text-gray-400 uppercase tracking-wider">{t('systemUsers.createdAt')}</span>
                                        <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                                            {new Date(user.createdAt).toLocaleDateString(resolvedLanguage === 'id' ? 'id-ID' : 'en-US')}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        ))
                    )}
                </div>

                {/* Desktop Table View */}
                <div className="hidden md:block">
                    <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                        <thead className="bg-black/5 dark:bg-white/5">
                            <tr>
                                 <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('systemUsers.username')}</th>
                                 <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">ID Pengguna</th>
                                 <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('systemUsers.role')}</th>
                                 <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('systemUsers.owner') || 'Owner'}</th>
                                 <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('systemUsers.businessRoles')}</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('systemUsers.rates')}</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('systemUsers.createdAt')}</th>
                                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('systemUsers.actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="bg-transparent divide-y divide-gray-200/50 dark:divide-white/10">
                            {loading ? (
                                <tr><td colSpan="8" className="px-6 py-4 text-center text-gray-500 dark:text-gray-400">{t('messages.loading')}</td></tr>
                            ) : users.length === 0 ? (
                                <tr><td colSpan="8" className="px-6 py-4 text-center text-gray-500 dark:text-gray-400">{t('systemUsers.noUsers')}</td></tr>
                            ) : (
                                users.map((user) => (
                                    <tr key={user.id} className="hover:bg-black/5 dark:hover:bg-white/5 transition-colors group">
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <div className="flex items-center gap-3">
                                                <div className="bg-gray-100 dark:bg-gray-700 p-2 rounded-full group-hover:bg-blue-50 dark:group-hover:bg-blue-900/30 transition-colors">
                                                    <User size={20} className="text-gray-600 dark:text-gray-300 group-hover:text-blue-600 dark:group-hover:text-blue-400" />
                                                </div>
                                                <div>
                                                    <div className="font-medium text-gray-900 dark:text-white">{user.username}</div>
                                                    {user.fullName && <div className="text-xs text-gray-500 dark:text-gray-400">{user.fullName}</div>}
                                                    {user.phone && <div className="text-xs text-gray-500 dark:text-gray-400">{user.phone}</div>}
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            {user.agentNumber ? (
                                                <span className="px-2.5 py-1 rounded-md text-xs font-mono font-bold bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                                    {user.agentNumber}
                                                </span>
                                            ) : (
                                                <span className="text-gray-400 text-xs">-</span>
                                            )}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm">
                                            <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${getRoleBadgeColor(user.role)}`}>
                                                {user.role === 'admin' ? t('systemUsers.adminOwner') :
                                                    user.role === 'manager' ? t('systemUsers.managerNoUsers') :
                                                        user.role === 'editor' ? t('systemUsers.editorCanEdit') :
                                                            ['staff', 'agent', 'technician'].includes(user.role) ? 'Teknisi' : user.role}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm">
                                            <div className="text-gray-900 dark:text-white font-medium">{user.ownerName || '-'}</div>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm">
                                            <div className="flex gap-2">
                                                {(user.isAgent && user.isTechnician) ? (
                                                    <span className="px-2 py-0.5 rounded text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                                                        Petugas (Sales & Teknisi)
                                                    </span>
                                                ) : (
                                                    <>
                                                        {user.isAgent && (
                                                            <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800">
                                                                {t('systemUsers.agent')}
                                                            </span>
                                                        )}
                                                        {user.isTechnician && (
                                                            <span className="px-2 py-0.5 rounded text-xs font-medium bg-indigo-100 text-indigo-800">
                                                                {t('systemUsers.tech')}
                                                            </span>
                                                        )}
                                                    </>
                                                )}
                                                {!user.isAgent && !user.isTechnician && (
                                                    <span className="text-gray-400 dark:text-gray-500">-</span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-gray-500 dark:text-gray-400 text-sm">
                                            <div className="flex flex-col gap-1">
                                                {(user.isAgent && user.isTechnician && user.agentRate === user.technicianRate) ? (
                                                    <span className="text-xs font-medium">Komisi: {user.agentRate}%</span>
                                                ) : (
                                                    <>
                                                        {user.isAgent && (
                                                            <span className="text-xs font-medium">{t('systemUsers.agent')}: {user.agentRate}%</span>
                                                        )}
                                                        {user.isTechnician && (
                                                            <span className="text-xs font-medium">{t('systemUsers.tech')}: {user.technicianRate}%</span>
                                                        )}
                                                    </>
                                                )}
                                                {!user.isAgent && !user.isTechnician && (
                                                    <span className="text-gray-400 dark:text-gray-500">-</span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                                            {new Date(user.createdAt).toLocaleDateString(resolvedLanguage === 'id' ? 'id-ID' : 'en-US')}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                                            <div className="flex justify-end gap-2">
                                                <button
                                                    onClick={() => handleEdit(user)}
                                                    className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 p-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                                                    title={t('common.edit')}
                                                >
                                                    <Edit2 size={18} />
                                                </button>
                                                {user.username !== 'admin' && (
                                                    <button
                                                        onClick={() => handleDelete(user)}
                                                        className="text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                                                        title={t('common.delete')}
                                                    >
                                                        <Trash2 size={18} />
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                    </div>
                </div>
            </div>

            {/* Modal */}
            {showModal && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
                    <div className="bg-white/90 dark:bg-gray-900/90 backdrop-blur-xl p-6 pb-24 rounded-lg w-full max-w-md shadow-2xl border border-white/20 dark:border-white/10 max-h-[90vh] overflow-y-auto">
                        <h2 className="text-xl font-bold mb-4 text-gray-800 dark:text-white">
                            {editMode ? t('systemUsers.editUserTitle') : t('systemUsers.addNewUserTitle')}
                        </h2>

                        {error && (
                            <div className="mb-4 p-3 bg-red-50/30 dark:bg-red-900/30 backdrop-blur-xl border border-red-200/50 dark:border-red-800/50 text-red-700 dark:text-red-300 rounded text-sm flex items-center gap-2 shadow-lg">
                                <ShieldAlert size={16} />
                                {error}
                            </div>
                        )}

                        <form onSubmit={handleSubmit}>
                            <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">{t('systemUsers.username')}</label>
                                    <div className="flex">
                                        <input
                                            type="text"
                                            required
                                            value={formData.username ? (userSuffix && formData.username.endsWith(userSuffix) ? formData.username.slice(0, -userSuffix.length) : formData.username) : ''}
                                            onChange={(e) => {
                                                const rawVal = e.target.value;
                                                const cleanVal = rawVal.replace(/@/g, '');
                                                setFormData({ ...formData, username: userSuffix ? `${cleanVal}${userSuffix}` : cleanVal });
                                            }}
                                            className={`flex-1 border border-gray-300 dark:border-gray-600 p-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none disabled:opacity-50 ${
                                                userSuffix ? 'rounded-l border-r-0' : 'rounded'
                                            }`}
                                            disabled={editMode && currentUserRole !== 'admin' && currentUserRole !== 'superadmin'}
                                        />
                                        {userSuffix && (
                                            <span className="inline-flex items-center px-3 rounded-r border border-l-0 border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 text-sm font-mono select-none">
                                                {userSuffix}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">{t('systemUsers.fullName')}</label>
                                    <input
                                        type="text"
                                        value={formData.fullName ?? ''}
                                        onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                                        className="w-full border border-gray-300 dark:border-gray-600 rounded p-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                                        placeholder={t('systemUsers.namePlaceholder')}
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">{t('systemUsers.phone')}</label>
                                        <input
                                            type="text"
                                            value={formData.phone ?? ''}
                                            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                            className="w-full border border-gray-300 dark:border-gray-600 rounded p-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                                            placeholder={t('systemUsers.phonePlaceholder')}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">ID Staf / Manajer / Editor</label>
                                        <input
                                            type="text"
                                            value={formData.agentNumber ?? ''}
                                            onChange={(e) => setFormData({ ...formData, agentNumber: e.target.value })}
                                            className="w-full border border-gray-300 dark:border-gray-600 rounded p-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none font-mono"
                                            placeholder="Otomatis (mis: 01001)"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">{t('systemUsers.address')}</label>
                                    <textarea
                                        value={formData.address ?? ''}
                                        onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                                        className="w-full border border-gray-300 dark:border-gray-600 rounded p-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                                        placeholder={t('systemUsers.addressPlaceholder')}
                                        rows="2"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">
                                        {t('systemUsers.password')} {editMode && <span className="text-gray-500 dark:text-gray-400 text-xs">({t('systemUsers.keepBlank')})</span>}
                                    </label>
                                    <input
                                        type="password"
                                        required={!editMode}
                                        value={formData.password ?? ''}
                                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                                        className="w-full border border-gray-300 dark:border-gray-600 rounded p-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">{t('systemUsers.systemRole')}</label>
                                    <Select
                                        value={formData.role ?? (currentUserRole === 'superadmin' ? 'admin' : 'technician')}
                                        onChange={(e) => { const role = e.target.value; const field = role === 'technician'; setFormData({ ...formData, role, isAgent: field || formData.isAgent, isTechnician: field || formData.isTechnician }); }}
                                        className="w-full border border-gray-300 dark:border-gray-600 rounded p-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                                        disabled={currentUserRole === 'superadmin'} // Superadmin only creates Admin, so lock it? Or just show 1 option.
                                    >
                                        {currentUserRole === 'superadmin' ? (
                                            <>
                                                <option value="admin">{t('systemUsers.adminOwner')}</option>
                                            </>
                                        ) : (
                                            <>
                                                <option value="technician">Teknisi — pasang, tagih & tangani pelanggan</option>
                                                <option value="manager">{t('systemUsers.managerNoUsers')}</option>
                                                <option value="editor">{t('systemUsers.editorCanEdit')}</option>
                                            </>
                                        )}
                                    </Select>
                                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                        {currentUserRole === 'superadmin'
                                            ? t('systemUsers.superadminInfo')
                                            : formData.role === 'manager'
                                                ? 'Manager: melihat semua data & laporan, tidak bisa menambah user.'
                                                : formData.role === 'editor'
                                                    ? 'Editor: bisa mengubah data pelanggan & tagihan.'
                                                    : 'Teknisi: menangani pelanggan miliknya — pemasangan, tiket, penagihan — dan mendapat komisi.'}
                                    </p>
                                </div>

                                <div className="mb-6 space-y-4 border-t border-gray-200 dark:border-gray-700 pt-4">
                                    <h3 className="text-sm font-medium text-gray-900 dark:text-white">Penugasan & Komisi Petugas</h3>

                                    {/* Unified Petugas (Sales / Teknisi) Checkbox */}
                                    <div className="flex items-start gap-3">
                                        <div className="flex items-center h-5">
                                            <input
                                                id="isUnifiedStaff"
                                                type="checkbox"
                                                checked={Boolean(formData.isAgent || formData.isTechnician)}
                                                onChange={(e) => {
                                                    const checked = e.target.checked;
                                                    setFormData({
                                                        ...formData,
                                                        isAgent: checked,
                                                        isTechnician: checked
                                                    });
                                                }}
                                                className="w-4 h-4 text-blue-600 border-gray-300 dark:border-gray-600 rounded focus:ring-blue-500 accent-blue-600"
                                            />
                                        </div>
                                        <div className="flex-1">
                                            <label htmlFor="isUnifiedStaff" className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                                Terima komisi & bisa dipilih pelanggan
                                            </label>
                                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                                                Dapat dipilih oleh pelanggan menggunakan ID Staf ({formData.agentNumber || 'OwnerID+3 digit'}) saat aktivasi mandiri.
                                            </p>
                                            {(formData.isAgent || formData.isTechnician) && (
                                                <div className="mt-3">
                                                    <label className="block text-xs font-medium mb-1 text-gray-600 dark:text-gray-400">
                                                        Komisi per pembayaran (%)
                                                    </label>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        max="100"
                                                        value={formData.agentRate || formData.technicianRate || 0}
                                                        onChange={(e) => {
                                                            const rate = Number(e.target.value);
                                                            setFormData({
                                                                ...formData,
                                                                agentRate: rate,
                                                                technicianRate: rate
                                                            });
                                                        }}
                                                        className="w-full border border-gray-300 dark:border-gray-600 rounded p-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none text-sm"
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 mt-6">
                                <button
                                    type="button"
                                    onClick={() => setShowModal(false)}
                                    className="px-4 py-2 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-colors"
                                >
                                    {t('common.cancel')}
                                </button>
                                <button
                                    type="submit"
                                    className="px-4 py-2 bg-accent text-white rounded hover:opacity-90 transition-all"
                                >
                                    {editMode ? t('systemUsers.update') : t('systemUsers.create')}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {showDeleteModal && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 backdrop-blur-sm modal-overlay">
                    <div className="bg-white/90 dark:bg-gray-900/90 backdrop-blur-xl p-6 rounded-lg w-full max-w-sm shadow-2xl border border-white/20 dark:border-white/10">
                        <div className="flex items-center gap-3 mb-4 text-red-600 dark:text-red-400">
                            <ShieldAlert size={24} />
                            <h2 className="text-xl font-bold">{t('systemUsers.deleteUser')}</h2>
                        </div>
                        <p className="text-gray-600 dark:text-gray-400 mb-6">
                            {t('systemUsers.confirmDeleteUser', { name: userToDelete?.username })}
                        </p>
                        <div className="flex justify-end gap-2">
                            <button
                                onClick={() => {
                                    setShowDeleteModal(false);
                                    setUserToDelete(null);
                                }}
                                className="px-4 py-2 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-colors"
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                onClick={confirmDelete}
                                className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 transition-colors"
                            >
                                {t('systemUsers.deleteUser')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
