import NotificationsCenter from '@/components/NotificationsCenter';

// Broadcast dipisah dari halaman Notifikasi; tampil di bagian Komunikasi (Chat · Tiket · Broadcast)
export default function BroadcastPage() {
    return <NotificationsCenter mode="broadcast" />;
}
