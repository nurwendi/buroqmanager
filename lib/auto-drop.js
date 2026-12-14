import { getMikrotikClient } from '@/lib/mikrotik';
import db from '@/lib/db';
import { getConfig } from '@/lib/config';

const ISOLATION_PROFILE_NAMES = ['DROP', 'ISOLIR', 'isolir', 'drop'];

export function isIsolationProfile(profileName) {
    if (!profileName) return false;
    const lower = String(profileName).toLowerCase();
    return lower === 'drop' || lower === 'isolir' || lower.includes('isolir');
}

export function resolveRouterIsolationProfile(profiles = []) {
    if (!Array.isArray(profiles) || profiles.length === 0) return 'DROP';
    for (const candidate of ISOLATION_PROFILE_NAMES) {
        const found = profiles.find(p => p.name === candidate);
        if (found) return found.name;
    }
    const fuzzy = profiles.find(p => isIsolationProfile(p.name));
    return fuzzy ? fuzzy.name : 'DROP';
}

/**
 * Main function to check and drop users
 * Supports both automatic (daily) and manual execution across all routers owned by each admin.
 *
 * @param {Object} options
 * @param {boolean} [options.manual=false] - If true, ignores date checks (unless targetDate provided)
 * @param {string} [options.specificUserId] - If provided, only run for this admin ID
 * @param {number} [options.targetDate] - Optional override for "today's date"
 */
