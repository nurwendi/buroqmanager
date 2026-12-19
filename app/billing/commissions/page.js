import { redirect } from 'next/navigation';

// Komisi kini menjadi bagian dari Laporan Keuangan (kinerja & komisi teknisi)
export default function CommissionsPage() {
    redirect('/reports/financial');
}
