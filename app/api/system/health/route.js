import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import { getSharedRouterCache } from '@/lib/mikrotik';
import { getConfig } from '@/lib/config';
import { readHealth } from '@/lib/health-state';
import { listBackups } from '@/lib/backup';
import { isWhatsAppConfigured } from '@/lib/whatsapp';
import { isDriveConfigured } from '@/lib/gdrive';
import { serverError } from '@/lib/http-errors';
import { ownerScopeId } from '@/lib/permissions';
import db from '@/lib/db';

export const dynamic = 'force-dynamic';

const ROUTER_STALE_MS = 90000; // > 4x jadwal pengambilan (20 dtk) = dianggap bermasalah

export async function GET(request) {
    const user = await getUserFromRequest(request);
    if (!user) return unauthorizedResponse();
    if (user?.role !== 'superadmin') {
        return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
    }

    try {
        const now = Date.now();
        const ownerId = ownerScopeId(user);
        const config = await getConfig();
        const conns = (config.connections || []).filter((c) => user.role === 'superadmin' || c.ownerId === ownerId);

        const routers = conns.map((c) => {
            const cache = getSharedRouterCache(c.id) || {};
            const lastOkAt = cache.lastOkAt || cache.activeTimestamp || null;
            const ok = Boolean(lastOkAt && now - lastOkAt < ROUTER_STALE_MS);
            return {
                name: c.name || c.host,
                ok,
                lastOkAt,
                lastError: ok ? null : (cache.lastError || 'Belum pernah terhubung'),
                activeSessions: Array.isArray(cache.active) ? cache.active.length : null,
                cpuLoad: cache.resource?.['cpu-load'] != null ? Number(cache.resource['cpu-load']) : null,
            };
        });

        let dbMs = null;
        let dbOk = false;
        try {
            const t = Date.now();
            await db.$queryRaw`SELECT 1`;
            dbMs = Date.now() - t;
            dbOk = true;
        } catch { /* dilaporkan sebagai gagal */ }

        const state = readHealth();
        const backups = user.role === 'manager' ? [] : await listBackups();
        const lastBackup = backups[0] || null;
        const backupFresh = Boolean(lastBackup && now - new Date(lastBackup.date).getTime() < 36 * 3600 * 1000);

        const firebase = fs.existsSync(path.join(process.cwd(), 'firebase-service-account.json'));

        return NextResponse.json({
            checkedAt: new Date(now).toISOString(),
            database: { ok: dbOk, latencyMs: dbMs },
            routers,
            backup: {
                ok: backupFresh,
                last: lastBackup ? { date: lastBackup.date, size: lastBackup.size } : null,
                drive: isDriveConfigured(),
                lastError: state.backup?.lastErrorAt > (state.backup?.lastOkAt || 0) ? state.backup.lastError : null,
            },
            whatsapp: {
                configured: isWhatsAppConfigured(),
                lastOkAt: state.whatsapp?.lastOkAt || null,
                lastErrorAt: state.whatsapp?.lastErrorAt || null,
                lastError: state.whatsapp?.lastError || null,
            },
            pushNotifications: { configured: firebase, lastErrorAt: state.push?.lastErrorAt || null, lastError: state.push?.lastError || null },
            usage: {
                lastOkAt: state.usage?.lastOkAt || null,
                lastDetail: state.usage?.lastDetail || null,
                lastErrorAt: state.usage?.lastErrorAt || null,
                lastError: state.usage?.lastError || null,
            },
            errorReporting: { configured: Boolean(process.env.SENTRY_DSN) },
            server: user.role === 'superadmin' || user.role === 'admin'
                ? { uptimeSec: Math.round(process.uptime()), memoryUsedPct: Math.round((1 - os.freemem() / os.totalmem()) * 100), loadAvg: os.loadavg()[0] }
                : null,
        });
    } catch (error) {
        return serverError(error);
    }
}
