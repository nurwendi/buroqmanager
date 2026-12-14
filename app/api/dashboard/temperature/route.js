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
            return NextResponse.json({ current: null, sensorName: null, history: [] });
        }

        const metricType = connectionId ? `temperature:${connectionId}` : 'temperature';
        const client = await getMikrotikClient(connectionId);
        let temperature = null;
        let sensorName = null;

        try {
            const health = await client.write('/system/health/print');
            const tempItem = health.find(h =>
                h.name === 'temperature' ||
                h.name === 'cpu-temperature' ||
                h.name === 'board-temperature' ||
                h.name === 'board-temperature1'
            );

            if (tempItem) {
                temperature = parseInt(tempItem.value);
                sensorName = tempItem.name;
            }
        } catch {
            // No sensor
        }

        if (temperature !== null) {
            const lastMetric = await db.systemMetric.findFirst({
                where: { type: metricType },
                orderBy: { timestamp: 'desc' }
            });

            const shouldAddNew = !lastMetric || (Date.now() - lastMetric.timestamp.getTime()) >= SAMPLE_INTERVAL;

            if (shouldAddNew) {
                await db.systemMetric.create({
                    data: {
                        type: metricType,
                        value: temperature,
                        metadata: sensorName,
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
                current: temperature,
                sensorName,
                history: history.map(h => ({
                    time: new Date(h.timestamp).toLocaleString('id-ID', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit'
                    }),
                    temperature: h.value,
                    timestamp: h.timestamp.getTime(),
                    date: new Date(h.timestamp).toLocaleString()
                }))
            });
        }

        return NextResponse.json({
            current: null,
            sensorName: null,
            history: [],
            message: 'Temperature sensor not available on this device'
        });

    } catch (error) {
        console.error('Temperature API error:', error);
        return NextResponse.json({
            error: 'Gagal memuat suhu perangkat',
            current: null,
            history: []
        }, { status: 500 });
    }
}
