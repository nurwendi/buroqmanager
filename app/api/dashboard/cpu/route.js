import { NextResponse } from 'next/server';
import { getMikrotikClient } from '@/lib/mikrotik';
import { getUserFromRequest } from '@/lib/api-auth';
import { getConfig, getUserConnectionId } from '@/lib/config';
import db from '@/lib/db';

const MAX_HISTORY_DAYS = 3;
const SAMPLE_INTERVAL = 5 * 60 * 1000;

export async function GET(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });
        if (user.role === 'customer') {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }

        const config = await getConfig();
        const connectionId = getUserConnectionId(user, config);
        if (!connectionId && user.role !== 'superadmin') {
            return NextResponse.json({ current: 0, history: [] });
        }

        const metricType = connectionId ? `cpu:${connectionId}` : 'cpu';
        const client = await getMikrotikClient(connectionId);

        const resources = await client.write('/system/resource/print');
        const resource = resources[0] || {};
        const cpuLoad = parseInt(resource['cpu-load'] || 0);

        const lastMetric = await db.systemMetric.findFirst({
            where: { type: metricType },
            orderBy: { timestamp: 'desc' }
        });

        const shouldAddNew = !lastMetric || (Date.now() - lastMetric.timestamp.getTime()) >= SAMPLE_INTERVAL;

        if (shouldAddNew) {
            await db.systemMetric.create({
                data: {
                    type: metricType,
                    value: cpuLoad,
                    timestamp: new Date()
                }
            });

            const cutoff = new Date(Date.now() - (MAX_HISTORY_DAYS * 24 * 60 * 60 * 1000));
            await db.systemMetric.deleteMany({
                where: {
                    type: metricType,
                    timestamp: { lt: cutoff }
                }
            });
        }

        const history = await db.systemMetric.findMany({
            where: { type: metricType },
            orderBy: { timestamp: 'asc' }
        });

        return NextResponse.json({
            current: cpuLoad,
            history: history.map(h => ({
                time: new Date(h.timestamp).toLocaleString('id-ID', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit'
                }),
                cpuLoad: h.value,
                timestamp: h.timestamp.getTime(),
                date: new Date(h.timestamp).toLocaleString()
            }))
        });

    } catch (error) {
        console.error('CPU API error:', error);
        return NextResponse.json({
            error: 'Gagal memuat metrik CPU router',
            current: 0,
            history: []
        }, { status: 500 });
    }
}
