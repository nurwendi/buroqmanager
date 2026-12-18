import { NextResponse } from 'next/server';
import { getUserFromRequest } from '@/lib/api-auth';
import { getMikrotikClient, getSharedRouterCache } from '@/lib/mikrotik';
import { getMonthlyUsage } from '@/lib/usage-tracker';
import db from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(request) {
    try {
        const decoded = await getUserFromRequest(request);
        if (!decoded) return NextResponse.json({ error: 'Sesi Anda berakhir. Silakan login kembali.' }, { status: 401 });

        let username = decoded.username;
        const isUserAdmin = ['admin', 'superadmin', 'manager', 'editor', 'partner', 'staff', 'agent', 'technician'].includes(decoded.role);
        // Batasi ke pemilik (tenant) yang benar: admin = dirinya sendiri, staf = admin pemiliknya, superadmin = semua.
        // Sebelumnya admin tidak dibatasi, sehingga ID pelanggan yang sama milik admin lain bisa terambil -> ditolak,
        // dan aplikasi menampilkan "Lunas", offline, dan 0 B.
        let targetOwnerId = decoded.role === 'superadmin' ? null : (decoded.role === 'customer' ? decoded.ownerId : (decoded.role === 'admin' ? decoded.id : decoded.ownerId));
        let asCustomer = null;

        const { searchParams } = new URL(request.url);
        const searchId = searchParams.get('customerId');

        if (searchId) {
            if (!isUserAdmin && searchId !== decoded.username && searchId !== decoded.pppoeUsername && searchId !== decoded.id) {
                return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
            }
            const scope = targetOwnerId ? { ownerId: targetOwnerId } : {};
            const include = { profile: { select: { name: true, price: true } } };
            // Utamakan username persis, lalu ID pelanggan, lalu username tanpa beda huruf besar/kecil
            const customer =
                (await db.customer.findFirst({ where: { username: searchId, ...scope }, include })) ||
                (await db.customer.findFirst({ where: { customerId: searchId, ...scope }, include })) ||
                (await db.customer.findFirst({ where: { username: { equals: searchId, mode: 'insensitive' }, ...scope }, include }));
            if (customer) {
                if (decoded.role === 'admin' && customer.ownerId !== decoded.id) {
                    return NextResponse.json({ error: 'Pelanggan ini bukan pelanggan Anda.' }, { status: 403 });
                }
                asCustomer = customer;
                username = customer.username;
                targetOwnerId = customer.ownerId;
            } else {
                return NextResponse.json({ error: 'ID pelanggan tidak ditemukan.' }, { status: 404 });
            }
        } else {
            if (!isUserAdmin && decoded.role !== 'customer') {
                return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
            }
            const found = await db.customer.findFirst({
                where: {
                    OR: [
                        { customerId: username },
                        { username: username }
                    ],
                    ...(targetOwnerId ? { ownerId: targetOwnerId } : {})
                },
                include: { profile: { select: { name: true, price: true } } }
            });

            if (found) {
                asCustomer = found;
                username = found.username;
                targetOwnerId = found.ownerId;
            } else if (decoded.role === 'customer') {
                return NextResponse.json({ error: 'Data pelanggan tidak ditemukan. Silakan hubungi layanan pelanggan.' }, { status: 404 });
            }
        }

        // Get correct Mikrotik Connections
        const { getConfig } = await import('@/lib/config');
        const config = await getConfig();

        const ownerConnections = (config.connections || []).filter(
            c => c.ownerId === targetOwnerId || (decoded.role === 'superadmin' && !targetOwnerId)
        );

        const connectionsToScan = ownerConnections.length > 0
            ? ownerConnections
            : (config.activeConnectionId
                ? (config.connections || []).filter(c => c.id === config.activeConnectionId)
                : (config.connections || []));

        // 1. Get Session Status (Mikrotik) — check shared active cache first, then targeted query in parallel
        let session = {
            id: null,
            uptime: '-',
            active: false,
            routerId: null
        };

        const lowerUser = (username || '').toLowerCase();

        // Fast-path: check shared router cache across all candidate routers first (0ms network delay!)
        for (const conn of connectionsToScan) {
            const cached = getSharedRouterCache(conn.id);
            const activeList = cached?.active || cached?.activeEnriched;
            if (Array.isArray(activeList)) {
                const matched = activeList.find(a => a.name && a.name.toLowerCase() === lowerUser);
                if (matched) {
                    session.id = matched['.id'];
                    session.uptime = matched.uptime;
                    session.active = true;
                    session.routerId = conn.id;
                    session.ipAddress = matched.address;
                    break;
                }
            }
        }

        // If found in cache, optionally fetch live traffic only from that 1 matched router;
        // otherwise query candidate routers in parallel (deduplicated by host:port)
        if (session.active && session.routerId) {
            try {
                const client = await getMikrotikClient(session.routerId);
                const [freshActive, traffic] = await Promise.all([
                    client.write('/ppp/active/print', [`?name=${username}`]).catch(() => null),
                    client.write('/interface/monitor-traffic', [
                        `=interface=<pppoe-${username}>`,
                        '=once='
                    ]).catch(() => null)
                ]);
                if (freshActive?.[0]) {
                    session.id = freshActive[0]['.id'];
                    session.uptime = freshActive[0].uptime;
                    session.ipAddress = freshActive[0].address;
                }
                if (traffic?.[0]) {
                    session.currentSpeed = {
                        tx: traffic[0]['tx-bits-per-second'] || '0',
                        rx: traffic[0]['rx-bits-per-second'] || '0'
                    };
                }
            } catch {}
        } else if (connectionsToScan.length > 0 && connectionsToScan.every((c) => {
            const cached = getSharedRouterCache(c.id);
            return Array.isArray(cached?.active) && Date.now() - (cached.activeTimestamp || 0) < 60000;
        })) {
            // Cache semua router masih segar (diisi penjadwal) dan pelanggan tidak ada di sesi aktif:
            // berarti offline — tidak perlu bertanya ke router satu per satu.
        } else {
            const seenHp = new Set();
            const uniqueConns = connectionsToScan.filter(c => {
                const hp = `${c.host}:${c.port || 8728}`;
                if (seenHp.has(hp)) return false;
                seenHp.add(hp);
                return true;
            });

            const results = await Promise.all(uniqueConns.map(async (conn) => {
                try {
                    const client = await getMikrotikClient(conn.id);
                    const activeConnections = await client.write('/ppp/active/print', [`?name=${username}`]);
                    if (activeConnections?.[0]) {
                        return { conn, active: activeConnections[0] };
                    }
                } catch {}
                return null;
            }));

            const found = results.find(Boolean);
            if (found) {
                const { conn, active } = found;
                session.id = active['.id'];
                session.uptime = active.uptime;
                session.active = true;
                session.routerId = conn.id;
                session.ipAddress = active.address;

                try {
                    const client = await getMikrotikClient(conn.id);
                    const traffic = await client.write('/interface/monitor-traffic', [
                        `=interface=<pppoe-${active.name || username}>`,
                        '=once='
                    ]);
                    if (traffic?.[0]) {
                        session.currentSpeed = {
                            tx: traffic[0]['tx-bits-per-second'] || '0',
                            rx: traffic[0]['rx-bits-per-second'] || '0'
                        };
                    }
                } catch {}
            }
        }

        // 2. Fetch Monthly Usage, Billing Payments, and Latest Notification in parallel
        const paymentWhere = {
            username,
            ...(targetOwnerId ? { ownerId: targetOwnerId } : {})
        };

        const [usageVals, payments, latestRecipient, acsDevice] = await Promise.all([
            getMonthlyUsage(username).catch(() => ({ tx: 0, rx: 0 })),
            db.payment.findMany({
                where: paymentWhere,
                orderBy: { date: 'desc' },
                take: 24
            }).catch(() => []),
            asCustomer
                ? db.notificationRecipient.findFirst({
                    where: {
                        OR: [
                            { customerId: asCustomer.id },
                            { userId: asCustomer.id }
                        ]
                    },
                    orderBy: { notification: { createdAt: 'desc' } },
                    include: { notification: { select: { message: true, createdAt: true } } }
                }).catch(() => null)
                : Promise.resolve(null),
            db.acsDevice.findFirst({
                where: {
                    OR: [
                        { pppoeUsername: { equals: username, mode: 'insensitive' } },
                        { pppoeUsername: { startsWith: `${username}@`, mode: 'insensitive' } },
                        ...(session.ipAddress ? [{ externalIp: session.ipAddress }] : [])
                    ]
                },
                select: {
                    id: true,
                    serialNumber: true,
                    model: true,
                    manufacturer: true,
                    ssid: true,
                    rxPower: true,
                    temperature: true,
                    externalIp: true,
                    pppoeUsername: true,
                    lastInform: true
                }
            }).catch(() => null)
        ]);

        const usage = {
            download: usageVals.tx || 0,
            upload: usageVals.rx || 0
        };

        // 3. Process Billing Status
        const now = new Date();
        const dFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', year: 'numeric', month: 'numeric' });
        const parts = dFmt.formatToParts(now);
        const currentMonthId = parseInt(parts.find(p => p.type === 'month')?.value || '1') - 1;
        const currentYearId = parseInt(parts.find(p => p.type === 'year')?.value || '2026');

        let billing = {
            status: 'paid',
            amount: 0,
            invoice: '-',
            month: currentMonthId,
            year: currentYearId
        };

        // Tagihan ditunda tetap utang: ikut dijumlah & bisa dibayar, tapi tidak menyebabkan isolir
        const unpaidInvoices = payments.filter(p => ['pending', 'unpaid', 'failed', 'challenge', 'postponed'].includes(p.status));

        if (unpaidInvoices.length > 0) {
            const totalUnpaid = unpaidInvoices.reduce((sum, inv) => sum + (parseFloat(inv.amount) || 0), 0);
            billing.status = 'unpaid';
            billing.amount = totalUnpaid;
            billing.invoice = unpaidInvoices.length === 1 ? unpaidInvoices[0].invoiceNumber : `${unpaidInvoices.length} Pending Invoices`;
            // Tagihan per periode tidak digabung: bayar dari tagihan PALING LAMA dulu (payments diurutkan terbaru -> terlama)
            billing.firstPendingInvoiceNumber = unpaidInvoices[unpaidInvoices.length - 1]?.invoiceNumber || null;
            const latestUnpaid = unpaidInvoices[0];
            if (latestUnpaid.month !== null && latestUnpaid.month !== undefined) {
                billing.month = latestUnpaid.month;
            }
            if (latestUnpaid.year !== null && latestUnpaid.year !== undefined) {
                billing.year = latestUnpaid.year;
            }
        } else if (payments.length > 0) {
            const latest = payments[0];
            billing.invoice = latest.invoiceNumber;
            billing.firstPendingInvoiceNumber = null;
            if (latest.month !== null && latest.month !== undefined) {
                billing.month = latest.month;
            }
            if (latest.year !== null && latest.year !== undefined) {
                billing.year = latest.year;
            }
        }

        // 4. Assemble Customer Details from already-fetched asCustomer
        const name = asCustomer?.name || username;
        const avatar = asCustomer?.avatar || '';
        const address = asCustomer?.address || '-';
        // Kontak bantuan untuk pelanggan: teknisi yang ditugaskan, jika tidak ada -> admin pemilik
        let support = null;
        try {
            const pick = async (id) => (id ? db.user.findUnique({ where: { id }, select: { fullName: true, username: true, phone: true } }) : null);
            const tech = await pick(asCustomer?.technicianId);
            const owner = tech?.phone ? null : await pick(asCustomer?.ownerId);
            const who = tech?.phone ? tech : owner?.phone ? owner : null;
            if (who) support = { name: who.fullName || who.username, phone: who.phone, role: tech?.phone ? 'technician' : 'admin' };
        } catch { /* kontak bersifat tambahan */ }

        const profileName = asCustomer?.profile?.name || '-';
        const profilePrice = asCustomer?.profile?.price || 0;
        const latestNotification = latestRecipient?.notification?.message || 'Belum ada notifikasi baru.';

        // Ringkasan tagihan per pelanggan (semua periode)
        try {
            const { getCustomerBillingSummary } = await import('@/lib/billing-summary');
            billing.summary = await getCustomerBillingSummary(username, targetOwnerId || null);
            // Status diambil dari SELURUH tagihan, bukan hanya 24 catatan terbaru
            // (tunggakan lama bisa terlewat sehingga pelanggan terlihat "Lunas").
            const out = billing.summary?.outstandingInvoices || [];
            if (out.length > 0) {
                billing.status = 'unpaid';
                billing.amount = billing.summary.totalOutstanding;
                billing.invoice = out.length === 1 ? out[0].invoiceNumber : `${out.length} tagihan belum lunas`;
                billing.firstPendingInvoiceNumber = out[0].invoiceNumber;
                billing.month = out[out.length - 1].month;
                billing.year = out[out.length - 1].year;
            } else {
                billing.status = 'paid';
                billing.amount = 0;
            }
        } catch (sumErr) {
            console.warn('[Customer Stats] Billing summary error:', sumErr.message);
        }

        return NextResponse.json({
            name,
            avatar,
            usage,
            billing,
            session,
            address,
            phone: asCustomer?.phone || null,
            coordinates: asCustomer?.coordinates || null,
            profileName,
            profilePrice,
            support,
            latestNotification,
            customerId: asCustomer?.customerId || decoded.username,
            pppoeUsername: username,
            device: acsDevice ? {
                _id: acsDevice.id,
                id: acsDevice.id,
                serial: acsDevice.serialNumber || '-',
                model: acsDevice.model || 'Unknown',
                manufacturer: acsDevice.manufacturer || '-',
                ssid: acsDevice.ssid || '-',
                rx_power: acsDevice.rxPower || '-',
                temp: acsDevice.temperature || '-',
                ip: acsDevice.externalIp || session.ipAddress || '-',
                pppoe_user: acsDevice.pppoeUsername || username || '-',
                lastInform: acsDevice.lastInform
            } : null
        });

    } catch (error) {
        console.error('Error getting customer stats', error);
        return NextResponse.json({ error: 'Terjadi kesalahan di server. Coba lagi beberapa saat.' }, { status: 500 });
    }
}
