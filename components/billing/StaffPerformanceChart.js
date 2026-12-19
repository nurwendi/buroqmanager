'use client';

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

/**
 * Grafik kinerja tahunan staf (pendapatan vs insentif).
 * Dipisah dari halaman agar pustaka grafik (recharts) hanya dimuat saat grafik ditampilkan.
 * Warna mengikuti token tema (var(--chart-*)).
 */
export default function StaffPerformanceChart({ data, formatCurrency, labels }) {
    return (
        <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} dy={10} />
                <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                    tickFormatter={(value) => `Rp${(value / 1000).toFixed(0)}k`}
                />
                <Tooltip
                    formatter={(value) => formatCurrency(value)}
                    contentStyle={{ borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--popover)', color: 'var(--popover-foreground)' }}
                />
                <Legend />
                <Bar dataKey="revenue" name={labels.revenue} fill="var(--chart-1)" radius={[4, 4, 0, 0]} barSize={20} />
                <Bar dataKey="commission" name={labels.commission} fill="var(--chart-2)" radius={[4, 4, 0, 0]} barSize={20} />
            </BarChart>
        </ResponsiveContainer>
    );
}
