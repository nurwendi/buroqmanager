import { redirect } from 'next/navigation';

// Insentif kini menjadi bagian dari Laporan Keuangan (kinerja & insentif teknisi)
export default function CommissionsPage() {
    redirect('/reports/financial');
}
