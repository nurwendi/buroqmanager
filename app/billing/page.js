'use client';

import { cachedFetch } from '@/lib/cached-fetch';
import { notify, confirmDialog } from '@/lib/notify';
import { useState, useEffect } from 'react';
import { DollarSign, CreditCard, Calendar, Plus, Search, FileText, Settings, Printer, ArrowUpDown, UserX, MessageCircle, X, Trash2 } from 'lucide-react';
import { motion } from '@/lib/motion';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import HeaderBanner from '@/components/HeaderBanner';
import Select from '@/components/ui/form-select';

export default function BillingPage() {
    const { t, resolvedLanguage } = useLanguage();
    const [payments, setPayments] = useState([]);
    const [stats, setStats] = useState({ totalRevenue: 0, todaysRevenue: 0, pendingCount: 0, totalTransactions: 0 });
    const [agentStats, setAgentStats] = useState(null); // New state for agent stats
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [showInvoiceModal, setShowInvoiceModal] = useState(false);
    const [selectedInvoice, setSelectedInvoice] = useState(null);

    const [users, setUsers] = useState([]); // For user selection (PPPoE Users)
    const [systemUsers, setSystemUsers] = useState([]); // For resolving Agent/Technician names
    const [profiles, setProfiles] = useState([]); // For price lookup
    const [searchTerm, setSearchTerm] = useState('');
    const [invoiceSettings, setInvoiceSettings] = useState({
        companyName: 'Mikrotik Manager',
        companyAddress: '',
        companyContact: '',
        invoiceFooter: ''
    });
    const [printFormat, setPrintFormat] = useState('a4'); // 'a4' or 'thermal'
    const [customerDetails, setCustomerDetails] = useState(null);
    const [customersData, setCustomersData] = useState({});
    const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
    const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
    const [showMonthModal, setShowMonthModal] = useState(false);
    const [showAutoDropConfirm, setShowAutoDropConfirm] = useState(false);
    const [autoDropResult, setAutoDropResult] = useState(null);
    const [userRole, setUserRole] = useState(null);

    const [formData, setFormData] = useState({
        username: '',
        amount: '',
        method: 'cash',
        notes: '',
        status: 'completed'
    });

    const [origin, setOrigin] = useState('');
    const [rowsPerPage, setRowsPerPage] = useState(25);
    const [currentPage, setCurrentPage] = useState(1);

    // Searchable dropdown state
    const [userSearchTerm, setUserSearchTerm] = useState('');
    const [showUserDropdown, setShowUserDropdown] = useState(false);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            setOrigin(window.location.origin);
        }
    }, []);



    useEffect(() => {
        if (showModal && formData.username) {
            setUserSearchTerm(formData.username);
        } else if (!showModal) {
            // Optional: clear search term on close if desired, or keep it.
            // setUserSearchTerm(''); 
        }
    }, [showModal, formData.username]);

    useEffect(() => {
        fetchProfiles();
        fetchSettings();
        fetchUserRole();
    }, []);

    // Lazy-search PPPoE users only when Add Payment modal is open
    useEffect(() => {
        if (!showModal) return;
        const timer = setTimeout(() => {
            fetchUsers(userSearchTerm);
        }, 250);
        return () => clearTimeout(timer);
    }, [showModal, userSearchTerm]);

    useEffect(() => {
        fetchData();
    }, [selectedMonth, selectedYear]); // Re-fetch when month/year changes

    const fetchData = async () => {
        setLoading(true);
        try {
            const [paymentsRes, statsRes, agentStatsRes] = await Promise.all([
                fetch(`/api/billing/payments?month=${selectedMonth}&year=${selectedYear}`),
                fetch('/api/billing/stats'),
                fetch(`/api/billing/stats/agent?month=${selectedMonth}&year=${selectedYear}`) // Fetch agent stats
            ]);

            if (paymentsRes.ok) setPayments(await paymentsRes.json());
            if (statsRes.ok) setStats(await statsRes.json());
            if (agentStatsRes.ok) {
                const agentData = await agentStatsRes.json();
                setAgentStats(agentData);
            } else {
                // Handle error silently
            }
        } catch (error) {
            console.error('Failed to fetch billing data', error);
        } finally {
            setLoading(false);
        }
    };

    const fetchUsers = async (search = '') => {
        try {
            const params = new URLSearchParams({ page: '1', limit: '50' });
            if (search) params.set('search', search);
            const res = await fetch(`/api/pppoe/users?${params.toString()}`);
            if (res.ok) {
                const data = await res.json();
                setUsers(Array.isArray(data) ? data : (data.users || []));
            }
        } catch (error) {
            console.error('Failed to fetch users', error);
        }
    };

    const fetchProfiles = async () => {
        try {
            const res = await fetch('/api/pppoe/profiles');
            if (res.ok) setProfiles(await res.json());
        } catch (error) {
            console.error('Failed to fetch profiles', error);
        }
    };

    const fetchSettings = async () => {
        try {
            const res = await fetch('/api/billing/settings');
            if (res.ok) setInvoiceSettings(await res.json());
        } catch (error) {
            console.error('Failed to fetch invoice settings', error);
        }
    };

    const fetchUserRole = async () => {
        try {
            const res = await cachedFetch('/api/auth/me');
            if (res.ok) {
                const data = await res.json();
                setUserRole(data.user.role);
            }
        } catch (error) {
            console.error('Failed to fetch user role', error);
        }
    };

    const handleGenerateInvoices = async () => {
        setShowMonthModal(true);
    };

    const handleGenerateForMonth = async (month, year) => {
        const monthName = new Date(year, month, 1).toLocaleDateString(resolvedLanguage === 'id' ? 'id-ID' : 'en-US', { month: 'long', year: 'numeric' });
        if (!await confirmDialog(t('billing.confirmGenerate', { month: monthName }))) return;

        setLoading(true);
        try {
            const res = await fetch('/api/billing/invoices/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ month, year })
            });
            const data = await res.json();
            if (res.ok) {
                notify(data.message);
                fetchData();
                setShowMonthModal(false);
            } else {
                notify(t('billing.saveError') + ': ' + data.error);
            }
        } catch (error) {
            console.error('Error generating invoices:', error);
            notify('Error generating invoices');
        } finally {
            setLoading(false);
        }
    };

    const handleAutoDrop = () => {
        setShowAutoDropConfirm(true);
    };

    const executeAutoDrop = async () => {
        setShowAutoDropConfirm(false);
        setLoading(true);
        try {
            const res = await fetch('/api/billing/auto-drop', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'check-and-drop' })
            });
            const data = await res.json();
            if (res.ok) {
                setAutoDropResult({
                    success: true,
                    message: data.message,
                    droppedUsers: data.droppedUsers || []
                });
            } else {
                setAutoDropResult({
                    success: false,
                    error: t('billing.saveError') + ': ' + data.error
                });
            }
        } catch (error) {
            console.error('Error auto-drop:', error);
            setAutoDropResult({
                success: false,
                error: 'Error processing auto-drop: ' + error.message
            });
        } finally {
            setLoading(false);
        }
    };

    const [lastRecordedPayment, setLastRecordedPayment] = useState(null); // For success modal state

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            console.log('Sending payment data:', formData);
            const res = await fetch('/api/billing/payments', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData),
            });
            const data = await res.json();
            if (res.ok) {
                // Don't close modal, show success state
                setLastRecordedPayment(data.payment);
                setFormData({ username: '', amount: '', method: 'cash', notes: '', status: 'completed' });

                fetchData();
            } else {
                notify(t('billing.saveError') + ': ' + (data.error || 'Unknown error'));
            }
        } catch (error) {
            console.error('Failed to record payment', error);
            notify('Error recording payment: ' + error.message);
        }
    };



    const filteredPayments = payments.filter(p => {
        const customerName = p.customerName || customersData[p.username]?.name || '';
        const searchLower = searchTerm.toLowerCase();
        const pMonth = p.month !== undefined ? p.month : new Date(p.date).getMonth();
        const pYear = p.year !== undefined ? p.year : new Date(p.date).getFullYear();

        // Filter by selected month/year
        const matchesMonth = pMonth === selectedMonth && pYear === selectedYear;

        // Filter by search term
        const matchesSearch = (p.username || '').toLowerCase().includes(searchLower) ||
            (customerName || '').toLowerCase().includes(searchLower) ||
            (p.invoiceNumber || '').toLowerCase().includes(searchLower) ||
            (p.notes || '').toLowerCase().includes(searchLower);

        return matchesMonth && matchesSearch;
    });

    const getAvailableMonths = () => {
        const months = new Set();

        // Always include current month and past 12 months so user can switch months anytime
        const now = new Date();
        for (let i = 0; i < 12; i++) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            months.add(`${d.getFullYear()}-${String(d.getMonth()).padStart(2, '0')}`);
        }
        months.add(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}`);

        // Add any months present in loaded payments
        payments.forEach(p => {
            const m = p.month !== undefined ? p.month : new Date(p.date).getMonth();
            const y = p.year !== undefined ? p.year : new Date(p.date).getFullYear();
            months.add(`${y}-${String(m).padStart(2, '0')}`);
        });

        return Array.from(months).sort().reverse().map(m => {
            const [year, month] = m.split('-');
            return { year: parseInt(year), month: parseInt(month) };
        });
    };

    const getMonthStats = () => {
        const monthPayments = payments.filter(p => {
            const pMonth = p.month !== undefined ? p.month : new Date(p.date).getMonth();
            const pYear = p.year !== undefined ? p.year : new Date(p.date).getFullYear();
            return pMonth === selectedMonth && pYear === selectedYear;
        });

        const totalRevenue = monthPayments
            .filter(p => p.status === 'completed')
            .reduce((sum, p) => sum + parseFloat(p.amount), 0);

        const totalUnpaid = monthPayments
            .filter(p => p.status !== 'completed')
            .reduce((sum, p) => sum + parseFloat(p.amount), 0);

        return {
            totalRevenue,
            totalUnpaid,
            totalTransactions: monthPayments.length,
            pendingCount: monthPayments.filter(p => p.status !== 'completed').length
        };
    };

    const fetchCustomersData = async () => {
        try {
            const res = await fetch('/api/customers?lite=true');
            const data = await res.json();
            setCustomersData(data);
        } catch (error) {
            console.error('Failed to fetch customers data', error);
        }
    };

    const formatCurrency = (amount) => {
        if (amount === undefined || amount === null) return 'Rp 0';
        return new Intl.NumberFormat(resolvedLanguage === 'id' ? 'id-ID' : 'en-US', { style: 'currency', currency: 'IDR' }).format(amount);
    };

    const getMonthName = (monthIndex) => {
        const months = resolvedLanguage === 'id' ?
            ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'] :
            ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        return months[monthIndex];
    };

    const formatDate = (dateString) => {
        return new Date(dateString).toLocaleDateString(resolvedLanguage === 'id' ? 'id-ID' : 'en-US', {
            year: 'numeric', month: 'short', day: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
    };

    const fetchCustomerDetails = async (username) => {
        try {
            const res = await fetch(`/api/customers/${username}`);
            const data = await res.json();
            setCustomerDetails(data);
        } catch (error) {
            console.error('Failed to fetch customer details', error);
            setCustomerDetails({ name: '', address: '', phone: '' });
        }
    };

    const getCustomerName = (username, payment = null) => {
        if (payment?.customerName) return payment.customerName;
        return customersData[username]?.name || username;
    };

    const getAgentName = (username, payment = null) => {
        if (payment?.agentName && payment.agentName !== '-') return payment.agentName;
        const customer = customersData[username];
        if (!customer || !customer.agentId) return '-';
        const agent = systemUsers.find(u => u.id === customer.agentId);
        return agent ? agent.username : '-';
    };

    const getTechnicianName = (username, payment = null) => {
        if (payment?.technicianName && payment.technicianName !== '-') return payment.technicianName;
        const customer = customersData[username];
        if (!customer || !customer.technicianId) return '-';
        const tech = systemUsers.find(u => u.id === customer.technicianId);
        return tech ? tech.username : '-';
    };

    const sortData = (key) => {
        let direction = 'asc';
        if (sortConfig.key === key && sortConfig.direction === 'asc') {
            direction = 'desc';
        }
        setSortConfig({ key, direction });
    };

    const getSortedPayments = () => {
        const filtered = filteredPayments;
        if (!sortConfig.key) return filtered;

        const sorted = [...filtered].sort((a, b) => {
            let aVal, bVal;

            switch (sortConfig.key) {
                case 'date':
                    aVal = new Date(a.date).getTime();
                    bVal = new Date(b.date).getTime();
                    break;
                case 'customer':
                    aVal = (getCustomerName(a.username, a) || '').toLowerCase();
                    bVal = (getCustomerName(b.username, b) || '').toLowerCase();
                    break;
                case 'amount':
                    aVal = parseFloat(a.amount);
                    bVal = parseFloat(b.amount);
                    break;
                case 'status':
                    aVal = a.status;
                    bVal = b.status;
                    break;
                default:
                    aVal = a[sortConfig.key] || '';
                    bVal = b[sortConfig.key] || '';
            }

            if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
            if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
            return 0;
        });

        return sorted;
    };

    const [selectedIds, setSelectedIds] = useState(new Set());

    const handleSelectAll = (e) => {
        if (e.target.checked) {
            const allIds = getSortedPayments().map(p => p.id);
            setSelectedIds(new Set(allIds));
        } else {
            setSelectedIds(new Set());
        }
    };

    const handleSelectOne = (id) => {
        const newSelected = new Set(selectedIds);
        if (newSelected.has(id)) {
            newSelected.delete(id);
        } else {
            newSelected.add(id);
        }
        setSelectedIds(newSelected);
    };

    const handleBulkDelete = async () => {
        if (!await confirmDialog(t('billing.confirmDeleteInvoices', { count: selectedIds.size }))) return;

        try {
            const res = await fetch('/api/billing/payments', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: Array.from(selectedIds) })
            });

            if (res.ok) {
                setPayments(prev => prev.filter(p => !selectedIds.has(p.id)));
                setSelectedIds(new Set());
                fetchData();
            } else {
                notify(t('billing.saveError'));
            }
        } catch (error) {
            console.error('Bulk delete failed', error);
        }
    };

    const handleBulkMarkPaid = async () => {
        if (!await confirmDialog(t('billing.confirmMarkPaid', { count: selectedIds.size }))) return;

        try {
            const res = await fetch('/api/billing/payments', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ids: Array.from(selectedIds),
                    status: 'completed'
                })
            });

            if (res.ok) {
                fetchData();
                setSelectedIds(new Set());
            } else {
                notify(t('billing.saveError'));
            }
        } catch (error) {
            console.error('Bulk update failed', error);
        }
    };

    const handleDeletePayment = async (id) => {
        if (!await confirmDialog(t('messages.confirmDelete'))) return;


        try {
            const res = await fetch('/api/billing/payments', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: [id] })
            });

            if (res.ok) {
                // Remove locally to update UI faster
                setPayments(prev => prev.filter(p => p.id !== id));
                // Reload full data
                fetchData();
            } else {
                const data = await res.json();
                notify(t('billing.saveError') + ': ' + (data.error || 'Unknown error'));
            }
        } catch (error) {
            console.error('Delete failed', error);
            notify('Error deleting invoice');
        }
    };

    const getWhatsAppFormattedUrl = (payment) => {
        const customer = customersData[payment.username];
        const rawPhone = payment.customerPhone || customer?.phone || '';
        const custName = payment.customerName || customer?.name || payment.username;

        if (!rawPhone) {
            return { error: `Nomor HP pelanggan belum diisi untuk ${custName}` };
        }

        let phone = rawPhone.replace(/\D/g, '');
        const formattedPhone = phone.startsWith('0') ? '62' + phone.slice(1) : phone;

        const invoiceLink = `${origin}/invoice/${payment.id}`;
        const periode = new Date(payment.date).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
        const tanggal = new Date(payment.date).toLocaleDateString('id-ID');
        const amount = formatCurrency(payment.amount);
        const companyName = invoiceSettings.companyName || 'ISP';

        const message = `*INVOICE PEMBAYARAN*
