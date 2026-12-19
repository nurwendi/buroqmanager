import { redirect } from 'next/navigation';

// Fee kini menjadi bagian dari Laporan Keuangan (kinerja & fee teknisi)
export default function CommissionsPage() {
    redirect('/reports/financial');
}
