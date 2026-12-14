'use client';

import { cachedFetch } from '@/lib/cached-fetch';
import { confirmDialog } from '@/lib/notify';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Send,
    Pin,
    Users,
    MessageCircle,
    Loader2,
    ArrowLeft,
    Image as ImageIcon,
    Search,
    Eye,
    EyeOff,
    Clock,
    Reply,
    Trash2,
    X,
    Info,
} from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import HeaderBanner from '@/components/HeaderBanner';

const SENDER_COLORS = [
    'text-blue-600 dark:text-blue-400',
    'text-indigo-600 dark:text-indigo-400',
    'text-violet-600 dark:text-violet-400',
    'text-cyan-600 dark:text-cyan-400',
    'text-amber-600 dark:text-amber-400',
    'text-rose-600 dark:text-rose-400',
    'text-teal-600 dark:text-teal-400',
];

function getSenderColor(id = '') {
    let hash = 0;
    for (let i = 0; i < id.length; i++) {
        hash = (hash * 31 + id.charCodeAt(i)) | 0;
    }
    return SENDER_COLORS[Math.abs(hash) % SENDER_COLORS.length];
}

export default function ChatPage() {
    const { language } = useLanguage();
    const isEn = language === 'en';

    const [currentUser, setCurrentUser] = useState(null);
    const [rooms, setRooms] = useState([]);
    const [teamMembers, setTeamMembers] = useState([]);
    const [selectedRoomId, setSelectedRoomId] = useState(null);
    const [messages, setMessages] = useState([]);
    const [otherLastReadAt, setOtherLastReadAt] = useState(null);
    const [inputText, setInputText] = useState('');
    const [replyingTo, setReplyingTo] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [roomFilter, setRoomFilter] = useState('all'); // 'all' | 'unread' | 'group'
    const [dockTab, setDockTab] = useState('chat'); // 'chat' | 'contacts'
    const [showInfoModal, setShowInfoModal] = useState(false);
    const [previewImage, setPreviewImage] = useState(null);
    const [loadingRooms, setLoadingRooms] = useState(true);
    const [loadingMessages, setLoadingMessages] = useState(false);
    const [sending, setSending] = useState(false);
    const [uploadingImage, setUploadingImage] = useState(false);
    const [mobileShowChat, setMobileShowChat] = useState(false);
    const messagesEndRef = useRef(null);
    const fileInputRef = useRef(null);
    const lastMsgTimeRef = useRef(null);

    const fetchMe = useCallback(async () => {
        try {
            const res = await cachedFetch('/api/auth/me');
            if (res.ok) {
                const data = await res.json();
                setCurrentUser(data.user || data);
            }
        } catch (err) {
            console.error('Failed to fetch current user:', err);
        }
    }, []);

    const fetchRooms = useCallback(async (autoSelectPinned = false) => {
        try {
            const res = await fetch('/api/chat/rooms');
            if (!res.ok) return;
            const data = await res.json();
            const roomList = data.rooms || [];
            setRooms(roomList);
            setTeamMembers(data.teamMembers || []);

            if (autoSelectPinned && roomList.length > 0) {
                const pinned = roomList.find((r) => r.isPinned) || roomList[0];
                setSelectedRoomId((prev) => prev || pinned.id);
            }
        } catch (err) {
            console.error('Failed to fetch chat rooms:', err);
        } finally {
            setLoadingRooms(false);
        }
    }, []);

    const fetchMessages = useCallback(async (roomId, showLoader = false) => {
        if (!roomId) return;
        if (showLoader) {
            setLoadingMessages(true);
            lastMsgTimeRef.current = null;
        }
        try {
            const after =
                !showLoader && lastMsgTimeRef.current
                    ? `?after=${encodeURIComponent(lastMsgTimeRef.current)}`
                    : '';
            const res = await fetch(`/api/chat/rooms/${roomId}/messages${after}`);
            if (res.ok) {
                const data = await res.json();
                const incoming = data.messages || [];
                setOtherLastReadAt(data.otherLastReadAt || null);
                if (data.isDelta) {
                    if (incoming.length > 0) {
                        lastMsgTimeRef.current = incoming[incoming.length - 1].createdAt;
                        setMessages((prev) => {
                            const seen = new Set(prev.map((m) => m.id));
                            const added = incoming.filter((m) => !seen.has(m.id));
                            return added.length > 0 ? [...prev, ...added] : prev;
                        });
                    }
                } else {
                    setMessages(incoming);
                    lastMsgTimeRef.current =
                        incoming.length > 0 ? incoming[incoming.length - 1].createdAt : null;
                }
            }
        } catch (err) {
            console.error('Failed to fetch messages:', err);
        } finally {
            if (showLoader) setLoadingMessages(false);
        }
    }, []);

    useEffect(() => {
        fetchMe();
        fetchRooms(true);
    }, [fetchMe, fetchRooms]);

    useEffect(() => {
        if (!selectedRoomId) return;
        setReplyingTo(null);
        fetchMessages(selectedRoomId, true);
    }, [selectedRoomId, fetchMessages]);

    useEffect(() => {
        const interval = setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) return;
            fetchRooms(false);
            if (selectedRoomId) {
                fetchMessages(selectedRoomId, false);
            }
        }, 4000);
        return () => clearInterval(interval);
    }, [selectedRoomId, fetchRooms, fetchMessages]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages.length, selectedRoomId]);

    const handleSend = async (e) => {
        e.preventDefault();
        const text = inputText.trim();
        if (!text || !selectedRoomId || sending) return;

        const replyTarget = replyingTo;
        const tempId = `tmp-${Date.now()}`;
        setMessages((prev) => [
            ...prev,
            {
                id: tempId,
                roomId: selectedRoomId,
                senderId: currentUser?.id,
                content: text,
                replyTo: replyTarget,
                createdAt: new Date().toISOString(),
            },
        ]);
        setSending(true);
        setInputText('');
        setReplyingTo(null);
        try {
            const res = await fetch(`/api/chat/rooms/${selectedRoomId}/messages`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    content: text,
                    replyToId: replyTarget?.id || null,
                }),
            });
            if (res.ok) {
                const data = await res.json();
                if (data.message) {
                    lastMsgTimeRef.current = data.message.createdAt;
                    setMessages((prev) => prev.map((m) => (m.id === tempId ? data.message : m)));
                }
                fetchRooms(false);
            } else {
                setMessages((prev) => prev.filter((m) => m.id !== tempId));
                setInputText(text);
                setReplyingTo(replyTarget);
            }
        } catch (err) {
            console.error('Failed to send message:', err);
            setMessages((prev) => prev.filter((m) => m.id !== tempId));
            setInputText(text);
            setReplyingTo(replyTarget);
        } finally {
            setSending(false);
        }
    };

    const compressImage = (file, maxDim = 1280, quality = 0.75) => {
        return new Promise((resolve, reject) => {
            const img = new Image();
            const url = URL.createObjectURL(file);
            img.onload = () => {
                URL.revokeObjectURL(url);
                let { width, height } = img;
                if (width > maxDim || height > maxDim) {
                    if (width > height) {
                        height = Math.round((height * maxDim) / width);
                        width = maxDim;
                    } else {
                        width = Math.round((width * maxDim) / height);
                        height = maxDim;
                    }
                }
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                canvas.toBlob(
                    (blob) => {
                        if (blob) {
                            resolve(new File([blob], 'chat-image.jpg', { type: 'image/jpeg' }));
                        } else {
                            reject(new Error('Gagal mengompres gambar'));
                        }
                    },
                    'image/jpeg',
                    quality
                );
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error('Gagal membaca gambar'));
            };
            img.src = url;
        });
    };

    const handleImageSelect = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || !selectedRoomId || uploadingImage) return;

        setUploadingImage(true);
        try {
            const compressedFile = await compressImage(file);
            const formData = new FormData();
            formData.append('file', compressedFile);

            const uploadRes = await fetch('/api/chat/upload', {
                method: 'POST',
                body: formData,
            });
            if (!uploadRes.ok) return;
            const { url } = await uploadRes.json();

            const msgRes = await fetch(`/api/chat/rooms/${selectedRoomId}/messages`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    content: inputText.trim(),
                    imageUrl: url,
                    replyToId: replyingTo?.id || null,
                }),
            });
            if (msgRes.ok) {
                const data = await msgRes.json();
                if (data.message) {
                    lastMsgTimeRef.current = data.message.createdAt;
                    setMessages((prev) => [...prev, data.message]);
                }
                setInputText('');
                setReplyingTo(null);
                fetchRooms(false);
            }
        } catch (err) {
            console.error('Failed to upload/send image:', err);
        } finally {
            setUploadingImage(false);
        }
    };

    const handleDeleteMessage = async (msgId) => {
        if (!selectedRoomId) return;
        const ok = await confirmDialog(isEn ? 'Delete/retract this message for everyone?' : 'Tarik / hapus pesan ini untuk semua orang?');
        if (!ok) return;
        try {
            const res = await fetch(`/api/chat/rooms/${selectedRoomId}/messages?messageId=${encodeURIComponent(msgId)}`, {
                method: 'DELETE',
            });
            if (res.ok) {
                setMessages((prev) => prev.filter((m) => m.id !== msgId));
                fetchRooms(false);
            }
        } catch (err) {
            console.error('Failed to delete message:', err);
        }
    };

    const handleStartDM = async (targetUserId) => {
        try {
            const res = await fetch('/api/chat/rooms', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ targetUserId }),
            });
            if (res.ok) {
                const data = await res.json();
                await fetchRooms(false);
                if (data.roomId) {
                    setSelectedRoomId(data.roomId);
                    setDockTab('chat');
                    setShowInfoModal(false);
                    setMobileShowChat(true);
                }
            }
        } catch (err) {
            console.error('Failed to start DM:', err);
        }
    };

    const selectedRoom = rooms.find((r) => r.id === selectedRoomId);
    const totalUnreadCount = useMemo(
        () => rooms.reduce((sum, r) => sum + (r.unreadCount || 0), 0),
        [rooms]
    );

    const formatTime = (dateStr) => {
        if (!dateStr) return '';
        return new Date(dateStr).toLocaleTimeString(isEn ? 'en-US' : 'id-ID', {
            hour: '2-digit',
            minute: '2-digit',
        });
    };

    const formatRoomTimestamp = (dateStr) => {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        const now = new Date();
        if (d.toDateString() === now.toDateString()) return formatTime(dateStr);
        const yest = new Date(now);
        yest.setDate(now.getDate() - 1);
        if (d.toDateString() === yest.toDateString()) return isEn ? 'Yesterday' : 'Kemarin';
        return d.toLocaleDateString(isEn ? 'en-US' : 'id-ID', { day: '2-digit', month: '2-digit', year: '2-digit' });
    };

    const formatDateDivider = (dateStr) => {
        const d = new Date(dateStr);
        const now = new Date();
        if (d.toDateString() === now.toDateString()) return isEn ? 'Today' : 'Hari Ini';
        const yest = new Date(now);
        yest.setDate(now.getDate() - 1);
        if (d.toDateString() === yest.toDateString()) return isEn ? 'Yesterday' : 'Kemarin';
        return d.toLocaleDateString(isEn ? 'en-US' : 'id-ID', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
        });
    };

    const filteredRooms = useMemo(() => {
        return rooms.filter((r) => {
            if (roomFilter === 'unread' && !(r.unreadCount > 0)) return false;
            if (roomFilter === 'group' && !r.isGroup) return false;
            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase();
                const inName = (r.name || '').toLowerCase().includes(q);
                const inMsg = (r.lastMessage?.content || '').toLowerCase().includes(q);
                return inName || inMsg;
            }
            return true;
        });
    }, [rooms, roomFilter, searchQuery]);

    const filteredContacts = useMemo(() => {
        return teamMembers.filter((m) => {
            if (currentUser && m.id === currentUser.id) return false;
            if (!searchQuery.trim()) return true;
            const q = searchQuery.toLowerCase();
            return (
                (m.fullName || '').toLowerCase().includes(q) ||
                (m.username || '').toLowerCase().includes(q) ||
                (m.role || '').toLowerCase().includes(q)
            );
        });
    }, [teamMembers, searchQuery, currentUser]);

    const isMessageRead = (msgCreatedAt, readAt) => {
        if (!readAt || !msgCreatedAt) return false;
        return new Date(readAt).getTime() >= new Date(msgCreatedAt).getTime();
    };

    const getRoleBadge = (role, isTechnician) => {
        if (isTechnician) return { label: 'Teknisi', cls: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/20' };
        switch ((role || '').toLowerCase()) {
            case 'superadmin':
                return { label: 'Superadmin', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/20' };
            case 'admin':
                return { label: 'Admin', cls: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/20' };
            case 'manager':
                return { label: 'Manager', cls: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/20' };
            default:
                return { label: role || 'Staff', cls: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/20' };
        }
    };

    return (
        <div className="w-full space-y-6">
            <HeaderBanner showActionsOnMobile
                title={isEn ? 'Internal Team Chat' : 'Komunikasi Tim Internal'}
                description={
                    isEn
                        ? 'Real-time coordination across technicians, staff, and administrators.'
                        : 'Koordinasi lapangan, grup teknisi, dan pesan langsung lintas staf & admin.'
                }
                icon={MessageCircle}
            >
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            setDockTab('contacts');
                            setMobileShowChat(false);
                        }}
                        className="bg-white/20 backdrop-blur-sm text-white px-3.5 py-2 rounded-xl flex items-center gap-2 hover:bg-white/30 transition-all shadow-md text-xs sm:text-sm font-semibold border border-white/30"
                    >
                        <Users size={16} />
                        <span>
                            {isEn ? 'Team Contacts' : 'Kontak Tim'} ({filteredContacts.length})
                        </span>
                    </button>
                </div>
            </HeaderBanner>

            {/* Standard Glassmorphic Split Grid matching Buroq Billing Pages */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch min-h-[68vh] lg:h-[calc(100vh-17.5rem)]">
                {/* Left Panel: Chat & Contacts Card */}
                <div
                    className={`lg:col-span-4 bg-white/60 dark:bg-slate-900/60 backdrop-blur-xl rounded-2xl shadow-xl border border-gray-200/70 dark:border-white/10 flex flex-col overflow-hidden ${
                        mobileShowChat ? 'hidden lg:flex' : 'flex'
                    }`}
                >
                    {/* Search & Filter Header */}
                    <div className="p-4 border-b border-gray-200/60 dark:border-white/10 space-y-3">
                        <div className="relative">
                            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={
                                    dockTab === 'contacts'
                                        ? isEn
                                            ? 'Search team contact or role...'
                                            : 'Cari nama kontak atau jabatan...'
                                        : isEn
                                        ? 'Search conversations...'
                                        : 'Cari percakapan...'
                                }
                                className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-800/80 border border-gray-200/70 dark:border-white/10 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition"
                            />
                        </div>

                        {dockTab === 'chat' && (
                            <div className="flex items-center gap-1.5">
                                {[
                                    { id: 'all', label: isEn ? 'All' : 'Semua' },
                                    { id: 'unread', label: isEn ? 'Unread' : 'Belum Dibaca' },
                                    { id: 'group', label: isEn ? 'Groups' : 'Grup' },
                                ].map((tab) => (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setRoomFilter(tab.id)}
                                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                                            roomFilter === tab.id
                                                ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/30'
                                                : 'bg-gray-100/80 dark:bg-slate-800/70 text-gray-600 dark:text-slate-400 hover:bg-gray-200/70 dark:hover:bg-slate-700/70'
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* List Body (Chat Rooms or Contacts) */}
                    <div className="flex-1 overflow-y-auto p-2 space-y-1">
                        {loadingRooms ? (
                            <div className="flex items-center justify-center py-12 text-gray-400 text-sm">
                                <Loader2 className="w-5 h-5 animate-spin mr-2 text-blue-500" />
                                {isEn ? 'Loading...' : 'Memuat...'}
                            </div>
                        ) : dockTab === 'contacts' ? (
                            filteredContacts.length === 0 ? (
                                <div className="text-center py-12 px-4 text-sm text-gray-400">
                                    {isEn ? 'No contacts found.' : 'Kontak tidak ditemukan.'}
                                </div>
                            ) : (
                                filteredContacts.map((member) => {
                                    const badge = getRoleBadge(member.role, member.isTechnician);
                                    const name = member.fullName || member.username;
                                    return (
                                        <motion.button
                                            key={member.id}
                                            initial={{ opacity: 0, y: 4 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            onClick={() => handleStartDM(member.id)}
                                            className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-blue-50/70 dark:hover:bg-slate-800/70 transition-all flex items-center gap-3 group"
                                        >
                                            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold overflow-hidden shrink-0 shadow-sm">
                                                {member.avatar ? (
                                                    <img loading="lazy" decoding="async"
                                                        src={member.avatar}
                                                        alt={name}
                                                        className="w-full h-full object-cover"
                                                    />
                                                ) : (
                                                    name.charAt(0).toUpperCase()
                                                )}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center justify-between gap-2">
                                                    <p className="font-semibold text-sm text-gray-900 dark:text-slate-100 truncate">
                                                        {name}
                                                    </p>
                                                    <span
                                                        className={`text-xs font-bold px-2 py-0.5 rounded-full border capitalize shrink-0 ${badge.cls}`}
                                                    >
                                                        {badge.label}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-gray-500 dark:text-slate-400 truncate mt-0.5">
                                                    @{member.username}
                                                </p>
                                            </div>
                                        </motion.button>
                                    );
                                })
                            )
                        ) : filteredRooms.length === 0 ? (
                            <div className="text-center py-12 px-4 text-sm text-gray-400">
                                {isEn ? 'No conversations found.' : 'Tidak ada percakapan.'}
                            </div>
                        ) : (
                            filteredRooms.map((room) => {
                                const isActive = room.id === selectedRoomId;
                                const lastMsg = room.lastMessage;
                                const isMyLast = currentUser && lastMsg?.sender?.id === currentUser.id;
                                const readByOther =
                                    isMyLast && isMessageRead(lastMsg?.createdAt, room.otherLastReadAt);

                                return (
                                    <motion.button
                                        key={room.id}
                                        initial={{ opacity: 0, y: 4 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        onClick={() => {
                                            setSelectedRoomId(room.id);
                                            setMobileShowChat(true);
                                        }}
                                        className={`w-full text-left px-3 py-2.5 rounded-xl transition-all flex items-center gap-3 border ${
                                            isActive
                                                ? 'bg-blue-50/90 dark:bg-blue-950/40 border-blue-500/40 shadow-sm'
                                                : 'border-transparent hover:bg-white/70 dark:hover:bg-slate-800/60'
                                        }`}
                                    >
                                        <div
                                            className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 overflow-hidden shadow-sm ${
                                                room.isGroup
                                                    ? 'bg-gradient-to-br from-indigo-600 to-blue-600 text-white'
                                                    : 'bg-gradient-to-br from-slate-200 to-slate-300 dark:from-slate-700 dark:to-slate-800 text-slate-700 dark:text-slate-200'
                                            }`}
                                        >
                                            {room.avatar ? (
                                                <img loading="lazy" decoding="async"
                                                    src={room.avatar}
                                                    alt={room.name}
                                                    className="w-full h-full object-cover"
                                                />
                                            ) : room.isGroup ? (
                                                <Users className="w-5 h-5" />
                                            ) : (
                                                <span className="font-bold text-sm">
                                                    {room.name.charAt(0).toUpperCase()}
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-semibold text-sm text-gray-900 dark:text-slate-100 truncate">
                                                    {room.name}
                                                </span>
                                                <span
                                                    className={`text-xs shrink-0 ${
                                                        room.unreadCount > 0
                                                            ? 'text-blue-600 dark:text-blue-400 font-bold'
                                                            : 'text-gray-400 dark:text-slate-500'
                                                    }`}
                                                >
                                                    {formatRoomTimestamp(lastMsg?.createdAt || room.updatedAt)}
                                                </span>
                                            </div>
                                            <div className="flex items-center justify-between gap-2 mt-0.5">
                                                <p className="text-xs text-gray-500 dark:text-slate-400 truncate flex items-center gap-1">
                                                    {isMyLast &&
                                                        (readByOther ? (
                                                            <Eye className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                                                        ) : (
                                                            <EyeOff className="w-3.5 h-3.5 shrink-0 text-orange-500" />
                                                        ))}
                                                    {lastMsg ? (
                                                        <span className="truncate">
                                                            {room.isGroup && !isMyLast && (
                                                                <span className="font-medium text-gray-700 dark:text-slate-300">
                                                                    {lastMsg.sender?.fullName || lastMsg.sender?.username}:{' '}
                                                                </span>
                                                            )}
                                                            {lastMsg.imageUrl && !lastMsg.content
                                                                ? isEn
                                                                    ? '📷 Photo'
                                                                    : '📷 Foto'
                                                                : lastMsg.imageUrl
                                                                ? `📷 ${lastMsg.content}`
                                                                : lastMsg.content}
                                                        </span>
                                                    ) : room.isGroup ? (
                                                        `${room.memberCount} ${isEn ? 'members' : 'anggota'}`
                                                    ) : isEn ? (
                                                        'Click to start chatting'
                                                    ) : (
                                                        'Klik untuk mulai chat'
                                                    )}
                                                </p>
                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    {room.isPinned && (
                                                        <Pin className="w-3.5 h-3.5 text-blue-500 rotate-45" />
                                                    )}
                                                    {room.unreadCount > 0 && (
                                                        <span className="bg-red-500 text-white text-xs font-extrabold min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center shadow-sm">
                                                            {room.unreadCount > 99 ? '99+' : room.unreadCount}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </motion.button>
                                );
                            })
                        )}
                    </div>

                    {/* Bottom Dock Switcher: Chat & Kontak */}
                    <div className="grid grid-cols-2 border-t border-gray-200/70 dark:border-white/10 bg-white/50 dark:bg-slate-900/70 p-1.5 gap-1.5">
                        <button
                            type="button"
                            onClick={() => setDockTab('chat')}
                            className={`py-2 px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-bold transition-all ${
                                dockTab === 'chat'
                                    ? 'bg-blue-600 text-white shadow-md shadow-blue-500/25'
                                    : 'text-gray-600 dark:text-slate-400 hover:bg-gray-100/80 dark:hover:bg-slate-800/70'
                            }`}
                        >
                            <MessageCircle className="w-4 h-4" />
                            <span>Chat</span>
                            {totalUnreadCount > 0 && (
                                <span
                                    className={`text-xs font-extrabold px-1.5 py-0.5 rounded-full ${
                                        dockTab === 'chat'
                                            ? 'bg-white text-blue-600'
                                            : 'bg-red-500 text-white'
                                    }`}
                                >
                                    {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
                                </span>
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => setDockTab('contacts')}
                            className={`py-2 px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-bold transition-all ${
                                dockTab === 'contacts'
                                    ? 'bg-blue-600 text-white shadow-md shadow-blue-500/25'
                                    : 'text-gray-600 dark:text-slate-400 hover:bg-gray-100/80 dark:hover:bg-slate-800/70'
                            }`}
                        >
                            <Users className="w-4 h-4" />
                            <span>
                                {isEn ? 'Contacts' : 'Kontak'} ({filteredContacts.length})
                            </span>
                        </button>
                    </div>
                </div>

                {/* Right Panel: Active Conversation Card */}
                <div
                    className={`lg:col-span-8 bg-white/60 dark:bg-slate-900/60 backdrop-blur-xl rounded-2xl shadow-xl border border-gray-200/70 dark:border-white/10 flex flex-col overflow-hidden ${
                        mobileShowChat ? 'flex' : 'hidden lg:flex'
                    }`}
                >
                    {selectedRoom ? (
                        <>
                            {/* Room Header */}
                            <div className="px-5 py-3.5 bg-white/50 dark:bg-slate-900/50 border-b border-gray-200/70 dark:border-white/10 flex items-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => setMobileShowChat(false)}
                                    className="lg:hidden p-1.5 rounded-xl hover:bg-gray-100 dark:hover:bg-slate-800"
                                >
                                    <ArrowLeft className="w-5 h-5 text-gray-700 dark:text-slate-200" />
                                </button>
                                <div
                                    onClick={() => setShowInfoModal(true)}
                                    className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer"
                                >
                                    <div
                                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 overflow-hidden shadow-sm ${
                                            selectedRoom.isGroup
                                                ? 'bg-gradient-to-br from-indigo-600 to-blue-600 text-white'
                                                : 'bg-gradient-to-br from-slate-200 to-slate-300 dark:from-slate-700 dark:to-slate-800 text-slate-700 dark:text-slate-200'
                                        }`}
                                    >
                                        {selectedRoom.avatar ? (
                                            <img loading="lazy" decoding="async"
                                                src={selectedRoom.avatar}
                                                alt={selectedRoom.name}
                                                className="w-full h-full object-cover"
                                            />
                                        ) : selectedRoom.isGroup ? (
                                            <Users className="w-5 h-5" />
                                        ) : (
                                            <span className="font-bold text-sm">
                                                {selectedRoom.name.charAt(0).toUpperCase()}
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5">
                                            <h2 className="font-bold text-sm md:text-base text-gray-900 dark:text-white truncate">
                                                {selectedRoom.name}
                                            </h2>
                                            {selectedRoom.isPinned && (
                                                <Pin className="w-3.5 h-3.5 text-blue-500 shrink-0 rotate-45" />
                                            )}
                                        </div>
                                        <p className="text-xs text-gray-500 dark:text-slate-400 truncate">
                                            {selectedRoom.isGroup
                                                ? (selectedRoom.members || [])
                                                      .map((m) => m.fullName || m.username)
                                                      .join(', ')
                                                : selectedRoom.otherUser?.isTechnician
                                                ? 'Teknisi'
                                                : selectedRoom.otherUser?.role || 'Tim Internal'}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowInfoModal(true)}
                                    className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-600 dark:text-slate-300 transition"
                                    title={isEn ? 'Details' : 'Info Detail'}
                                >
                                    <Info className="w-5 h-5" />
                                </button>
                            </div>

                            {/* Messages Scroll Area */}
                            <div className="flex-1 overflow-y-auto px-4 md:px-6 py-4 space-y-2">
                                {loadingMessages ? (
                                    <div className="flex items-center justify-center h-full text-gray-500 text-sm">
                                        <Loader2 className="w-5 h-5 animate-spin mr-2 text-blue-500" />
                                        {isEn ? 'Loading messages...' : 'Memuat pesan...'}
                                    </div>
                                ) : messages.length === 0 ? (
                                    <div className="flex flex-col items-center justify-center h-full text-gray-500 text-sm">
                                        <div className="bg-white/70 dark:bg-slate-800/70 border border-gray-200/60 dark:border-white/10 px-5 py-3 rounded-2xl shadow-sm text-center">
                                            {isEn
                                                ? 'No messages yet. Start coordinating with the team!'
                                                : 'Belum ada pesan. Mulai percakapan dengan tim!'}
                                        </div>
                                    </div>
                                ) : (
                                    messages.map((msg, idx) => {
                                        const isMe = currentUser && msg.senderId === currentUser.id;
                                        const prevMsg = idx > 0 ? messages[idx - 1] : null;
                                        const showDateChip =
                                            !prevMsg ||
                                            new Date(prevMsg.createdAt).toDateString() !==
                                                new Date(msg.createdAt).toDateString();
                                        const showSenderHeader =
                                            selectedRoom.isGroup &&
                                            !isMe &&
                                            (!prevMsg || prevMsg.senderId !== msg.senderId || showDateChip);
                                        const readByOther =
                                            isMe && isMessageRead(msg.createdAt, otherLastReadAt);
                                        const canDelete =
                                            isMe ||
                                            currentUser?.role === 'admin' ||
                                            currentUser?.role === 'superadmin';

                                        return (
                                            <div key={msg.id}>
                                                {showDateChip && (
                                                    <div className="flex justify-center my-3">
                                                        <span className="px-3 py-1 rounded-full bg-gray-100/90 dark:bg-slate-800/90 border border-gray-200/60 dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-slate-300 shadow-xs">
                                                            {formatDateDivider(msg.createdAt)}
                                                        </span>
                                                    </div>
                                                )}
                                                <motion.div
                                                    initial={{ opacity: 0, y: 6 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    transition={{ duration: 0.18 }}
                                                    className={`group flex items-end gap-2 ${
                                                        isMe ? 'justify-end' : 'justify-start'
                                                    }`}
                                                >
                                                    {!isMe && selectedRoom.isGroup && (
                                                        <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center text-xs font-bold overflow-hidden shrink-0 mb-0.5">
                                                            {msg.sender?.avatar ? (
                                                                <img loading="lazy" decoding="async"
                                                                    src={msg.sender.avatar}
                                                                    alt={msg.sender?.username || ''}
                                                                    className="w-full h-full object-cover"
                                                                />
                                                            ) : (
                                                                (
                                                                    msg.sender?.fullName ||
                                                                    msg.sender?.username ||
                                                                    '?'
                                                                )
                                                                    .charAt(0)
                                                                    .toUpperCase()
                                                            )}
                                                        </div>
                                                    )}

                                                    {isMe && (
                                                        <div className="opacity-0 group-hover:opacity-100 transition flex items-center gap-1 mb-1">
                                                            <button
                                                                type="button"
                                                                onClick={() => setReplyingTo(msg)}
                                                                className="p-1.5 rounded-lg bg-white/80 dark:bg-slate-800 text-gray-600 dark:text-slate-300 border border-gray-200/60 dark:border-white/10 shadow-xs hover:scale-105 transition"
                                                                title={isEn ? 'Reply' : 'Balas'}
                                                            >
                                                                <Reply className="w-3.5 h-3.5" />
                                                            </button>
                                                            {canDelete && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDeleteMessage(msg.id)}
                                                                    className="p-1.5 rounded-lg bg-white/80 dark:bg-slate-800 text-rose-500 border border-gray-200/60 dark:border-white/10 shadow-xs hover:scale-105 transition"
                                                                    title={isEn ? 'Retract / Delete' : 'Tarik / Hapus Pesan'}
                                                                >
                                                                    <Trash2 className="w-3.5 h-3.5" />
                                                                </button>
                                                            )}
                                                        </div>
                                                    )}

                                                    <div
                                                        className={`max-w-[78%] md:max-w-[65%] rounded-2xl px-3.5 py-2 text-sm shadow-sm relative ${
                                                            isMe
                                                                ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white rounded-br-sm shadow-blue-500/15'
                                                                : 'bg-white/90 dark:bg-slate-800/90 border border-gray-200/70 dark:border-white/10 text-gray-900 dark:text-slate-100 rounded-bl-sm'
                                                        }`}
                                                    >
                                                        {showSenderHeader && (
                                                            <div
                                                                className={`text-xs font-bold mb-0.5 flex items-center gap-1.5 ${getSenderColor(
                                                                    msg.senderId
                                                                )}`}
                                                            >
                                                                <span>
                                                                    {msg.sender?.fullName || msg.sender?.username}
                                                                </span>
                                                                <span className="text-xs font-medium opacity-75 capitalize">
                                                                    •{' '}
                                                                    {msg.sender?.isTechnician
                                                                        ? 'Teknisi'
                                                                        : msg.sender?.role}
                                                                </span>
                                                            </div>
                                                        )}

                                                        {msg.replyTo && (
                                                            <div
                                                                className={`mb-1.5 pl-2.5 pr-2 py-1 rounded-lg border-l-4 text-xs ${
                                                                    isMe
                                                                        ? 'bg-white/15 border-blue-200 text-white'
                                                                        : 'bg-gray-100/80 dark:bg-slate-900/60 border-blue-500 text-gray-700 dark:text-slate-300'
                                                                }`}
                                                            >
                                                                <p
                                                                    className={`font-bold truncate ${
                                                                        isMe
                                                                            ? 'text-blue-100'
                                                                            : 'text-blue-600 dark:text-blue-400'
                                                                    }`}
                                                                >
                                                                    {msg.replyTo.sender?.fullName ||
                                                                        msg.replyTo.sender?.username}
                                                                </p>
                                                                <p className="truncate opacity-90">
                                                                    {msg.replyTo.content ||
                                                                        (msg.replyTo.imageUrl ? '📷 Foto' : '')}
                                                                </p>
                                                            </div>
                                                        )}

                                                        {msg.imageUrl && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setPreviewImage(msg.imageUrl)}
                                                                className="block mb-1.5 overflow-hidden rounded-xl border border-black/10 dark:border-white/10"
                                                            >
                                                                <img loading="lazy" decoding="async"
                                                                    src={msg.imageUrl}
                                                                    alt="Lampiran Chat"
                                                                    className="max-w-full max-h-72 rounded-xl object-cover hover:scale-[1.01] transition-transform"
                                                                />
                                                            </button>
                                                        )}

                                                        {msg.content && (
                                                            <p className="whitespace-pre-wrap break-words leading-relaxed">
                                                                {msg.content}
                                                            </p>
                                                        )}

                                                        <div className="flex items-center justify-end gap-1.5 mt-1">
                                                            <span
                                                                className={`text-xs ${
                                                                    isMe
                                                                        ? 'text-blue-100/85'
                                                                        : 'text-gray-400 dark:text-slate-400'
                                                                }`}
                                                            >
                                                                {formatTime(msg.createdAt)}
                                                            </span>
                                                            {isMe &&
                                                                (String(msg.id).startsWith('tmp-') ? (
                                                                    <Clock
                                                                        className="w-3.5 h-3.5 text-amber-300"
                                                                        title={isEn ? 'Sending' : 'Mengirim'}
                                                                    />
                                                                ) : readByOther ? (
                                                                    <Eye
                                                                        className="w-3.5 h-3.5 text-emerald-300"
                                                                        title={isEn ? 'Read' : 'Dibaca'}
                                                                    />
                                                                ) : (
                                                                    <EyeOff
                                                                        className="w-3.5 h-3.5 text-orange-300"
                                                                        title={isEn ? 'Sent (unread)' : 'Terkirim (belum dilihat)'}
                                                                    />
                                                                ))}
                                                        </div>
                                                    </div>

                                                    {!isMe && (
                                                        <div className="opacity-0 group-hover:opacity-100 transition flex items-center gap-1 mb-1">
                                                            <button
                                                                type="button"
                                                                onClick={() => setReplyingTo(msg)}
                                                                className="p-1.5 rounded-lg bg-white/80 dark:bg-slate-800 text-gray-600 dark:text-slate-300 border border-gray-200/60 dark:border-white/10 shadow-xs hover:scale-105 transition"
                                                                title={isEn ? 'Reply' : 'Balas'}
                                                            >
                                                                <Reply className="w-3.5 h-3.5" />
                                                            </button>
                                                            {canDelete && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDeleteMessage(msg.id)}
                                                                    className="p-1.5 rounded-lg bg-white/80 dark:bg-slate-800 text-rose-500 border border-gray-200/60 dark:border-white/10 shadow-xs hover:scale-105 transition"
                                                                    title={isEn ? 'Retract / Delete' : 'Tarik / Hapus Pesan'}
                                                                >
                                                                    <Trash2 className="w-3.5 h-3.5" />
                                                                </button>
                                                            )}
                                                        </div>
                                                    )}
                                                </motion.div>
                                            </div>
                                        );
                                    })
                                )}
                                <div ref={messagesEndRef} />
                            </div>

                            {/* Reply Preview Banner */}
                            <AnimatePresence>
                                {replyingTo && (
                                    <motion.div
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        exit={{ opacity: 0, height: 0 }}
                                        className="px-4 py-2.5 bg-blue-50/70 dark:bg-slate-800/80 border-t border-gray-200/70 dark:border-white/10 flex items-center justify-between gap-2"
                                    >
                                        <div className="flex-1 min-w-0 pl-3 border-l-4 border-blue-600">
                                            <p className="text-xs font-bold text-blue-600 dark:text-blue-400">
                                                {replyingTo.sender?.fullName || replyingTo.sender?.username}
                                            </p>
                                            <p className="text-xs text-gray-600 dark:text-slate-300 truncate">
                                                {replyingTo.content || (replyingTo.imageUrl ? '📷 Foto' : '')}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setReplyingTo(null)}
                                            className="p-1.5 rounded-lg hover:bg-gray-200/60 dark:hover:bg-slate-700"
                                        >
                                            <X className="w-4 h-4 text-gray-500" />
                                        </button>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            {/* Message Input Bar */}
                            <form
                                onSubmit={handleSend}
                                className="px-4 py-3 bg-white/50 dark:bg-slate-900/60 border-t border-gray-200/70 dark:border-white/10 flex items-center gap-2.5"
                            >
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/*"
                                    onChange={handleImageSelect}
                                    className="hidden"
                                />
                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={uploadingImage}
                                    title={isEn ? 'Send Photo' : 'Kirim Foto'}
                                    className="p-2.5 rounded-xl bg-gray-100/90 dark:bg-slate-800 hover:bg-gray-200/80 dark:hover:bg-slate-700 text-gray-600 dark:text-slate-300 border border-gray-200/70 dark:border-white/10 disabled:opacity-50 transition"
                                >
                                    {uploadingImage ? (
                                        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                                    ) : (
                                        <ImageIcon className="w-5 h-5" />
                                    )}
                                </button>
                                <input
                                    type="text"
                                    value={inputText}
                                    onChange={(e) => setInputText(e.target.value)}
                                    placeholder={isEn ? 'Write a message...' : 'Tulis pesan...'}
                                    className="flex-1 px-4 py-2.5 rounded-xl bg-white/90 dark:bg-slate-800/90 border border-gray-200/70 dark:border-white/10 text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition"
                                />
                                <button
                                    type="submit"
                                    disabled={!inputText.trim() || sending}
                                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:opacity-95 disabled:opacity-40 text-white flex items-center justify-center gap-1.5 font-semibold text-sm transition shrink-0 shadow-md shadow-blue-500/25"
                                >
                                    {sending ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                        <Send className="w-4 h-4" />
                                    )}
                                </button>
                            </form>
                        </>
                    ) : (
                        <div className="flex-1 flex flex-col items-center justify-center text-gray-400 text-sm p-6 text-center">
                            <div className="w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center mb-3">
                                <MessageCircle className="w-8 h-8 text-blue-600 dark:text-blue-400" />
                            </div>
                            <p className="font-bold text-gray-800 dark:text-slate-100 text-base">
                                {isEn ? 'Internal Team Chat' : 'Komunikasi Tim Internal'}
                            </p>
                            <p className="text-xs text-gray-500 dark:text-slate-400 mt-1 max-w-xs">
                                {isEn
                                    ? 'Select a conversation or choose any contact to communicate across technicians, staff, and admins.'
                                    : 'Pilih percakapan atau tab Kontak di sebelah kiri untuk komunikasi lintas teknisi, staf, & admin.'}
                            </p>
                        </div>
                    )}
                </div>
            </div>

            {/* Room / Group Info Modal */}
            {showInfoModal && selectedRoom && (
                <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-gray-200 dark:border-white/10 rounded-2xl w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden shadow-2xl">
                        <div className="px-5 py-4 border-b border-gray-200/70 dark:border-white/10 flex items-center justify-between">
                            <h3 className="font-bold text-gray-900 dark:text-white">
                                {selectedRoom.isGroup
                                    ? isEn
                                        ? 'Group Details'
                                        : 'Detail Grup Tim'
                                    : isEn
                                    ? 'Contact Details'
                                    : 'Detail Kontak'}
                            </h3>
                            <button
                                onClick={() => setShowInfoModal(false)}
                                className="p-1.5 rounded-xl hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-500"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="p-5 text-center border-b border-gray-200/70 dark:border-white/10">
                            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center mx-auto mb-2.5 text-xl font-bold overflow-hidden shadow-md">
                                {selectedRoom.avatar ? (
                                    <img loading="lazy" decoding="async"
                                        src={selectedRoom.avatar}
                                        alt={selectedRoom.name}
                                        className="w-full h-full object-cover"
                                    />
                                ) : selectedRoom.isGroup ? (
                                    <Users className="w-8 h-8" />
                                ) : (
                                    selectedRoom.name.charAt(0).toUpperCase()
                                )}
                            </div>
                            <h4 className="font-bold text-base text-gray-900 dark:text-white">
                                {selectedRoom.name}
                            </h4>
                            <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5 capitalize">
                                {selectedRoom.isGroup
                                    ? `${selectedRoom.memberCount} ${
                                          isEn ? 'team members' : 'anggota tim internal'
                                      }`
                                    : selectedRoom.otherUser?.isTechnician
                                    ? 'Teknisi'
                                    : selectedRoom.otherUser?.role}
                            </p>
                        </div>
                        {selectedRoom.isGroup && (
                            <div className="flex-1 overflow-y-auto divide-y divide-gray-100 dark:divide-white/5">
                                {(selectedRoom.members || []).map((m) => {
                                    const isSelf = currentUser && m.id === currentUser.id;
                                    const badge = getRoleBadge(m.role, m.isTechnician);
                                    return (
                                        <div
                                            key={m.id}
                                            onClick={() => !isSelf && handleStartDM(m.id)}
                                            className={`px-4 py-3 flex items-center justify-between ${
                                                !isSelf
                                                    ? 'cursor-pointer hover:bg-blue-50/60 dark:hover:bg-slate-800/60 transition'
                                                    : ''
                                            }`}
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold text-xs overflow-hidden shrink-0">
                                                    {m.avatar ? (
                                                        <img loading="lazy" decoding="async"
                                                            src={m.avatar}
                                                            alt={m.username}
                                                            className="w-full h-full object-cover"
                                                        />
                                                    ) : (
                                                        (m.fullName || m.username || '?')
                                                            .charAt(0)
                                                            .toUpperCase()
                                                    )}
                                                </div>
                                                <div className="truncate">
                                                    <p className="text-sm font-semibold text-gray-900 dark:text-slate-100 truncate">
                                                        {m.fullName || m.username}{' '}
                                                        {isSelf ? (isEn ? '(You)' : '(Anda)') : ''}
                                                    </p>
                                                    <p className="text-xs text-gray-500">@{m.username}</p>
                                                </div>
                                            </div>
                                            <span
                                                className={`text-xs font-bold px-2.5 py-0.5 rounded-full border capitalize ${badge.cls}`}
                                            >
                                                {badge.label}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Fullscreen Image Lightbox */}
            {previewImage && (
                <div
                    onClick={() => setPreviewImage(null)}
                    className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs flex items-center justify-center p-4 modal-overlay"
                >
                    <button
                        onClick={() => setPreviewImage(null)}
                        className="absolute top-5 right-5 p-2.5 rounded-full bg-white/15 text-white hover:bg-white/25 transition"
                    >
                        <X className="w-6 h-6" />
                    </button>
                    <img loading="lazy" decoding="async"
                        src={previewImage}
                        alt="Preview"
                        className="max-w-full max-h-[90vh] rounded-2xl object-contain shadow-2xl"
                    />
                </div>
            )}
        </div>
    );
}
