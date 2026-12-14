'use client';
import { Info, Users, X } from 'lucide-react';



/** Dipisah dari app/chat/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function RoomInfoModal({ currentUser, handleStartDM, isEn, selectedRoom, setShowInfoModal, showInfoModal }) {
    return (
        <>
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
                                : selectedRoom.otherUser?.username}
                        </p>
                    </div>
                    {selectedRoom.isGroup && (
                        <div className="flex-1 overflow-y-auto divide-y divide-gray-100 dark:divide-white/5">
                            {(selectedRoom.members || []).map((m) => {
                                const isSelf = currentUser && m.id === currentUser.id;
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
                                                <p className="text-xs text-gray-500">{m.username}</p>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        )}
        </>
    );
}
