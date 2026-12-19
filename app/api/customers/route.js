import { NextResponse } from 'next/server';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';
import db from '@/lib/db';
import { generateCustomerId } from '@/lib/customer-utils';
import { generateActivationCode, ACTIVATION_CODE_TTL_MS } from '@/lib/activation-code';
import { isFieldStaff, isLimitedStaff } from '@/lib/permissions';

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const isLite = searchParams.get('lite') === 'true';
        const search = (searchParams.get('search') || '').trim();
        const limitParam = searchParams.get('limit');
        const parsedLimit = limitParam && !isNaN(parseInt(limitParam, 10)) ? parseInt(limitParam, 10) : null;
        const limit = parsedLimit && parsedLimit > 0 ? Math.min(parsedLimit, 5000) : null;
        const user = await getUserFromRequest(request);

        if (!user) {
            return unauthorizedResponse();
        }
        if (user.role === 'customer') {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }

        let where = {};

        if (user.role === 'admin') {
            where.ownerId = user.id;
        } else if (user.role === 'superadmin') {
            // Global view for superadmin
        } else if (isLimitedStaff(user)) {
            where.OR = [
                { agentId: user.id },
                { technicianId: user.id }
            ];
            where.ownerId = user.ownerId || 'unassigned_tenant';
        } else if (user.role === 'manager') {
            where.ownerId = user.ownerId || 'unassigned_tenant';
        } else {
            return NextResponse.json({ error: 'Anda tidak punya izin untuk melakukan ini.' }, { status: 403 });
        }

        if (search) {
            const searchFilter = {
                OR: [
                    { username: { contains: search, mode: 'insensitive' } },
                    { name: { contains: search, mode: 'insensitive' } },
                    { customerId: { contains: search, mode: 'insensitive' } },
                    { phone: { contains: search, mode: 'insensitive' } }
                ]
            };
            where = Object.keys(where).length > 0 ? { AND: [where, searchFilter] } : searchFilter;
        }

        const queryOptions = { where };
        if (limit) {
            queryOptions.take = limit;
        }

        if (isLite) {
            queryOptions.select = {
                username: true,
                name: true,
                customerId: true,
                phone: true,
                address: true,
                avatar: true,
                email: true,
                identityNumber: true,
                agentId: true,
                technicianId: true,
                ownerId: true,
                profileId: true,
                profile: {
                    select: {
                        name: true,
                        price: true
                    }
                },
                id: true
            };
        } else {
            queryOptions.include = {
                agent: { select: { username: true, id: true } },
                technician: { select: { username: true, id: true } }
            };
        }

        const customersList = await db.customer.findMany(queryOptions);

        // Hitung tagihan belum lunas (termasuk postponed) per pelanggan dalam 1 query agregasi cepat
        const usernames = customersList.map(c => c.username).filter(Boolean);
        let unpaidByKey = new Map();
        if (usernames.length > 0) {
            const unpaidWhere = {
                status: { in: ['pending', 'unpaid', 'failed', 'challenge', 'postponed'] },
                username: { in: usernames },
                ...(where.ownerId && typeof where.ownerId === 'string' ? { ownerId: where.ownerId } : {})
            };
            const groupedUnpaid = await db.payment.groupBy({
                by: ['username', 'ownerId'],
                where: unpaidWhere,
                _count: { _all: true },
                _sum: { amount: true }
            }).catch(() => []);
            for (const g of groupedUnpaid) {
                const key = `${g.ownerId || ''}:${g.username}`;
                unpaidByKey.set(key, {
                    unpaidCount: g._count?._all || 0,
                    unpaidAmount: Number(g._sum?.amount || 0)
                });
            }
        }

        // Sinyal ONT dari ACS (dicocokkan lewat username PPPoE, tanpa memperhatikan huruf besar/kecil & @domain)
        const signalByUser = new Map();
        if (usernames.length > 0) {
            const devices = await db.acsDevice.findMany({
                where: { pppoeUsername: { not: '-' } },
                select: { pppoeUsername: true, rxPower: true, lastInform: true },
            }).catch(() => []);
            for (const d of devices) {
                const key = String(d.pppoeUsername || '').split('@')[0].trim().toLowerCase();
                if (!key) continue;
                const prev = signalByUser.get(key);
                if (!prev || new Date(d.lastInform) > new Date(prev.lastInform)) signalByUser.set(key, d);
            }
        }

        // Pemakaian data bulan ini (sumber sama dengan halaman PPPoE di web)
        let usageLower = new Map();
        try {
            const { getAllMonthlyUsage } = await import('@/lib/usage-tracker');
            const all = await getAllMonthlyUsage();
            const month = new Date().toISOString().slice(0, 7);
            for (const [k, v] of Object.entries(all || {})) {
                if (v && v.month === month) usageLower.set(k.toLowerCase(), v);
            }
        } catch (e) {
            console.warn('[GET /api/customers] usage error:', e.message);
        }

        const customers = customersList.reduce((acc, curr) => {
            const { password: _pw, expoPushToken: _pt, ...safeCurr } = curr;
            const uInfo = unpaidByKey.get(`${curr.ownerId || ''}:${curr.username}`) || { unpaidCount: 0, unpaidAmount: 0 };
            acc[curr.username] = {
                ...safeCurr,
                isIsolir: curr.profile?.name?.toLowerCase().includes('isolir') || false,
                unpaidCount: uInfo.unpaidCount,
                unpaidAmount: uInfo.unpaidAmount,
                ...(() => {
                    const dev = signalByUser.get(String(curr.username || '').split('@')[0].trim().toLowerCase());
                    const rx = dev && dev.rxPower && dev.rxPower !== '-' ? parseFloat(String(dev.rxPower).replace(',', '.')) : null;
                    return { rxPower: Number.isFinite(rx) ? rx : null, acsLastInform: dev?.lastInform || null };
                })(),
                ...(() => {
                    const u = usageLower.get(String(curr.username || '').toLowerCase());
                    // Sudut pandang router: tx = unduhan pelanggan, rx = unggahan pelanggan
                    return u
                        ? { download_bytes: (u.accumulated_tx || 0) + (u.last_session_tx || 0), upload_bytes: (u.accumulated_rx || 0) + (u.last_session_rx || 0) }
                        : { download_bytes: 0, upload_bytes: 0 };
                })()
            };
            return acc;
        }, {});

        return NextResponse.json(customers);
    } catch (error) {
        console.error('[GET /api/customers] Error:', error);
        return NextResponse.json({ error: 'Gagal memuat daftar pelanggan.' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: "Sesi Anda berakhir. Silakan login kembali." }, { status: 401 });

        const allowedWriteRoles = ['superadmin', 'admin', 'manager', 'technician'];
        if (!allowedWriteRoles.includes(user.role)) {
            return NextResponse.json({ error: "Anda tidak punya izin untuk melakukan ini." }, { status: 403 });
        }

        const body = await request.json();
        const { username, name, address, phone, email, password, profileId, profile, coordinates, comment, identityNumber } = body;

        const createRadiusUser = true;

        if (!username) {
            return NextResponse.json({ error: 'Username wajib diisi.' }, { status: 400 });
        }

        let agentId = body.agentId || null;
        let technicianId = body.technicianId || null;
        let ownerId = body.ownerId || null;

        if (user.role === 'admin') {
            ownerId = user.id;
        } else if (user.role === 'superadmin') {
            // Keep provided ownerId or null
        } else {
            if (!user.ownerId) {
                return NextResponse.json({ error: "Akun Anda belum terhubung ke pemilik usaha. Hubungi admin." }, { status: 403 });
            }
            ownerId = user.ownerId;
        }

        if (user.isAgent && !agentId) agentId = user.id;
        if (user.isTechnician && !technicianId) technicianId = user.id;

        let existing = null;
        if (body.id) {
            existing = await db.customer.findUnique({ where: { id: body.id } });
        }
        if (!existing) {
            if (ownerId) {
                existing = await db.customer.findUnique({
                    where: {
                        username_ownerId: { username, ownerId }
                    }
                });
            } else {
                existing = await db.customer.findFirst({ where: { username } });
            }
        }
        const existingCustomer = existing;

        if (existingCustomer) {
            if (user.role === 'admin' && existingCustomer.ownerId !== user.id) {
                return NextResponse.json({ error: "Pelanggan ini bukan milik akun Anda." }, { status: 403 });
            }
            if (user.role !== 'superadmin' && user.role !== 'admin') {
                if (existingCustomer.ownerId !== user.ownerId) {
                    return NextResponse.json({ error: "Data ini bukan milik akun Anda." }, { status: 403 });
                }
                if (isFieldStaff(user)) {
                    if (existingCustomer.agentId !== user.id && existingCustomer.technicianId !== user.id) {
                        return NextResponse.json({ error: "Pelanggan ini tidak ditugaskan kepada Anda" }, { status: 403 });
                    }
                }
            }
        }

        // Teknisi tidak boleh mengganti paket pelanggan yang sudah ada secara langsung (perlu persetujuan admin)
        const lockCredentials = user.role === 'technician' && Boolean(existing);
        let effectiveProfileId = lockCredentials ? (existing.profileId || undefined) : profileId;
        if (!lockCredentials && !effectiveProfileId && profile) {
            const profileObj = await db.profile.findUnique({ where: { name: profile } });
            if (profileObj) effectiveProfileId = profileObj.id;
        }

        if (agentId) {
            const agent = await db.user.findUnique({ where: { id: agentId } });
            if (!agent || (ownerId && agent.id !== ownerId && agent.ownerId !== ownerId && user.role !== 'superadmin')) {
                agentId = null;
            } else if (!ownerId) {
                ownerId = agent.role === 'admin' ? agent.id : (agent.ownerId || null);
            }
        }
        if (technicianId) {
            const tech = await db.user.findUnique({ where: { id: technicianId } });
            if (!tech || (ownerId && tech.id !== ownerId && tech.ownerId !== ownerId && user.role !== 'superadmin')) {
                technicianId = null;
            } else if (!ownerId) {
                ownerId = tech.role === 'admin' ? tech.id : (tech.ownerId || null);
            }
        }
        if (!ownerId && existingCustomer?.ownerId) {
            ownerId = existingCustomer.ownerId;
        }

        let finalCustomerId = null;
        if (existingCustomer && existingCustomer.customerId) {
            finalCustomerId = existingCustomer.customerId;
        } else {
            finalCustomerId = await generateCustomerId(ownerId);
        }

        // Hanya superadmin yang boleh mengadopsi record yatim (ownerId: null) agar tenant lain tidak mengklaim data bebas
        if (user.role === 'superadmin' && ownerId && username && !existingCustomer) {
            const orphan = await db.customer.findFirst({
                where: {
                    username: username,
                    ownerId: null
                }
            });
            if (orphan) {
                await db.customer.update({
                    where: { id: orphan.id },
                    data: { ownerId: ownerId }
                });
            }
        }

        const bcrypt = (await import('bcryptjs')).default;
        let storedPassword = undefined;
        if (body.customerPassword) {
            storedPassword = (!body.customerPassword.startsWith('$2a$') && !body.customerPassword.startsWith('$2b$'))
                ? await bcrypt.hash(body.customerPassword, 10)
                : body.customerPassword;
        } else if (!existing || !existing.password) {
            storedPassword = await bcrypt.hash('buroq', 10); // penanda "belum diaktivasi"
        }

        // Pelanggan yang belum diaktivasi otomatis mendapat kode aktivasi sekali pakai (diberikan teknisi)
        const isNewUnactivated = !body.customerPassword && (!existing || !existing.password);
        const activationFields = isNewUnactivated
            ? { activationCode: generateActivationCode(), activationCodeExpiresAt: new Date(Date.now() + ACTIVATION_CODE_TTL_MS), activationCodePurpose: 'activation' }
            : {};

        let customer;
        if (existing) {
            customer = await db.customer.update({
                where: { id: existing.id },
                data: {
                    username: username,
                    name: name,
                    address: address,
                    phone: phone,
                    email: email,
                    customerId: finalCustomerId,
                    identityNumber: identityNumber !== undefined ? identityNumber : undefined,
                    agentId: agentId,
                    technicianId: technicianId,
                    ownerId: ownerId,
                    coordinates: coordinates || undefined,
                    comment: comment || undefined,
                    ...(storedPassword ? { password: storedPassword } : {}),
                    ...activationFields,
                    profileId: effectiveProfileId || undefined
                }
            });
        } else {
            customer = await db.customer.create({
                data: {
                    username: username,
                    name: name || "",
                    address: address || "",
                    phone: phone || "",
                    email: email || "",
                    customerId: finalCustomerId,
                    identityNumber: identityNumber || null,
                    agentId: agentId,
                    technicianId: technicianId,
                    ownerId: ownerId,
                    coordinates: coordinates || undefined,
                    comment: comment || undefined,
                    password: storedPassword,
                    ...activationFields,
                    profileId: effectiveProfileId || undefined
                }
            });
        }

        // AUTO-SYNC TO RADIUS — hanya jika username tersebut tidak dimiliki oleh tenant lain
        if (createRadiusUser) {
            try {
                const otherTenantConflict = ownerId
                    ? await db.customer.findFirst({
                        where: {
                            username,
                            ownerId: { not: ownerId }
                        },
                        select: { id: true }
                    })
                    : null;

                if (!otherTenantConflict) {
                    if (password && password !== '******') {
                        const existingCheck = await db.radCheck.findFirst({
                            where: { username, attribute: 'Cleartext-Password' }
                        });

                        if (existingCheck) {
                            await db.radCheck.update({
                                where: { id: existingCheck.id },
                                data: { value: password }
                            });
                        } else {
                            await db.radCheck.create({
                                data: {
                                    username,
                                    attribute: 'Cleartext-Password',
                                    op: ':=',
                                    value: password
                                }
                            });
                        }
                    }

                    if (profileId) {
                        const profileObj = await db.profile.findUnique({ where: { id: profileId } });
                        if (profileObj) {
                            await db.radUserGroup.deleteMany({ where: { username } });
                            await db.radUserGroup.create({
                                data: {
                                    username,
                                    groupname: profileObj.name,
                                    priority: 1
                                }
                            });
                        }
                    }

                    if (ownerId) {
                        const owner = await db.user.findUnique({ where: { id: ownerId } });
                        if (owner && owner.radiusPool) {
                            const poolName = owner.radiusPool;
                            const existingReply = await db.radReply.findFirst({
                                where: { username, attribute: 'Framed-Pool' }
                            });

                            if (existingReply) {
                                if (existingReply.value !== poolName) {
                                    await db.radReply.update({
                                        where: { id: existingReply.id },
                                        data: { value: poolName }
                                    });
                                }
                            } else {
                                await db.radReply.create({
                                    data: {
                                        username,
                                        attribute: 'Framed-Pool',
                                        op: '=',
                                        value: poolName
                                    }
                                });
                            }
                        }
                    }
                }
            } catch (rErr) {
                console.error("[Radius-Sync] Error syncing to Radius tables:", rErr);
            }
        }

        if (technicianId && (!existing || existing.technicianId !== technicianId)) {
            try {
                const { sendNotification } = await import('@/lib/notifications-db');
                await sendNotification({
                    title: 'Tugas Baru',
                    message: `Anda telah ditugaskan untuk mengelola pelanggan ${customer.name} (${customer.username}).`,
                    type: 'info',
                    ownerId: ownerId,
                    recipients: [{ userId: technicianId }]
                });
            } catch (notifyError) {
                console.error('[API] Failed to notify technician:', notifyError.message);
            }
        }

        const { password: _pw, expoPushToken: _pt, ...safeCustomer } = customer;
        return NextResponse.json({ success: true, customer: safeCustomer });
    } catch (error) {
        console.error('[API] Error saving customer data:', error);
        return NextResponse.json({ error: 'Gagal menyimpan data pelanggan' }, { status: 500 });
    }
}
