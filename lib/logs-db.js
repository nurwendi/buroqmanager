import db from './db';

// Log koneksi PPPoE dari router tidak lagi disinkronkan (diganti push notifikasi aplikasi).
// File ini hanya menyisakan pembersihan data lama.

export async function pruneOldRecords(retentionDays = 30) {
    try {
        const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
        const metricCutoffDate = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000); // 14 days for system metrics
        const notifCutoffDate = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000); // 60 days for notifications
        const radAcctCutoffDate = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000); // 180 days for closed RADIUS accounting sessions

        const [deletedLogs, deletedMetrics, deletedNotifs, deletedPostAuth, deletedRadAcct] = await Promise.all([
            db.log.deleteMany({
                where: { createdAt: { lt: cutoffDate } }
            }),
            db.systemMetric.deleteMany({
                where: { timestamp: { lt: metricCutoffDate } }
            }),
            db.notification.deleteMany({
                where: { createdAt: { lt: notifCutoffDate } }
            }),
            db.radPostAuth.deleteMany({
                where: { authdate: { lt: cutoffDate } }
            }),
            db.radAcct.deleteMany({
                where: {
                    acctstoptime: { not: null, lt: radAcctCutoffDate }
                }
            })
        ]);

        console.log(
            `[Maintenance] Pruned ${deletedLogs.count} old logs, ${deletedMetrics.count} metrics, ${deletedNotifs.count} notifications, ${deletedPostAuth.count} radpostauth, and ${deletedRadAcct.count} closed radacct sessions.`
        );
        return {
            logs: deletedLogs.count,
            metrics: deletedMetrics.count,
            notifications: deletedNotifs.count,
            radPostAuth: deletedPostAuth.count,
            radAcct: deletedRadAcct.count
        };
    } catch (error) {
        console.error('[Maintenance] Error pruning old records:', error);
        return null;
    }
}


