import db from '@/lib/db';
import { loadReceiptPublic } from '@/lib/receipt-verify';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Verifikasi Struk · Buroq', robots: { index: false } };

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const rp = (n) => `Rp ${(Number(n) || 0).toLocaleString('id-ID')}`;

export default async function VerifyPage({ params }) {
    const { token } = await params;
    const d = await loadReceiptPublic(db, token);
    const ok = d && d.paid;
    const tone = ok ? '#14774a' : d ? '#b26a00' : '#b42318';
    const bg = ok ? '#e7f6ee' : d ? '#fff4e0' : '#fdecec';
    const title = ok ? 'Struk asli · LUNAS' : d ? 'Struk asli · belum lunas' : 'Struk tidak dikenali';
    const rows = d ? [
        ['No. Invoice', d.invoiceNumber],
        ['Pelanggan', d.customerName || '-'],
        ['ID pelanggan', d.customerId || '-'],
        ['Periode', d.month !== undefined && d.year ? `${BULAN[d.month] || ''} ${d.year}` : '-'],
        ['Jumlah', rp(d.amount)],
        ['Tanggal bayar', d.date ? new Date(d.date).toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Jakarta' }) : '-'],
        ['Metode', String(d.method || '').toLowerCase() === 'cash' ? 'Tunai' : String(d.method || '-')],
    ] : [];
    return (
        <main style={{ minHeight: '100vh', background: '#0b0d10', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
            <div style={{ width: '100%', maxWidth: 420, background: '#fff', borderRadius: 16, overflow: 'hidden' }}>
                <div style={{ background: bg, color: tone, padding: '22px 20px', textAlign: 'center' }}>
                    <div style={{ fontSize: 40, lineHeight: 1 }}>{ok ? '✓' : d ? '!' : '✕'}</div>
                    <h1 style={{ margin: '8px 0 4px', fontSize: 20 }}>{title}</h1>
                    <p style={{ margin: 0, fontSize: 13, color: '#5b6b78' }}>
                        {d ? 'Data di bawah ini berasal langsung dari sistem Buroq. Cocokkan dengan struk yang Anda terima.' : 'Kode QR tidak sah atau struk telah diubah. Hubungi Buroq Sarana Informatika.'}
                    </p>
                </div>
                {d && (
                    <dl style={{ margin: 0, padding: '14px 20px 18px' }}>
                        {rows.map(([k, v]) => (
                            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', borderBottom: '1px solid #eef2f5', fontSize: 14 }}>
                                <dt style={{ color: '#5b6b78' }}>{k}</dt>
                                <dd style={{ margin: 0, color: '#0e2533', fontWeight: 600, textAlign: 'right' }}>{v}</dd>
                            </div>
                        ))}
                    </dl>
                )}
                <p style={{ margin: 0, padding: '0 20px 18px', fontSize: 12, color: '#8a98a5', textAlign: 'center' }}>Buroq Sarana Informatika · ASN-140390</p>
            </div>
        </main>
    );
}