export async function checkAndDropUsers({ manual = false, specificUserId = null, targetDate = null } = {}) {
    try {
        const today = new Date();
        const currentDay = targetDate || today.getDate();
        const currentMonth = today.getMonth(); // 0-11
        const currentYear = today.getFullYear();

        // 1. Find eligible admins
        const whereClause = {};

        if (!manual) {
            whereClause.isAutoIsolationEnabled = true;
        }

        // If not manual run, strict date check
        if (!manual && !specificUserId) {
            whereClause.autoIsolationDate = currentDay;
        }

        // Use specific admin if requested
        if (specificUserId) {
            whereClause.id = specificUserId;
        } else if (manual) {
            whereClause.isAutoIsolationEnabled = true;
        }

        const admins = await db.user.findMany({
            where: whereClause
        });

        if (admins.length === 0) {
            return {
                success: true,
                message: 'Tidak ada jadwal auto-isolir yang aktif untuk tanggal ini.',
                date: currentDay,
                droppedUsers: [],
                report: []
            };
        }

        const report = [];
        const allDroppedUsers = [];
        const config = await getConfig();

        // 2. Process each Admin
        for (const admin of admins) {
            try {
                // Skip if manual=false and date doesn't match (double check for safety)
                if (!manual && !specificUserId && admin.autoIsolationDate !== currentDay) {
                    continue;
                }

                // Get ALL MikroTik connections for this Admin
                let targetConnections = [];
                if (admin.role === 'admin') {
                    targetConnections = (config.connections || []).filter(c => c.ownerId === admin.id);
                } else if (admin.role === 'superadmin') {
                    if (config.activeConnectionId) {
                        const active = (config.connections || []).find(c => c.id === config.activeConnectionId);
                        if (active) targetConnections = [active];
                    }
                    if (targetConnections.length === 0 && config.connections?.length > 0) {
                        targetConnections = config.connections;
                    }
                }

                if (targetConnections.length === 0) {
                    report.push({ admin: admin.username, error: 'Tidak ada koneksi router MikroTik yang ditemukan' });
                    continue;
                }

                // 3. Find Unpaid Customers for this Admin
                const customers = await db.customer.findMany({
                    where: { ownerId: admin.id },
                    select: { username: true }
                });

                const [paidPayments, pendingInvoices] = await Promise.all([
                    db.payment.findMany({
                        where: {
                            ownerId: admin.id,
                            month: currentMonth,
                            year: currentYear,
                            // Tagihan yang DITUNDA (sudah konfirmasi ke petugas) diperlakukan seperti lunas untuk isolir
                            status: { in: ['completed', 'paid', 'postponed'] }
                        },
                        select: { username: true }
                    }),
                    db.payment.findMany({
                        where: {
                            ownerId: admin.id,
                            month: currentMonth,
                            year: currentYear,
                            status: 'pending'
                        },
                        select: { username: true }
                    })
                ]);

                const paidUsernames = new Set(paidPayments.map(p => p.username));
                const pendingUsernames = new Set(pendingInvoices.map(p => p.username));
                const unpaidCustomers = customers.filter(
                    c => pendingUsernames.has(c.username) || !paidUsernames.has(c.username)
                );
                const unpaidUsernames = unpaidCustomers.map(c => c.username);

                if (unpaidUsernames.length === 0) {
                    report.push({ admin: admin.username, message: 'Semua pelanggan sudah lunas', count: 0 });
                    continue;
                }

                const actions = [];
                const logsToCreate = [];
                const useDisableIsolation = admin.isolationType === 'disable';
                const ISOLATION_BATCH_SIZE = 15;

                // 4. Loop through every router belonging to this Admin
                for (const conn of targetConnections) {
                    try {
                        const client = await getMikrotikClient(conn.id);
                        const [allSecrets, allActiveConns, allProfiles] = await Promise.all([
                            client.write('/ppp/secret/print'),
                            client.write('/ppp/active/print'),
                            client.write('/ppp/profile/print').catch(() => [])
                        ]);

                        const dropProfileName = resolveRouterIsolationProfile(allProfiles);

                        const secretMap = new Map();
                        if (Array.isArray(allSecrets)) {
                            for (const s of allSecrets) {
                                if (s.name) secretMap.set(s.name, s);
                            }
                        }

                        const activeMap = new Map();
                        if (Array.isArray(allActiveConns)) {
                            for (const a of allActiveConns) {
                                if (!a.name) continue;
                                if (!activeMap.has(a.name)) activeMap.set(a.name, []);
                                activeMap.get(a.name).push(a);
                            }
                        }

                        // Filter unpaid usernames that exist on this specific router
                        const routerUnpaid = unpaidUsernames.filter(u => secretMap.has(u));

                        for (let i = 0; i < routerUnpaid.length; i += ISOLATION_BATCH_SIZE) {
                            const batch = routerUnpaid.slice(i, i + ISOLATION_BATCH_SIZE);
                            await Promise.allSettled(batch.map(async (username) => {
                                try {
                                    const secret = secretMap.get(username);
                                    if (!secret) return;

                                    const existingComment = secret.comment || '';
                                    const updatedComment = (!existingComment.includes('OLD:') && secret.profile && !isIsolationProfile(secret.profile))
                                        ? `${existingComment} OLD:${secret.profile}`.trim()
                                        : existingComment;

                                    let didIsolate = false;

                                    if (useDisableIsolation) {
                                        if (secret.disabled !== 'true' && secret.disabled !== true) {
                                            const setParams = [
                                                `=.id=${secret['.id']}`,
                                                '=disabled=yes'
                                            ];
                                            if (updatedComment !== existingComment) {
                                                setParams.push(`=comment=${updatedComment}`);
                                            }
                                            await client.write('/ppp/secret/set', setParams);
                                            didIsolate = true;
                                        }
                                    } else {
                                        // Profile-based isolation (DROP / ISOLIR)
                                        if (!isIsolationProfile(secret.profile)) {
                                            await client.write('/ppp/secret/set', [
                                                `=.id=${secret['.id']}`,
                                                `=profile=${dropProfileName}`,
                                                `=comment=${updatedComment}`
                                            ]);
                                            didIsolate = true;
                                        }
                                    }

                                    if (didIsolate) {
                                        // Kill active connection so new state takes effect immediately
                                        const activeConns = activeMap.get(username) || [];
                                        for (const active of activeConns) {
                                            await client.write('/ppp/active/remove', [`=.id=${active['.id']}`]);
                                        }

                                        actions.push(username);
                                        allDroppedUsers.push(username);

                                        logsToCreate.push({
                                            message: useDisableIsolation
                                                ? `Auto-Isolir pelanggan ${username} di router ${conn.name} (Secret dinonaktifkan).`
                                                : `Auto-Isolir pelanggan ${username} di router ${conn.name} (Profil diubah ke ${dropProfileName}).`,
                                            username: username,
                                            status: 'warning',
                                            ownerId: admin.id,
                                            mikrotikId: `auto-${conn.id}`
                                        });
                                    }
                                } catch (err) {
                                    console.error(`Failed to isolate ${username} on router ${conn.name}:`, err.message);
                                }
                            }));
                        }
                    } catch (routerErr) {
                        console.error(`Router ${conn.name} connection error during auto-drop:`, routerErr.message);
                    }
                }

                if (actions.length > 0) {
                    globalThis._routerCache?.clear();
                }

                if (logsToCreate.length > 0) {
                    await db.log.createMany({ data: logsToCreate });
                }

                report.push({
                    admin: admin.username,
                    isolatedCount: actions.length,
                    users: actions
                });

            } catch (err) {
                console.error(`Error processing admin ${admin.username}:`, err);
                report.push({ admin: admin.username, error: err.message });
            }
        }

        return {
            success: true,
            date: currentDay,
            message: allDroppedUsers.length > 0
                ? `Berhasil mengisolir ${allDroppedUsers.length} pelanggan.`
                : 'Pemeriksaan selesai, tidak ada pelanggan baru yang perlu diisolir.',
            droppedUsers: allDroppedUsers,
            report
        };

    } catch (error) {
        console.error('Auto-Drop Logic Error:', error);
        return {
            success: false,
            error: error.message
        };
    }
}