\`\`\`
${companyName.toUpperCase()}
================================
No. Invoice : ${String(payment.id || '').slice(0, 8) || '-'}
Tanggal     : ${tanggal}
Pelanggan   : ${custName}
Periode     : ${periode}
--------------------------------
JUMLAH      : ${amount}
Status      : LUNAS
================================
Terima Kasih
\`\`\`

`;

        return { url: `https://api.whatsapp.com/send?phone=${formattedPhone}&text=${encodeURIComponent(message)}` };
    };

    const handleSendWhatsApp = (payment) => {
        const result = getWhatsAppFormattedUrl(payment);
        if (result.error) {
            notify(result.error);
            return;
        }
        window.open(result.url, '_blank');
    };

    /*
        const _unused_handleSendWhatsApp = (payment) => {
            console.log('handleSendWhatsApp called for:', payment);
     
            const customer = customersData[payment.username];
            console.log('Customer lookup:', { username: payment.username, found: !!customer, data: customer });
     
            if (!customer) {
                notify(`Data pelanggan tidak ditemukan untuk username: ${payment.username}. Hubungi admin.`);
                return;
            }
     
            if (!customer.phone) {
                notify(`Nomor HP pelanggan belum diisi untuk ${customer.name || payment.username}. Silakan lengkapi data pelanggan terlebih dahulu.`);
                return;
            }
     
            let phone = customer.phone.replace(/\D/g, '');
            const formattedPhone = phone.startsWith('0') ? '62' + phone.slice(1) : phone;
            console.log('Formatted phone:', formattedPhone);
     
            const invoiceLink = `${window.location.origin}/invoice/${payment.id}`;
            const periode = new Date(payment.date).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
            const tanggal = new Date(payment.date).toLocaleDateString('id-ID');
            const amount = formatCurrency(payment.amount);
            const companyName = invoiceSettings.companyName || 'ISP';
     
            // Thermal printer style receipt (Simple Text)
            const message = `*INVOICE PEMBAYARAN*
    ${companyName.toUpperCase()}
    ================================
    No. Invoice : ${payment.id?.slice(0, 8) || '-'}
    Tanggal     : ${tanggal}
    Pelanggan   : ${customer.name}
    Periode     : ${periode}
    --------------------------------
    *JUMLAH     : ${amount}*
    Status      : LUNAS
    ================================
    Terima Kasih
     
    Link Invoice PDF:
    ${invoiceLink}`;
     
            const url = `https://api.whatsapp.com/send?phone=${formattedPhone}&text=${encodeURIComponent(message)}`;
            console.log('Opening WhatsApp URL:', url);
     
            window.open(url, '_blank');
        };
    */

    return (
        <div className="space-y-6">
            {/* Global Header Banner */}
            <HeaderBanner
                title={t('billing.title')}
                description="Kelola rekap pembayaran pelanggan, tagihan jatuh tempo, dan komisi agen secara langsung."
                icon={CreditCard}
            >
                <Select
                    value={`${selectedYear}-${selectedMonth}`}
                    onChange={(e) => {
                        const [year, month] = e.target.value.split('-');
                        setSelectedYear(parseInt(year));
                        setSelectedMonth(parseInt(month));
                    }}
                    className="px-3 py-1.5 border border-white/30 rounded-lg bg-black/40 backdrop-blur-md text-white font-semibold focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm outline-none cursor-pointer"
                >
                    {getAvailableMonths().map(({ year, month }) => (
                        <option key={`${year}-${month}`} value={`${year}-${month}`} className="text-gray-900 bg-white">
                            {new Date(year, month, 1).toLocaleDateString(resolvedLanguage === 'id' ? 'id-ID' : 'en-US', { month: 'long', year: 'numeric' })}
                        </option>
                    ))}
                </Select>

                {(userRole === 'admin' || userRole === 'superadmin') && (
                    <>
                        <button
                            onClick={handleGenerateInvoices}
                            className="bg-purple-600/80 backdrop-blur-sm text-white px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 hover:bg-purple-700 transition-colors shadow-md text-xs sm:text-sm font-semibold border border-purple-500/30"
                        >
                            <FileText size={16} /> <span className="hidden sm:inline">{t('billing.generateInvoices')}</span><span className="sm:hidden">Invoices</span>
                        </button>

                        <button
                            onClick={handleAutoDrop}
                            className="bg-red-600/80 backdrop-blur-sm text-white px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 hover:bg-red-700 transition-colors shadow-md text-xs sm:text-sm font-semibold border border-red-500/30"
                        >
                            <UserX size={16} /> <span className="hidden sm:inline">{t('billing.autoDropUnpaid')}</span><span className="sm:hidden">Auto Drop</span>
                        </button>
                    </>
                )}
                <button
                    onClick={() => setShowModal(true)}
                    className="bg-primary/80 backdrop-blur-sm text-white px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 hover:opacity-90 transition-all shadow-md text-xs sm:text-sm font-semibold border border-accent-500/30"
                >
                    <Plus size={16} /> <span>{t('billing.recordPayment')}</span>
                </button>
            </HeaderBanner>

            {/* Mobile Controls Section (Visible only on mobile) */}
            <div className="flex flex-wrap items-center gap-2 p-4 bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-xl border border-white/20 dark:border-white/5 md:hidden mb-6 print:hidden">
                <div className="w-full text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-0.5">
                    {t('common.actions') || 'Aksi Cepat'}
                </div>
                <div className="flex gap-2 w-full">
                    <Select
                        value={`${selectedYear}-${selectedMonth}`}
                        onChange={(e) => {
                            const [year, month] = e.target.value.split('-');
                            setSelectedYear(parseInt(year));
                            setSelectedMonth(parseInt(month));
                        }}
                        className="flex-1 min-w-[120px] px-3 py-2 border border-gray-300 dark:border-slate-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-xs font-semibold outline-none cursor-pointer"
                    >
                        {getAvailableMonths().map(({ year, month }) => (
                            <option key={`${year}-${month}`} value={`${year}-${month}`} className="text-gray-900 bg-white">
                                {new Date(year, month, 1).toLocaleDateString(resolvedLanguage === 'id' ? 'id-ID' : 'en-US', { month: 'long', year: 'numeric' })}
                            </option>
                        ))}
                    </Select>

                    <button
                        onClick={() => setShowModal(true)}
                        className="flex-1 bg-accent text-white px-3 py-2 rounded-lg flex items-center justify-center gap-1.5 hover:opacity-90 transition-all shadow-md text-xs font-semibold"
                    >
                        <Plus size={16} /> <span>{t('billing.recordPayment')}</span>
                    </button>
                </div>

                {(userRole === 'admin' || userRole === 'superadmin') && (
                    <div className="grid grid-cols-2 gap-2 w-full mt-1">
                        <button
                            onClick={handleGenerateInvoices}
                            className="bg-purple-600/80 backdrop-blur-sm text-white px-3 py-2 rounded-lg flex items-center justify-center gap-1.5 hover:bg-purple-700 transition-colors shadow-md text-xs font-semibold border border-purple-500/30"
                        >
                            <FileText size={16} /> <span>{t('billing.generateInvoices') || 'Invoice'}</span>
                        </button>

                        <button
                            onClick={handleAutoDrop}
                            className="bg-red-600/80 backdrop-blur-sm text-white px-3 py-2 rounded-lg flex items-center justify-center gap-1.5 hover:bg-red-700 transition-colors shadow-md text-xs font-semibold border border-red-500/30"
                        >
                            <UserX size={16} /> <span>{t('billing.autoDropUnpaid') || 'Auto Drop'}</span>
                        </button>
                    </div>
                )}
            </div>

            <div className="space-y-6 print:hidden">



                {/* Staff Link for Staff */}
                {agentStats && ['staff', 'technician', 'agent'].includes(agentStats.role) && (
                    <div className="bg-blue-50/30 dark:bg-blue-900/30 backdrop-blur-xl border border-blue-200/50 dark:border-blue-800/50 rounded-lg p-4 flex justify-between items-center shadow-lg">
                        <div>
                            <h3 className="font-bold text-blue-800">{t('billing.staffDashboard')}</h3>
                            <p className="text-blue-600 text-sm">{t('billing.viewStats')}</p>
                        </div>
                        <Link href="/billing/staff">
                            <button className="bg-accent text-white px-4 py-2 rounded-lg hover:opacity-90 transition-all">
                                {t('billing.goToStaff')}
                            </button>
                        </Link>
                    </div>
                )}

                {/* Partner Earnings Section */}
                {(userRole === 'admin' || userRole === 'superadmin') && (
                    <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl overflow-hidden border border-white/20 dark:border-white/5">


                        <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl overflow-hidden border border-white/20 dark:border-white/5">
                            <div className="p-4 md:p-6 border-b border-gray-200 dark:border-gray-700">
                                <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-100">{t('billing.staffEarnings')} - {getMonthName(selectedMonth)} {selectedYear}</h2>
                            </div>
                            <div className="overflow-x-auto">

                                <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                                    <thead className="bg-black/5 dark:bg-white/5">
                                        <tr>
                                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('users.partner')}</th>
                                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('billing.rate')}</th>
                                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('billing.paid')}</th>
                                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('billing.unpaid')}</th>
                                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('billing.totalGross')}</th>
                                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('billing.partnerCommission')}</th>
                                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('billing.netRevenue')}</th>
                                        </tr>
                                    </thead>

                                    <tbody className="bg-transparent divide-y divide-gray-200/50 dark:divide-white/10">
                                        {(!agentStats || !agentStats.agents || agentStats.agents.length === 0) ? (
                                            <tr>
                                                <td colSpan="7" className="px-6 py-4 text-center text-gray-500">
                                                    {t('billing.noPartners')}
                                                </td>
                                            </tr>
                                        ) : (
                                            <>
                                                {agentStats.agents.map((agent) => (
                                                    <tr key={agent.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors">
                                                        <td className="px-6 py-4 whitespace-nowrap">
                                                            <div className="flex items-center">
                                                                <div>
                                                                    <div className="text-sm font-medium text-gray-900">{agent.name}</div>
                                                                    <div className="text-xs text-gray-500">{agent.role}</div>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                                            {agent.rate}%
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap">
                                                            <span className="px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-800">
                                                                {agent.paidCount}
                                                            </span>
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap">
                                                            <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-800">
                                                                {agent.unpaidCount}
                                                            </span>
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                                            {formatCurrency(agent.totalRevenue)}
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-green-600">
                                                            {formatCurrency(agent.commission)}
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-blue-600">
                                                            {formatCurrency(agent.totalRevenue - agent.commission)}
                                                        </td>
                                                    </tr>
                                                ))}
                                                {/* Total Row */}
                                                <tr className="bg-gray-100 dark:bg-gray-700/50 font-semibold">
                                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900" colSpan="4">
                                                        {t('common.total')}
                                                    </td>
                                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                                        {formatCurrency(agentStats.grandTotal?.revenue || 0)}
                                                    </td>
                                                    <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-green-600">
                                                        {formatCurrency(agentStats.grandTotal?.commission || 0)}
                                                    </td>
                                                    <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-blue-600">
                                                        {formatCurrency(agentStats.grandTotal?.netRevenue || 0)}
                                                    </td>
                                                </tr>
                                            </>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                )}

                {/* Bulk Action Toolbar */}
                {selectedIds.size > 0 && (userRole === 'admin' || userRole === 'superadmin') && (
                    <div className="bg-white dark:bg-gray-800 p-4 rounded-lg shadow-lg border border-indigo-200 dark:border-indigo-900 flex justify-between items-center mb-4 animate-in fade-in slide-in-from-top-2">
                        <span className="font-semibold text-gray-700 dark:text-gray-200">
                            {selectedIds.size} {t('billing.itemsSelected')}
                        </span>
                        <div className="flex gap-2">
                            <button
                                onClick={handleBulkMarkPaid}
                                className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition flex items-center gap-2"
                            >
                                <DollarSign size={18} /> {t('billing.markPaid')}
                            </button>
                            <button
                                onClick={handleBulkDelete}
                                className="bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition flex items-center gap-2"
                            >
                                <Trash2 size={18} /> {t('common.delete')}
                            </button>
                        </div>
                    </div>
                )}

                {/* Payment List */}
                <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl overflow-hidden border border-white/20 dark:border-white/5">
                    <div className="p-4 md:p-6 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
                        <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-100">{t('billing.paymentHistory')}</h2>

                        <div className="relative">
                            <Search size={18} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                placeholder={t('billing.searchPlaceholder')}
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />

                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                            <thead className="bg-black/5 dark:bg-white/5">
                                <tr>
                                    {(userRole === 'admin' || userRole === 'superadmin') && (
                                        <th className="px-6 py-3 w-10">
                                            <input
                                                type="checkbox"
                                                onChange={handleSelectAll}
                                                checked={getSortedPayments().length > 0 && selectedIds.size === getSortedPayments().length}
                                                className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                                            />
                                        </th>
                                    )}
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('common.actions')}</th>
                                    <th
                                        onClick={() => sortData('customer')}
                                        className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
                                    >
                                        <div className="flex items-center gap-1">
                                            {t('billing.customer')}
                                            <ArrowUpDown size={14} />
                                        </div>
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                                        {t('billing.invoice')}
                                    </th>
                                    <th
                                        onClick={() => sortData('amount')}
                                        className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
                                    >
                                        <div className="flex items-center gap-1">
                                            {t('billing.amount')}
                                            <ArrowUpDown size={14} />
                                        </div>
                                    </th>

                                    <th
                                        onClick={() => sortData('status')}
                                        className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
                                    >
                                        <div className="flex items-center gap-1">
                                            {t('common.status')}
                                            <ArrowUpDown size={14} />
                                        </div>
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('billing.agent')}</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('billing.technician')}</th>
                                    <th
                                        onClick={() => sortData('date')}
                                        className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
                                    >
                                        <div className="flex items-center gap-1">
                                            {t('common.date')}
                                            <ArrowUpDown size={14} />
                                        </div>
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">{t('billing.delete')}</th>
                                </tr>
                            </thead>
                            <tbody className="bg-transparent divide-y divide-gray-200/50 dark:divide-white/10">

                                {loading ? (
                                    <tr><td colSpan="8" className="px-6 py-4 text-center text-gray-500">{t('common.loading')}</td></tr>
                                ) : getSortedPayments().length === 0 ? (
                                    <tr><td colSpan="8" className="px-6 py-4 text-center text-gray-500">{t('billing.noPayments')}</td></tr>
                                ) : (
                                    getSortedPayments()
                                        .slice(
                                            (currentPage - 1) * (rowsPerPage === 'All' ? getSortedPayments().length : rowsPerPage),
                                            rowsPerPage === 'All' ? getSortedPayments().length : currentPage * rowsPerPage
                                        )
                                        .map((payment) => (
                                            <tr key={payment.id} className={`hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors ${selectedIds.has(payment.id) ? 'bg-indigo-50 dark:bg-indigo-900/30' : ''}`}>
                                                {userRole === 'admin' && (
                                                    <td className="px-6 py-4 whitespace-nowrap">
                                                        <input
                                                            type="checkbox"
                                                            checked={selectedIds.has(payment.id)}
                                                            onChange={() => handleSelectOne(payment.id)}
                                                            className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                                                        />
                                                    </td>
                                                )}
                                                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                                                    <button
                                                        onClick={async () => {
                                                            setSelectedInvoice(payment);

                                                            await fetchCustomerDetails(payment.username);
                                                            // Small delay to ensure state is updated
                                                            setTimeout(() => setShowInvoiceModal(true), 100);
                                                        }}
                                                        className="text-blue-600 hover:text-blue-900"
                                                    >
                                                        {t('common.view')}
                                                    </button>
                                                    {payment.status === 'completed' && (
                                                        <button
                                                            onClick={() => handleSendWhatsApp(payment)}
                                                            className="text-green-600 hover:text-green-900 ml-3"
                                                            title="Kirim WhatsApp"
                                                        >
                                                            <MessageCircle size={18} />
                                                        </button>
                                                    )}
                                                </td>


                                                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-gray-100">
                                                    <div>
                                                        <div className="font-semibold">{getCustomerName(payment.username, payment)}</div>
                                                        {getCustomerName(payment.username, payment) !== payment.username && (
                                                            <div className="text-xs text-gray-500 dark:text-gray-400">ID: {payment.username}</div>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-300">
                                                    {payment.invoiceNumber ? payment.invoiceNumber.split('/').pop() : '-'}
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-gray-900 dark:text-white">
                                                    {formatCurrency(payment.amount)}
                                                </td>


                                                <td className="px-6 py-4 whitespace-nowrap">
                                                    <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${payment.status === 'completed' ? 'bg-green-100 text-green-800' :
                                                        payment.status === 'postponed' ? 'bg-orange-100 text-orange-800' :
                                                            payment.status === 'merged' ? 'bg-gray-100 text-gray-500' :
                                                                'bg-yellow-100 text-yellow-800'
                                                        }`}>
                                                        {payment.status}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-300">
                                                    {getAgentName(payment.username, payment)}
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-300">
                                                    {getTechnicianName(payment.username, payment)}
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-300">
                                                    {formatDate(payment.date)}
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-right">
                                                    {userRole === 'admin' && (
                                                        <button
                                                            onClick={() => handleDeletePayment(payment.id)}
                                                            className="text-red-600 hover:text-red-900"
                                                            title="Hapus Invoice"
                                                        >
                                                            <Trash2 size={18} />
                                                        </button>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Pagination Controls */}
                    <div className="flex items-center justify-between px-6 py-4 bg-gray-50 dark:bg-gray-800/50 border-t border-gray-200 dark:border-gray-700">
                        <div className="flex items-center gap-4">
                            <div className="text-sm text-gray-700 dark:text-gray-300">
                                {t('billing.showing')} <span className="font-medium mx-1">
                                    {getSortedPayments().length === 0 ? 0 : (currentPage - 1) * (rowsPerPage === 'All' ? getSortedPayments().length : rowsPerPage) + 1}
                                </span>
                                {t('billing.to')}
                                <span className="font-medium mx-1">
                                    {rowsPerPage === 'All' ? getSortedPayments().length : Math.min(currentPage * rowsPerPage, getSortedPayments().length)}
                                </span>
                                {t('billing.of')}
                                <span className="font-medium mx-1">{getSortedPayments().length}</span> {t('billing.results')}
                            </div>

                            <Select
                                value={rowsPerPage}
                                onChange={(e) => {
                                    const val = e.target.value === 'All' ? 'All' : parseInt(e.target.value);
                                    setRowsPerPage(val);
                                    setCurrentPage(1);
                                }}
                                className="text-sm border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50 bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200"
                            >
                                <option value={10}>10</option>
                                <option value={25}>25</option>
                                <option value={50}>50</option>
                                <option value={100}>100</option>
                                <option value="All">{t('users.all')}</option>
                            </Select>
                        </div>

                        <div className="flex gap-2">
                            <button
                                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                                disabled={currentPage === 1}
                                className="px-3 py-1 rounded bg-white dark:bg-gray-600 border border-gray-300 dark:border-gray-500 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-500 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {t('billing.previous')}
                            </button>
                            <button
                                onClick={() => setCurrentPage(prev => {
                                    const maxPage = rowsPerPage === 'All' ? 1 : Math.ceil(getSortedPayments().length / rowsPerPage);
                                    return Math.min(prev + 1, maxPage);
                                })}
                                disabled={rowsPerPage === 'All' || currentPage >= Math.ceil(getSortedPayments().length / rowsPerPage)}
                                className="px-3 py-1 rounded bg-white dark:bg-gray-600 border border-gray-300 dark:border-gray-500 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-500 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {t('billing.next')}
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Add Payment Modal */}
            {
                showModal && (
                    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm p-4 modal-overlay">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-full max-w-md text-gray-900 dark:text-gray-100"
                        >
                            <h2 className="text-xl font-bold mb-4 text-gray-800 dark:text-gray-100">
                                {lastRecordedPayment ? t('billing.paymentRecorded') : t('billing.recordPayment')}
                            </h2>

                            {lastRecordedPayment ? (
                                <div className="space-y-6 text-center py-4">
                                    <div className="flex justify-center">
                                        <div className="bg-green-100 p-4 rounded-full">
                                            <DollarSign size={48} className="text-green-600" />
                                        </div>
                                    </div>
                                    <div>
                                        <p className="text-lg font-semibold text-gray-800 dark:text-gray-100">{t('billing.successMessage')}</p>
                                        <p className="text-gray-500 dark:text-gray-400 mt-1">
                                            {formatCurrency(lastRecordedPayment.amount)} - {lastRecordedPayment.username}
                                        </p>
                                    </div>
                                    <div className="flex flex-col gap-3">
                                        <button
                                            onClick={() => handleSendWhatsApp(lastRecordedPayment)}
                                            className="w-full px-4 py-3 bg-green-500 text-white rounded-lg hover:bg-green-600 flex items-center justify-center gap-2 font-medium transition-colors"
                                        >
                                            <MessageCircle size={20} /> {t('billing.sendWhatsApp')}
                                        </button>
                                        <button
                                            onClick={() => {
                                                setSelectedInvoice(lastRecordedPayment);
                                                setPrintFormat('thermal');
                                                fetchCustomerDetails(lastRecordedPayment.username);
                                                setShowInvoiceModal(true);
                                            }}
                                            className="w-full px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center justify-center gap-2 font-medium transition-colors"
                                        >
                                            <Printer size={20} /> {t('billing.print')}
                                        </button>
                                        <button
                                            onClick={() => {
                                                setLastRecordedPayment(null);
                                                setShowModal(false);
                                            }}
                                            className="w-full px-4 py-3 bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 rounded-lg hover:bg-red-200 dark:hover:bg-red-900/50 font-medium transition-colors"
                                        >
                                            {t('billing.close')}
                                        </button>
                                        <button
                                            onClick={() => setLastRecordedPayment(null)}
                                            className="w-full px-4 py-2 text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 text-sm font-medium"
                                        >
                                            {t('billing.inputAnother')}
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <form onSubmit={handleSubmit} className="space-y-4">
                                    {users.length === 0 && (
                                        <div className="bg-yellow-50/30 dark:bg-yellow-900/30 backdrop-blur-xl text-yellow-800 dark:text-yellow-300 p-3 rounded-lg text-sm mb-4 border border-yellow-200/50 dark:border-yellow-800/50 shadow-lg">
                                            Warning: No users found. Please check Mikrotik connection or add users first.
                                        </div>
                                    )}
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('billing.user')}</label>
                                        <div className="relative">
                                            <input
                                                type="text"
                                                value={userSearchTerm}
                                                onChange={(e) => {
                                                    setUserSearchTerm(e.target.value);
                                                    setShowUserDropdown(true);
                                                    setFormData({ ...formData, username: '' }); // Reset username on type until selected? Or keep?
                                                }}
                                                onFocus={() => {
                                                    setShowUserDropdown(true);
                                                    // Initialize search term if empty but formData has value?
                                                    if (!userSearchTerm && formData.username) {
                                                        setUserSearchTerm(formData.username);
                                                    }
                                                }}
                                                placeholder={t('billing.searchUser')}
                                                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                                            />
                                            {showUserDropdown && (
                                                <div className="absolute z-10 w-full mt-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md shadow-lg max-h-60 overflow-auto">
                                                    {users.filter(u => (u.name || '').toLowerCase().includes(userSearchTerm.toLowerCase())).length === 0 ? (
                                                        <div className="px-4 py-2 text-gray-500 dark:text-gray-400 text-sm">{t('billing.noUsersFound')}</div>
                                                    ) : (
                                                        users.filter(u => (u.name || '').toLowerCase().includes(userSearchTerm.toLowerCase())).map(user => (
                                                            <div
                                                                key={user['.id']}
                                                                className="px-4 py-2 hover:bg-blue-50 dark:hover:bg-blue-900/40 cursor-pointer text-gray-900 dark:text-gray-100"
                                                                onClick={async () => {
                                                                    // Selection Logic
                                                                    const selectedUser = user;
                                                                    let amount = formData.amount;
                                                                    let period = {};

                                                                    if (selectedUser && selectedUser.profile) {
                                                                        const userProfile = profiles.find(p => p.name === selectedUser.profile);
                                                                        if (userProfile && userProfile.comment && userProfile.comment.includes('price:')) {
                                                                            const match = userProfile.comment.match(/price:(\d+)/);
                                                                            if (match) {
                                                                                amount = match[1];
                                                                            }
                                                                        } else if (userProfile && userProfile.price) {
                                                                            amount = userProfile.price;
                                                                        }
                                                                    }


                                                                    // Nominal resmi: tagihan PALING LAMA yang belum lunas (server tetap memakai nominal tagihan)
                                                                    try {
                                                                        const sRes = await fetch(`/api/billing/summary?username=${encodeURIComponent(selectedUser.name)}`);
                                                                        if (sRes.ok) {
                                                                            const sData = await sRes.json();
                                                                            const oldest = sData.outstandingInvoices?.[0];
                                                                            if (oldest) {
                                                                                amount = oldest.amount;
                                                                                period = { month: oldest.month, year: oldest.year };
                                                                            }
                                                                        }
                                                                    } catch (_) { }

                                                                    setFormData({
                                                                        ...formData,
                                                                        month: undefined,
                                                                        year: undefined,
                                                                        ...period,
                                                                        username: selectedUser.name,
                                                                        amount: amount,
                                                                        notes: ''
                                                                    });
                                                                    setUserSearchTerm(selectedUser.name);
                                                                    setShowUserDropdown(false);
                                                                }}
                                                            >
                                                                <div className="font-medium">{user.name}</div>
                                                                {user.profile && <div className="text-xs text-gray-500 dark:text-gray-400">{user.profile}</div>}
                                                            </div>
                                                        ))
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                        {/* Overlay to close dropdown when clicking outside */}
                                        {showUserDropdown && (
                                            <div
                                                className="fixed inset-0 z-0"
                                                onClick={() => setShowUserDropdown(false)}
                                            ></div>
                                        )}
                                    </div>

                                    {/* Advance Payment Checkbox */}


                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('billing.amountIdr')}</label>
                                        <input
                                            type="text"
                                            value={formData.amount ? `Rp ${Number(formData.amount).toLocaleString('id-ID')}` : ''}
                                            readOnly
                                            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white cursor-not-allowed"
                                            placeholder="Otomatis dari tagihan"
                                        />
                                        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                            Nominal otomatis sesuai tagihan{formData.month !== undefined && formData.year ? ` periode ${formData.month + 1}/${formData.year}` : ''} dan tidak bisa diubah.
                                        </p>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('billing.notes')}</label>
                                        <textarea
                                            value={formData.notes}
                                            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                                            rows="3"
                                            placeholder={t('billing.optionalNotes')}
                                        />
                                    </div>
                                    <div className="flex justify-end gap-3 pt-4">
                                        <button
                                            type="button"
                                            onClick={() => setShowModal(false)}
                                            className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
                                        >
                                            {t('common.cancel')}
                                        </button>
                                        <button
                                            type="submit"
                                            className="px-4 py-2 bg-accent text-white rounded-lg hover:opacity-90"
                                        >
                                            {t('billing.savePayment')}
                                        </button>
                                    </div>
                                </form>
                            )}
                        </motion.div>
                    </div>
                )
            }

            {/* Month Selection Modal for Invoice Generation */}
            {
                showMonthModal && (
                    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm p-4 modal-overlay">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-full max-w-md"
                        >
                            <h2 className="text-xl font-bold mb-4 text-gray-800 dark:text-gray-100">{t('billing.generateTitle')}</h2>
                            <div className="space-y-3">
                                <button
                                    onClick={() => {
                                        const now = new Date();
                                        handleGenerateForMonth(now.getMonth(), now.getFullYear());
                                    }}
                                    className="w-full px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-left"
                                >
                                    <div className="font-semibold">{t('billing.currentMonth')}</div>
                                    <div className="text-sm opacity-90">{new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</div>
                                </button>
                                <button
                                    onClick={() => {
                                        const next = new Date();
                                        next.setMonth(next.getMonth() + 1);
                                        handleGenerateForMonth(next.getMonth(), next.getFullYear());
                                    }}
                                    className="w-full px-4 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-left"
                                >
                                    <div className="font-semibold">{t('billing.nextMonth')}</div>
                                    <div className="text-sm opacity-90">{new Date(new Date().setMonth(new Date().getMonth() + 1)).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</div>
                                </button>
                                <button
                                    onClick={() => {
                                        const prev = new Date();
                                        prev.setMonth(prev.getMonth() - 1);
                                        handleGenerateForMonth(prev.getMonth(), prev.getFullYear());
                                    }}
                                    className="w-full px-4 py-3 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors text-left"
                                >
                                    <div className="font-semibold">{t('billing.prevMonth')}</div>
                                    <div className="text-sm opacity-90">{new Date(new Date().setMonth(new Date().getMonth() - 1)).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</div>
                                </button>
                            </div>
                            <button
                                onClick={() => setShowMonthModal(false)}
                                className="w-full mt-4 px-4 py-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors"
                            >
                                {t('common.cancel')}
                            </button>
                        </motion.div>
                    </div>
                )
            }
            {/* Invoice Modal */}
            {
                showInvoiceModal && selectedInvoice && (
                    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-sm print:p-0 print:bg-white print:static print:block">
                        <div className="flex min-h-full items-center justify-center p-4 text-center sm:p-0">
                            <motion.div
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                className={`bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-2xl print:shadow-none print:w-full print:max-w-none print:rounded-none print:bg-white print:text-black ${printFormat === 'thermal' ? 'max-w-[350px] mx-auto print:max-w-[80mm] print:mx-0' : 'p-8'}`}
                            >
                                {/* Print Controls */}
                                <div className="flex justify-between items-center mb-6 print:hidden p-6 pb-0">
                                    <h2 className="text-xl font-bold text-gray-800 dark:text-gray-200">{t('billing.invoicePreview')}</h2>
                                    <div className="flex bg-gray-100 dark:bg-gray-700 rounded-lg p-1">
                                        <button
                                            onClick={() => setPrintFormat('a4')}
                                            className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${printFormat === 'a4' ? 'bg-white dark:bg-gray-600 shadow text-blue-600 dark:text-blue-300' : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'}`}
                                        >
                                            A4
                                        </button>
                                        <button
                                            onClick={() => setPrintFormat('thermal')}
                                            className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${printFormat === 'thermal' ? 'bg-white dark:bg-gray-600 shadow text-blue-600 dark:text-blue-300' : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'}`}
                                        >
                                            {t('billing.thermalMini')}
                                        </button>
                                    </div>
                                </div>

                                {/* Invoice Content */}
                                <div className={`print:p-0 ${printFormat === 'thermal' ? 'p-6 text-sm' : ''}`}>
                                    {/* Header */}
                                    <div className={`flex ${printFormat === 'thermal' ? 'flex-col text-center' : 'justify-between items-start'} mb-8 border-b border-gray-200 dark:border-gray-700 pb-6`}>
                                        <div className={`flex ${printFormat === 'thermal' ? 'flex-col justify-center' : 'items-center gap-4'}`}>
                                            <div>
                                                <h2 className={`${printFormat === 'thermal' ? 'text-xl' : 'text-3xl'} font-bold text-gray-900 dark:text-white`}>{t('billing.invoice').toUpperCase()}</h2>
                                                <p className="text-gray-500 dark:text-gray-400">#{selectedInvoice.invoiceNumber || selectedInvoice.id}</p>
                                            </div>
                                        </div>
                                        <div className={`${printFormat === 'thermal' ? 'mt-4 text-center' : 'text-right'}`}>
                                            {invoiceSettings.logoUrl && (
                                                <div className={`flex ${printFormat === 'thermal' ? 'justify-center' : 'justify-end'} mb-3`}>
                                                    <img loading="lazy" decoding="async" src={invoiceSettings.logoUrl} alt="Company Logo" className="h-16 object-contain" />
                                                </div>
                                            )}
                                            <h3 className="font-bold text-xl text-gray-800 dark:text-gray-200">{invoiceSettings.companyName}</h3>
                                            <p className="text-sm text-gray-500 dark:text-gray-400 whitespace-pre-line">{invoiceSettings.companyAddress}</p>
                                            {invoiceSettings.companyContact && <p className="text-sm text-gray-500 dark:text-gray-400">{invoiceSettings.companyContact}</p>}
                                        </div>
                                    </div>

                                    {/* Details */}
                                    <div className={`${printFormat === 'thermal' ? 'space-y-4' : 'grid grid-cols-2 gap-8'} mb-8`}>
                                        <div className={printFormat === 'thermal' ? 'text-center' : ''}>
                                            <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">{t('billing.billTo')}</p>
                                            <p className="text-lg font-bold text-gray-900 dark:text-white">
                                                {customersData[selectedInvoice.username]?.name || selectedInvoice.username}
                                            </p>
                                            {customersData[selectedInvoice.username]?.address && (
                                                <p className="text-sm text-gray-600 dark:text-gray-300 mt-1 whitespace-pre-line">{customersData[selectedInvoice.username].address}</p>
                                            )}
                                            {customersData[selectedInvoice.username]?.phone && (
                                                <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">{customersData[selectedInvoice.username].phone}</p>
                                            )}

                                        </div>
                                        <div className={printFormat === 'thermal' ? 'text-center' : 'text-right'}>
                                            <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">{t('common.date')}:</p>
                                            <p className="text-gray-900 dark:text-gray-300">{formatDate(selectedInvoice.date)}</p>
                                            <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-2 mb-1">{t('common.status')}:</p>
                                            <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${selectedInvoice.status === 'completed' ? 'bg-green-100 text-green-800 print:bg-transparent print:text-black print:border print:border-black' :
                                                selectedInvoice.status === 'postponed' ? 'bg-orange-100 text-orange-800 print:bg-transparent print:text-black print:border print:border-black' :
                                                    selectedInvoice.status === 'merged' ? 'bg-gray-100 text-gray-500 print:bg-transparent print:text-black print:border print:border-black' :
                                                        'bg-red-100 text-red-800 print:bg-transparent print:text-black print:border print:border-black'
                                                }`}>
                                                {selectedInvoice.status === 'completed' ? t('billing.paid').toUpperCase() :
                                                    selectedInvoice.status === 'postponed' ? t('billing.postponed').toUpperCase() :
                                                        selectedInvoice.status === 'merged' ? t('billing.merged').toUpperCase() :
                                                            t('billing.unpaid').toUpperCase()}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Items */}
                                    <div className={`${printFormat === 'thermal' ? 'border-t border-b border-dashed py-4' : 'bg-gray-50 dark:bg-gray-700/50 rounded-lg p-6 print:bg-transparent print:border print:border-gray-200'} mb-8`}>
                                        <div className="flex justify-between items-center mb-4">
                                            <span className="text-gray-600 dark:text-gray-400">{t('billing.description')}</span>
                                            <span className="text-gray-600 dark:text-gray-400 font-medium">{t('billing.amount')}</span>
                                        </div>
                                        <div className="flex justify-between items-center py-4 border-t border-gray-200 dark:border-gray-750">
                                            <span className="text-gray-900 dark:text-gray-200 font-medium">{t('billing.internetService')}</span>
                                            <span className="text-gray-900 dark:text-white font-bold">{formatCurrency(selectedInvoice.amount)}</span>
                                        </div>
                                        <div className="flex justify-between items-center pt-4 border-t border-gray-200 dark:border-gray-750">
                                            <span className="text-lg font-bold text-gray-900 dark:text-white">{t('common.total')}</span>
                                            <span className="text-lg font-bold text-blue-600 dark:text-blue-400 print:text-black">{formatCurrency(selectedInvoice.amount)}</span>
                                        </div>
                                    </div>

                                    {/* Footer */}
                                    {invoiceSettings.invoiceFooter && (
                                        <div className="text-center text-sm text-gray-500 dark:text-gray-400 mt-8 pt-4 border-t border-gray-100 dark:border-gray-700">
                                            <p>{invoiceSettings.invoiceFooter}</p>
                                        </div>
                                    )}
                                </div>



                                {/* Actions */}
                                <div className={`flex ${printFormat === 'thermal' ? 'flex-col gap-2 pb-24' : 'flex-col md:flex-row flex-wrap justify-center w-full gap-3'} print:hidden p-6 pt-0`}>

                                    <Link href={`/billing/summary?username=${encodeURIComponent(selectedInvoice?.username || '')}`} className={`px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center justify-center gap-2 ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}>
                                        Ringkasan Tagihan
                                    </Link>
                                    <button
                                        onClick={() => window.print()}
                                        className={`px-4 py-2 bg-accent text-white rounded-lg hover:opacity-90 flex items-center justify-center gap-2 ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}
                                    >
                                        <Printer size={18} /> {t('billing.printInvoiceBtn')}
                                    </button>
                                    {selectedInvoice.status !== 'completed' && (
                                        <>
                                            <button
                                                onClick={() => {
                                                    setFormData({
                                                        ...formData,
                                                        username: selectedInvoice.username,
                                                        amount: selectedInvoice.amount,
                                                        month: selectedInvoice.month,
                                                        year: selectedInvoice.year,
                                                        method: 'cash',
                                                        notes: selectedInvoice.notes || ''
                                                    });

                                                    setShowInvoiceModal(false);
                                                    setShowModal(true);
                                                }}
                                                className={`px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center justify-center gap-2 ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}
                                            >
                                                <DollarSign size={18} /> {t('billing.payNow')}
                                            </button>
                                            <button
                                                onClick={async () => {
                                                    if (!await confirmDialog(t('billing.postponeConfirm') || 'Tunda tagihan ini ke bulan depan?')) return;
                                                    try {
                                                        const res = await fetch(`/api/billing/payments/${selectedInvoice.id}`, {
                                                            method: 'PUT',
                                                            headers: { 'Content-Type': 'application/json' },
                                                            body: JSON.stringify({ status: 'postponed' }),
                                                        });
                                                        const data = await res.json();
                                                        if (res.ok) {
                                                            notify(t('billing.postponeSuccess'));
                                                            setShowInvoiceModal(false);
                                                            fetchData();
                                                        } else {
                                                            notify(t('billing.postponeError') + ': ' + (data.error || 'Unknown error'));
                                                        }
                                                    } catch (error) {
                                                        console.error('Failed to postpone payment', error);
                                                        notify('Error: ' + error.message);
                                                    }
                                                }}
                                                className={`px-4 py-2 bg-orange-500 text-white rounded-lg hover:bg-orange-600 flex items-center justify-center gap-2 ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}
                                            >
                                                <Calendar size={18} /> {t('billing.postponePay')}
                                            </button>
                                        </>
                                    )}
                                    {selectedInvoice.status === 'completed' && (
                                        <a
                                            href={getWhatsAppFormattedUrl(selectedInvoice).url || '#'}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(e) => {
                                                const res = getWhatsAppFormattedUrl(selectedInvoice);
                                                if (res.error) {
                                                    e.preventDefault();
                                                    notify(res.error);
                                                }
                                            }}
                                            className={`px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 flex items-center justify-center gap-2 cursor-pointer ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}
                                        >
                                            <MessageCircle size={18} /> {t('billing.sendWhatsApp')}
                                        </a>
                                    )}
                                    <button
                                        onClick={() => setShowInvoiceModal(false)}
                                        className={`px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors flex items-center justify-center gap-2 ${printFormat !== 'thermal' ? 'w-full md:w-auto' : ''}`}
                                    >
                                        <X size={18} /> {t('billing.close')}
                                    </button>
                                </div>
                            </motion.div>
                        </div>
                    </div >
                )
            }

            {/* Auto Drop Confirmation Modal */}
            {showAutoDropConfirm && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm p-4 modal-overlay">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-full max-w-md text-gray-900 dark:text-gray-100 border border-gray-100 dark:border-gray-700"
                    >
                        <div className="flex items-center gap-3 text-red-650 dark:text-red-400 mb-4">
                            <div className="p-2 bg-red-100 dark:bg-red-950/40 rounded-full">
                                <UserX size={24} />
                            </div>
                            <h2 className="text-xl font-bold">{t('billing.autoDropUnpaid') || 'Jalankan Auto Drop'}</h2>
                        </div>
                        <p className="text-sm text-gray-600 dark:text-gray-300 mb-6">
                            {t('billing.confirmAutoDrop') || 'Apakah Anda yakin ingin menonaktifkan pengguna dengan tagihan jatuh tempo yang belum dibayar? Tindakan ini akan mengisolasi pengguna tersebut di sistem MikroTik.'}
                        </p>
                        <div className="flex justify-end gap-3">
                            <button
                                onClick={() => setShowAutoDropConfirm(false)}
                                className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                            >
                                {t('common.cancel') || 'Batal'}
                            </button>
                            <button
                                onClick={executeAutoDrop}
                                className="px-4 py-2 bg-red-600 dark:bg-red-700 text-white rounded-lg hover:opacity-90 transition-opacity font-semibold"
                            >
                                {t('billing.runAutoDrop') || 'Ya, Jalankan'}
                            </button>
                        </div>
                    </motion.div>
                </div>
            )}

            {/* Auto Drop Result Modal */}
            {autoDropResult && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm p-4 modal-overlay">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-full max-w-md text-gray-900 dark:text-gray-100 border border-gray-100 dark:border-gray-700"
                    >
                        {autoDropResult.success ? (
                            <div className="space-y-4">
                                <div className="flex items-center gap-3 text-green-650 dark:text-green-400">
                                    <div className="p-2 bg-green-100 dark:bg-green-950/40 rounded-full">
                                        <DollarSign size={24} />
                                    </div>
                                    <h2 className="text-xl font-bold">{t('billing.autoDropSuccess') || 'Auto Drop Selesai'}</h2>
                                </div>
                                <p className="text-sm text-gray-600 dark:text-gray-300">
                                    {autoDropResult.message}
                                </p>
                                <div className="border-t border-gray-100 dark:border-gray-700 pt-3">
                                    <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider block mb-2">
                                        {t('billing.droppedUsers') || 'Pelanggan Terisolir:'}
                                    </span>
                                    {autoDropResult.droppedUsers.length > 0 ? (
                                        <div className="max-h-36 overflow-y-auto space-y-1.5 pr-2">
                                            {autoDropResult.droppedUsers.map((user, idx) => (
                                                <div key={idx} className="flex items-center justify-between text-xs bg-red-50 dark:bg-red-950/20 text-red-700 dark:text-red-300 px-2.5 py-1.5 rounded border border-red-100 dark:border-red-900/30">
                                                    <span className="font-mono">{user}</span>
                                                    <span className="text-xs bg-red-150 dark:bg-red-900 text-red-800 dark:text-red-200 px-1.5 py-0.5 rounded uppercase font-semibold">Isolir</span>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-xs text-gray-500 dark:text-gray-400 italic">
                                            {t('billing.noUsersDropped') || 'Tidak ada pelanggan yang diisolasi.'}
                                        </p>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <div className="flex items-center gap-3 text-red-655 dark:text-red-400">
                                    <div className="p-2 bg-red-100 dark:bg-red-950/40 rounded-full">
                                        <X size={24} />
                                    </div>
                                    <h2 className="text-xl font-bold">{t('common.error') || 'Kesalahan'}</h2>
                                </div>
                                <p className="text-sm text-gray-600 dark:text-gray-300">
                                    {autoDropResult.error}
                                </p>
                            </div>
                        )}
                        <div className="flex justify-end pt-4">
                            <button
                                onClick={() => setAutoDropResult(null)}
                                className="px-4 py-2 bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors font-semibold text-sm"
                            >
                                {t('common.close') || 'Tutup'}
                            </button>
                        </div>
                    </motion.div>
                </div>
            )}
        </div >
    );
}
