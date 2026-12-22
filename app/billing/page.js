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
import AddPaymentModal from '@/components/billing-page/AddPaymentModal';
import InvoiceMonthModal from '@/components/billing-page/InvoiceMonthModal';
import InvoiceModal from '@/components/billing-page/InvoiceModal';
import AutoDropConfirmModal from '@/components/billing-page/AutoDropConfirmModal';
import AutoDropResultModal from '@/components/billing-page/AutoDropResultModal';
import { isTechnicianRole } from '@/lib/permissions';

export default function BillingPage() {
    const { t, resolvedLanguage } = useLanguage();
    const [payments, setPayments] = useState([]);
    const [stats, setStats] = useState({ totalRevenue: 0, todaysRevenue: 0, pendingCount: 0, totalTransactions: 0 });
    const [agentStats, setAgentStats] = useState(null); // New state for agent stats
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    // /billing?pay=1 (tombol Catat pembayaran di dashboard) -> langsung buka formulir
    useEffect(() => { if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('pay') === '1') setShowModal(true); }, []);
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
                fetch(`/api/billing/stats/staff?month=${selectedMonth}&year=${selectedYear}`) // Fetch agent stats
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
    const [statusFilter, setStatusFilter] = useState('all');

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            const res = await fetch('/api/billing/payments', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData),
            });
            const data = await res.json();
            if (res.ok) {
                // Don't close modal, show success state
                setLastRecordedPayment(data.payments?.length > 1 ? { ...data.payment, _all: data.payments } : data.payment);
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



    const monthMatchedPayments = payments.filter(p => {
        const customerName = p.customerName || customersData[p.username]?.name || '';
        const searchLower = searchTerm.toLowerCase();
        const pMonth = p.month !== undefined ? p.month : new Date(p.date).getMonth();
        const pYear = p.year !== undefined ? p.year : new Date(p.date).getFullYear();

        const matchesMonth = pMonth === selectedMonth && pYear === selectedYear;
        const matchesSearch = (p.username || '').toLowerCase().includes(searchLower) ||
            (customerName || '').toLowerCase().includes(searchLower) ||
            (p.invoiceNumber || '').toLowerCase().includes(searchLower) ||
            (p.notes || '').toLowerCase().includes(searchLower);

        return matchesMonth && matchesSearch;
    });

    const filteredPayments = monthMatchedPayments.filter(p => {
        if (statusFilter === 'all') return true;
        if (statusFilter === 'completed') return p.status === 'completed' || p.status === 'paid';
        if (statusFilter === 'postponed') return p.status === 'postponed';
        if (statusFilter === 'pending') return !['completed', 'paid', 'postponed', 'merged', 'cancelled'].includes(p.status);
        return true;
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
        if (!customer || !customer.technicianId) return "-";
        const agent = systemUsers.find(u => u.id === customer.technicianId);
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

    const getVisiblePagePayments = () => {
        const sorted = getSortedPayments();
        if (rowsPerPage === 'All') return sorted;
        return sorted.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);
    };

    const handleSelectAll = (e) => {
        const pageItems = getVisiblePagePayments();
        const next = new Set(selectedIds);
        if (e.target.checked) {
            pageItems.forEach(p => next.add(p.id));
        } else {
            pageItems.forEach(p => next.delete(p.id));
        }
        setSelectedIds(next);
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
        if (!await confirmDialog(`Yakin tandai ${selectedIds.size} tagihan terpilih sebagai LUNAS? Pastikan pelanggan tersebut benar-benar sudah membayar.`)) return;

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

    const handleBulkRevertPaid = async () => {
        if (!await confirmDialog(`Batalkan status LUNAS pada ${selectedIds.size} tagihan terpilih dan kembalikan ke Belum Bayar (pending)? Fee terkait juga akan dihapus.`)) return;

        try {
            const res = await fetch('/api/billing/payments', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ids: Array.from(selectedIds),
                    status: 'pending',
                    revertPaid: true
                })
            });

            if (res.ok) {
                const data = await res.json();
                notify(`Berhasil mengembalikan ${data.updatedCount || 0} tagihan ke Belum Bayar.`);
                fetchData();
                setSelectedIds(new Set());
            } else {
                notify(t('billing.saveError'));
            }
        } catch (error) {
            console.error('Bulk revert failed', error);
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

    const ID_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const ID_MON_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    // "18-Des-2026" dan "16:05 WIB"
    const waDateTime = (value) => {
        const d = new Date(value);
        if (isNaN(d.getTime())) return { date: '-', time: '' };
        const w = new Date(d.getTime() + 7 * 3600 * 1000);
        const p2 = (n) => String(n).padStart(2, '0');
        return { date: `${p2(w.getUTCDate())}-${ID_MON[w.getUTCMonth()]}-${w.getUTCFullYear()}`, time: `${p2(w.getUTCHours())}:${p2(w.getUTCMinutes())} WIB` };
    };
    // "12/2026" -> "Desember 2026"
    const waPeriod = (s) => {
        const m = String(s || '').match(/^(\d{1,2})\/(\d{4})$/);
        return m ? `${ID_MON_LONG[Number(m[1]) - 1]} ${m[2]}` : String(s || '');
    };

    /**
     * unpaid: daftar tagihan yang masih belum lunas ([{ period, amount }]) atau null jika tidak diketahui.
     * payment._all: semua bulan yang dibayar sekaligus (opsional).
     */
    const getWhatsAppFormattedUrl = (payment, unpaid = null) => {
        const customer = customersData[payment.username];
        const rawPhone = payment.customerPhone || customer?.phone || '';
        const custName = payment.customerName || customer?.name || payment.username;

        if (!rawPhone) {
            return { error: `Nomor HP pelanggan belum diisi untuk ${custName}` };
        }

        let phone = rawPhone.replace(/\D/g, '');
        const formattedPhone = phone.startsWith('0') ? '62' + phone.slice(1) : phone;

        const paid = Array.isArray(payment._all) && payment._all.length ? payment._all : [payment];
        const when = waDateTime(payment.paidAt || payment.date);
        // Periode tagihan (bulan & tahun tagihan, bukan tanggal bayar); bulan berikutnya di baris bawahnya
        const periods = paid.map((p) => (p.month !== undefined && p.month !== null && p.year)
            ? `${ID_MON_LONG[Number(p.month)]} ${p.year}`
            : waPeriod(new Date(p.date).getMonth() + 1 + '/' + new Date(p.date).getFullYear()));
        const periodLines = periods.map((p, i) => `${i === 0 ? 'Periode     : ' : '              '}${p}`).join('\n');
        const total = paid.reduce((t, p) => t + (Number(p.amount) || 0), 0);
        const invoiceNos = paid.map((p) => p.invoiceNumber || String(p.id || '').slice(0, 8)).join(', ') || '-';
        const companyName = invoiceSettings.companyName || 'ISP';
        const petugas = [payment.agentFullName, payment.technicianFullName, payment.agentName, payment.technicianName]
            .find((v) => v && v !== '-');

        let statusBlock = 'Status      : LUNAS';
        if (Array.isArray(unpaid) && unpaid.length > 0) {
            const sisa = unpaid.reduce((t, u) => t + (Number(u.amount) || 0), 0);
            statusBlock = 'Belum dibayar:\n'
                + unpaid.map((u) => `  ${waPeriod(u.period)}  ${formatCurrency(u.amount)}`).join('\n')
                + `\nTotal sisa  : ${formatCurrency(sisa)}`;
        }

        const message = `*INVOICE PEMBAYARAN*
\`\`\`
${companyName.toUpperCase()}
================================
No. Invoice : ${invoiceNos}
Pelanggan   : ${custName}
Tanggal     : ${when.date}
${when.time ? `Waktu       : ${when.time}\n` : ''}${periodLines}
--------------------------------
JUMLAH      : ${formatCurrency(total)}
--------------------------------
${statusBlock}
${petugas ? `--------------------------------\nPetugas     : ${petugas}\n` : ''}================================
Terima Kasih
\`\`\`
`;

        return { url: `https://api.whatsapp.com/send?phone=${formattedPhone}&text=${encodeURIComponent(message)}` };
    };

    // Ambil tagihan yang masih belum lunas, lalu buka WhatsApp
    const handleSendWhatsApp = async (payment) => {
        const check = getWhatsAppFormattedUrl(payment);
        if (check.error) {
            notify(check.error);
            return;
        }
        // Buka jendela dulu (sinkron) agar tidak diblokir browser, isi URL setelah data siap
        const win = window.open('about:blank', '_blank');
        let unpaid = null;
        try {
            const res = await fetch(`/api/billing/summary?username=${encodeURIComponent(payment.username)}`);
            if (res.ok) {
                const data = await res.json();
                unpaid = (data.outstandingInvoices || []).map((i) => ({ period: i.period, amount: i.amount }));
            }
        } catch { /* kirim tanpa daftar tunggakan */ }
        const { url } = getWhatsAppFormattedUrl(payment, unpaid);
        if (win) win.location.href = url; else window.open(url, '_blank');
    };

    /*
        const _unused_handleSendWhatsApp = (payment) => {
     
            const customer = customersData[payment.username];
     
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
     
            window.open(url, '_blank');
        };
    */

    return (
        <div className="space-y-6">
            {/* Global Header Banner */}
            <HeaderBanner
                title={t('billing.title')}
                description="Tagihan bulanan, pembayaran, tunda bayar, dan fee teknisi."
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
                {agentStats && isTechnicianRole(agentStats) && (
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
                    <div className="bg-white dark:bg-gray-800 p-4 rounded-lg shadow-lg border border-indigo-200 dark:border-indigo-900 flex flex-wrap justify-between items-center gap-3 mb-4 animate-in fade-in slide-in-from-top-2">
                        <span className="font-semibold text-gray-700 dark:text-gray-200">
                            {selectedIds.size} {t('billing.itemsSelected')}
                        </span>
                        <div className="flex flex-wrap gap-2">
                            <button
                                onClick={handleBulkMarkPaid}
                                className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition flex items-center gap-2 text-sm font-semibold"
                            >
                                <DollarSign size={16} /> {t('billing.markPaid')}
                            </button>
                            <button
                                onClick={handleBulkRevertPaid}
                                className="bg-amber-600 text-white px-4 py-2 rounded-lg hover:bg-amber-700 transition flex items-center gap-2 text-sm font-semibold"
                            >
                                Batalkan Lunas
                            </button>
                            <button
                                onClick={handleBulkDelete}
                                className="bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition flex items-center gap-2 text-sm font-semibold"
                            >
                                <Trash2 size={16} /> {t('common.delete')}
                            </button>
                        </div>
                    </div>
                )}

                {/* Payment List */}
                <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl overflow-hidden border border-white/20 dark:border-white/5">
                    <div className="p-4 md:p-6 border-b border-gray-200 dark:border-gray-700 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <div className="flex flex-col gap-2">
                            <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-100">{t('billing.paymentHistory')}</h2>
                            <div className="flex flex-wrap gap-2">
                                {[
                                    { key: 'all', label: `Semua (${monthMatchedPayments.length})` },
                                    { key: 'pending', label: `Belum Bayar (${monthMatchedPayments.filter(p => !['completed', 'paid', 'postponed', 'merged', 'cancelled'].includes(p.status)).length})` },
                                    { key: 'postponed', label: `Tunda Bayar (${monthMatchedPayments.filter(p => p.status === 'postponed').length})` },
                                    { key: 'completed', label: `Lunas (${monthMatchedPayments.filter(p => p.status === 'completed' || p.status === 'paid').length})` },
                                ].map(tab => (
                                    <button
                                        key={tab.key}
                                        onClick={() => { setStatusFilter(tab.key); setCurrentPage(1); setSelectedIds(new Set()); }}
                                        className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${statusFilter === tab.key
                                            ? 'bg-accent text-white shadow'
                                            : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                                            }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="relative w-full md:w-auto">
                            <Search size={18} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                placeholder={t('billing.searchPlaceholder')}
                                value={searchTerm}
                                onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                                className="w-full md:w-64 pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                                                checked={getVisiblePagePayments().length > 0 && getVisiblePagePayments().every(p => selectedIds.has(p.id))}
                                                title="Pilih halaman ini"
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
                                    <tr><td colSpan="9" className="px-6 py-4 text-center text-gray-500">{t('common.loading')}</td></tr>
                                ) : getSortedPayments().length === 0 ? (
                                    <tr><td colSpan="9" className="px-6 py-4 text-center text-gray-500">{t('billing.noPayments')}</td></tr>
                                ) : (
                                    getVisiblePagePayments()
                                        .map((payment) => (
                                            <tr key={payment.id} className={`hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors ${selectedIds.has(payment.id) ? 'bg-indigo-50 dark:bg-indigo-900/30' : ''}`}>
                                                {(userRole === 'admin' || userRole === 'superadmin') && (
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
                                                    <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${payment.status === 'completed' || payment.status === 'paid' ? 'bg-green-100 text-green-800' :
                                                        payment.status === 'postponed' ? 'bg-orange-100 text-orange-800' :
                                                            payment.status === 'merged' ? 'bg-gray-100 text-gray-500' :
                                                                'bg-yellow-100 text-yellow-800'
                                                        }`}>
                                                        {payment.status === 'completed' || payment.status === 'paid' ? t('billing.paid') :
                                                            payment.status === 'postponed' ? t('billing.postponed') :
                                                                payment.status === 'merged' ? t('billing.merged') :
                                                                    t('billing.unpaid')}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-300">
                                                    {getTechnicianName(payment.username, payment) !== '-' ? getTechnicianName(payment.username, payment) : getAgentName(payment.username, payment)}
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-300">
                                                    {formatDate(payment.date)}
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-right">
                                                    {(userRole === 'admin' || userRole === 'superadmin') && payment.status !== 'completed' && payment.status !== 'paid' && (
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
            <AddPaymentModal fetchCustomerDetails={fetchCustomerDetails} formData={formData} formatCurrency={formatCurrency} handleSendWhatsApp={handleSendWhatsApp} handleSubmit={handleSubmit} lastRecordedPayment={lastRecordedPayment} profiles={profiles} setFormData={setFormData} setLastRecordedPayment={setLastRecordedPayment} setPrintFormat={setPrintFormat} setSelectedInvoice={setSelectedInvoice} setShowInvoiceModal={setShowInvoiceModal} setShowModal={setShowModal} setShowUserDropdown={setShowUserDropdown} setUserSearchTerm={setUserSearchTerm} showModal={showModal} showUserDropdown={showUserDropdown} t={t} userSearchTerm={userSearchTerm} users={users} />
            {/* Month Selection Modal for Invoice Generation */}
            <InvoiceMonthModal handleGenerateForMonth={handleGenerateForMonth} setShowMonthModal={setShowMonthModal} showMonthModal={showMonthModal} t={t} />
            {/* Invoice Modal */}
            <InvoiceModal customersData={customersData} fetchData={fetchData} formData={formData} formatCurrency={formatCurrency} formatDate={formatDate} getWhatsAppFormattedUrl={getWhatsAppFormattedUrl} handleSendWhatsApp={handleSendWhatsApp} invoiceSettings={invoiceSettings} loading={loading} printFormat={printFormat} selectedInvoice={selectedInvoice} setFormData={setFormData} setPrintFormat={setPrintFormat} setShowInvoiceModal={setShowInvoiceModal} setShowModal={setShowModal} showInvoiceModal={showInvoiceModal} t={t} userRole={userRole} />
            {/* Auto Drop Confirmation Modal */}
            <AutoDropConfirmModal executeAutoDrop={executeAutoDrop} setShowAutoDropConfirm={setShowAutoDropConfirm} showAutoDropConfirm={showAutoDropConfirm} t={t} />
            {/* Auto Drop Result Modal */}
            <AutoDropResultModal autoDropResult={autoDropResult} setAutoDropResult={setAutoDropResult} t={t} />
        </div >
    );
}
