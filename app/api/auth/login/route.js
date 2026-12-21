import { NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/auth';
import { signToken, passwordFingerprint } from '@/lib/security';
import { rlGet, rlSet, rlDelete } from '@/lib/rate-limit';
import { normalizeUserRole } from '@/lib/roles';
import { isValidActivationCode, isUnactivatedPassword, isLegacyDefaultPasswordAllowed, LEGACY_DEFAULT_PASSWORD, ACTIVATION_CODE_MAX_FAILS } from '@/lib/activation-code';


function getClientIp(request) {
    const xRealIp = request.headers.get('x-real-ip');
    if (xRealIp) return xRealIp.trim();
    const xForwardedFor = request.headers.get('x-forwarded-for');
    if (xForwardedFor) {
        return xForwardedFor.split(',')[0].trim();
    }
    return '127.0.0.1';
}

function maskIdentityNumber(val) {
    if (!val || val.length <= 6) return '';
    return val.slice(0, 4) + '*'.repeat(Math.max(0, val.length - 6)) + val.slice(-2);
}

export async function POST(request) {
    const ip = getClientIp(request);
    const now = Date.now();
    const maxAttempts = 5;
    const maxGlobalIpAttempts = 25;
    const windowMs = 15 * 60 * 1000; // 15 minutes lock

    try {
        const body = await request.json();
        const { username, password } = body;

        const trimmedUsername = String(username || '').trim();
        if (!trimmedUsername || typeof password !== 'string' || !password) {
            return NextResponse.json({ error: 'Username dan password wajib diisi.' }, { status: 400 });
        }

        // 1. Limiter global per-IP (menahan username spraying)
        const globalIpKey = `ip_global_${ip}`;
        let globalIpLimit = await rlGet(globalIpKey) || { attempts: 0, resetTime: now + windowMs };
        if (now > globalIpLimit.resetTime) {
            globalIpLimit = { attempts: 0, resetTime: now + windowMs };
        }
        if (globalIpLimit.attempts >= maxGlobalIpAttempts) {
            const minutesLeft = Math.ceil((globalIpLimit.resetTime - now) / 60000);
            return NextResponse.json({
                error: `Terlalu banyak percobaan login gagal dari jaringan ini. Coba lagi dalam ${minutesLeft} menit.`
            }, { status: 429 });
        }

        // 2. Limiter per IP + Username
        const normalizedUserKey = trimmedUsername.toLowerCase().slice(0, 100);
        const rateLimitKey = `${ip}_${normalizedUserKey}`;
        let rateLimitData = await rlGet(rateLimitKey) || { attempts: 0, resetTime: now + windowMs };
        if (now > rateLimitData.resetTime) {
            rateLimitData = { attempts: 0, resetTime: now + windowMs };
        }
        if (rateLimitData.attempts >= maxAttempts) {
            const minutesLeft = Math.ceil((rateLimitData.resetTime - now) / 60000);
            return NextResponse.json({
                error: `Terlalu banyak percobaan gagal untuk akun ini. Silakan coba lagi dalam ${minutesLeft} menit.`
            }, { status: 429 });
        }

        // 3. Limiter per-username lintas IP
        const userKey = `user_${normalizedUserKey}`;
        const maxUserAttempts = 20;
        let userLimit = await rlGet(userKey) || { attempts: 0, resetTime: now + windowMs };
        if (now > userLimit.resetTime) {
            userLimit = { attempts: 0, resetTime: now + windowMs };
        }
        if (userLimit.attempts >= maxUserAttempts) {
            return NextResponse.json({
                error: 'Terlalu banyak percobaan gagal untuk akun ini. Silakan coba lagi nanti.'
            }, { status: 429 });
        }

        let user = await verifyPassword(trimmedUsername, password);

        // Jika bukan akun sistem, periksa akun Pelanggan di database (tanpa memindai live MikroTik dari endpoint publik)
        if (!user && trimmedUsername) {
            const db = (await import('@/lib/db')).default;
            const bcrypt = (await import('bcryptjs')).default;

            const customer = await db.customer.findFirst({
                where: {
                    OR: [
                        { customerId: { equals: trimmedUsername, mode: 'insensitive' } },
                        { username: { equals: trimmedUsername, mode: 'insensitive' } },
                        { phone: { equals: trimmedUsername, mode: 'insensitive' } },
                        ...(trimmedUsername.includes('@')
                            ? [{ email: { equals: trimmedUsername, mode: 'insensitive' } }]
                            : [])
                    ]
                }
            });

            if (customer) {
                let authenticated = false;
                let isUsingDefaultPassword = false;

                const isIdentityIncomplete =
                    !customer.name ||
                    customer.name === customer.username ||
                    !customer.phone ||
                    customer.phone === '-' ||
                    !customer.address ||
                    customer.address === '-' ||
                    (!customer.technicianId);

                const storedPass = customer.password ? customer.password.trim() : '';

                // Akun yang belum diaktivasi (password kosong / masih default "buroq") HANYA bisa dibuka
                // dengan KODE AKTIVASI sekali pakai dari teknisi. "buroq" tidak lagi diterima,
                // kecuali masa transisi diaktifkan lewat ALLOW_LEGACY_DEFAULT_PASSWORD=true.
                const isUnactivated = await isUnactivatedPassword(storedPass);
                if (isUnactivated) {
                    if (isValidActivationCode(customer, password)) {
                        authenticated = true;
                        isUsingDefaultPassword = true;
                        await rlDelete(`actfail_${customer.id}`);
                    } else if (customer.activationCode && password !== LEGACY_DEFAULT_PASSWORD) {
                        // Kode 4 angka: setelah beberapa kali salah (dari IP mana pun), kode dihanguskan.
                        // Pelanggan minta kode baru ke teknisi/admin (reset password).
                        const key = `actfail_${customer.id}`;
                        const fails = ((await rlGet(key))?.attempts || 0) + 1;
                        await rlSet(key, { attempts: fails, resetTime: Date.now() + 7 * 24 * 60 * 60 * 1000 });
                        if (fails >= ACTIVATION_CODE_MAX_FAILS) {
                            await db.customer.update({ where: { id: customer.id }, data: { activationCode: null, activationCodeExpiresAt: null } });
                            await rlDelete(key);
                        }
                    }
                    if (authenticated) {
                        // sudah benar
                    } else if (password === LEGACY_DEFAULT_PASSWORD && isLegacyDefaultPasswordAllowed()) {
                        authenticated = true;
                        isUsingDefaultPassword = true;
                    }
                } else if (storedPass.startsWith('$2a$') || storedPass.startsWith('$2b$')) {
                    const isMatch = await bcrypt.compare(password, storedPass);
                    if (isMatch) {
                        authenticated = true;
                    }
                } else if (storedPass === password) {
                    authenticated = true;
                    const hashed = await bcrypt.hash(password, 10);
                    const saved = await db.customer.update({
                        where: { id: customer.id },
                        data: { password: hashed }
                    }).then(() => true).catch(err => { console.error('[Login] Auto-hash customer password failed:', err.message); return false; });
                    if (saved) customer.password = hashed;
                }

                if (authenticated) {
                    const pendingActivation = await db.registration.findFirst({
                        where: {
                            type: 'activation',
                            targetUsername: customer.username,
                            status: 'pending',
                            ...(customer.ownerId ? { ownerId: customer.ownerId } : {})
                        }
                    });

                    if (pendingActivation) {
                        await rlDelete(rateLimitKey);
                        return NextResponse.json({
                            pendingApproval: true,
                            message: 'Pengajuan aktivasi & perubahan data identitas Anda sedang menunggu konfirmasi dari Teknisi.'
                        }, { status: 403 });
                    }

                    if (isUsingDefaultPassword || isIdentityIncomplete) {
                        await rlDelete(rateLimitKey);

                        const staffWhere = customer.ownerId
                            ? {
                                OR: [
                                    {
                                        ownerId: customer.ownerId,
                                        OR: [
                                            { isTechnician: true },
                                            { role: { in: [ 'technician', 'manager'] } }
                                        ]
                                    },
                                    { id: customer.ownerId }
                                ]
                            }
                            : {
                                OR: [
                                    { isTechnician: true },
                                    { role: { in: [ 'technician', 'manager'] } }
                                ]
                            };
                        const staffList = await db.user.findMany({
                            where: staffWhere,
                            select: {
                                id: true,
                                username: true,
                                fullName: true,
                                staffNumber: true,
                                role: true,
                                isTechnician: true,
                            },
                            orderBy: { staffNumber: 'asc' }
                        });

                        const existingStaffId = customer.technicianId || '';
                        const existingStaffObj = staffList.find(s => s.id === existingStaffId);

                        // Token aktivasi khusus hanya berlaku 15 menit & ditolak di luar /api/auth/activate
                        const activationToken = await signToken({
                            purpose: 'customer_activation',
                            customerId: customer.id,
                            customerNumber: customer.customerId,
                            username: customer.username,
                            ownerId: customer.ownerId
                        }, 15 * 60 * 1000);

                        return NextResponse.json({
                            needsActivation: true,
                            activationToken,
                            customer: {
                                id: customer.id,
                                customerId: customer.customerId,
                                name: (customer.name && customer.name !== customer.username) ? customer.name : '',
                                email: customer.email || '',
                                phone: (customer.phone && customer.phone !== '-') ? customer.phone : '',
                                identityNumber: customer.identityNumber ? maskIdentityNumber(customer.identityNumber) : '',
                                address: (customer.address && customer.address !== '-') ? customer.address : '',
                                coordinates: customer.coordinates || '',
                                comment: customer.comment || '',
                                staffId: existingStaffId,
                                staffCode: existingStaffObj?.staffNumber || ''
                            },
                            staffList
                        });
                    }

                    user = {
                        _passwordFingerprint: passwordFingerprint(customer.password ? customer.password.trim() : ''),
                        id: customer.id,
                        username: customer.customerId,
                        pppoeUsername: customer.username,
                        role: 'customer',
                        ownerId: customer.ownerId,
                        fullName: customer.name
                    };
                }
            }
        }

        if (user) {
            await rlDelete(rateLimitKey);

            const { _passwordFingerprint, ...publicUser } = user;
            user = normalizeUserRole(publicUser); // sales/staff lama -> Teknisi

            const payload = {
                purpose: 'session',
                pv: _passwordFingerprint, // sidik jari password: token batal otomatis jika password berubah
                username: user.username,
                role: user.role,
                id: user.id,
                ownerId: user.ownerId,
                fullName: user.fullName,
                isTechnician: !!user.isTechnician,
                pppoeUsername: user.pppoeUsername || (user.role === 'customer' ? user.username : undefined)
            };

            const token = await signToken(payload);

            const response = NextResponse.json({ success: true, user, token });

            const isHttps = request.headers.get('x-forwarded-proto') === 'https' || process.env.COOKIE_SECURE === 'true';
            response.cookies.set('auth_token', token, {
                httpOnly: true,
                secure: isHttps,
                sameSite: 'lax',
                maxAge: 60 * 60 * 24 * 7, // 1 week
                path: '/',
            });

            return response;
        }

        // Record failed attempt across all 3 limiters
        rateLimitData.attempts += 1;
        await rlSet(rateLimitKey, rateLimitData);
        userLimit.attempts += 1;
        await rlSet(userKey, userLimit);
        globalIpLimit.attempts += 1;
        await rlSet(globalIpKey, globalIpLimit);

        return NextResponse.json({ error: 'Nomor Pelanggan / Email atau password salah.' }, { status: 401 });
    } catch (error) {
        console.error('Login error:', error);
        return NextResponse.json({
            error: 'Terjadi kesalahan pada server. Silakan coba lagi.'
        }, { status: 500 });
    }
}
