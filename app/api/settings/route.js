import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getConfig, saveConfig, isDisallowedRouterHost } from '@/lib/config';
import { syncUsersFromRouter } from '@/lib/sync-users';
import { getUserFromRequest } from '@/lib/api-auth';
import { tenantOwnerId } from '@/lib/permissions';

export async function GET(request) {
    const user = await getUserFromRequest(request);
    if (!user) {
        return NextResponse.json({ error: "Sesi Anda berakhir. Silakan login kembali." }, { status: 401 });
    }
    if (user.role === "customer") {
        return NextResponse.json({ error: "Anda tidak punya izin untuk melakukan ini." }, { status: 403 });
    }
    const config = await getConfig();

    let safeConnections = (config.connections || []).map(conn => ({
        ...conn,
        password: conn.password ? '******' : ''
    }));

    let scopedActiveConnectionId = config.activeConnectionId;

    if (user.role !== 'superadmin') {
        const ownerId = tenantOwnerId(user);
        if (ownerId) {
            safeConnections = safeConnections.filter(c => c.ownerId === ownerId);
            scopedActiveConnectionId = safeConnections[0]?.id || null;
        } else {
            safeConnections = [];
            scopedActiveConnectionId = null;
        }
    }

    // Hanya superadmin yang dapat membaca konfigurasi email SMTP global
    const emailConfig = user.role === 'superadmin' && config.email
        ? { ...config.email, password: config.email.password ? '******' : '' }
        : {};

    return NextResponse.json({
        connections: safeConnections,
        activeConnectionId: scopedActiveConnectionId,
        title: config.title || 'Mikrotik PPPoE Manager',
        wanInterface: user.role === 'superadmin' ? (config.wanInterface || '') : '',
        email: emailConfig
    });
}

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) {
            return NextResponse.json({ error: "Sesi Anda berakhir. Silakan login kembali." }, { status: 401 });
        }

        if (user.role !== 'superadmin' && user.role !== 'admin') {
            return NextResponse.json({ error: "Anda tidak punya izin untuk melakukan ini." }, { status: 403 });
        }

        const body = await request.json();
        const { connections, activeConnectionId, title, wanInterface, email } = body;

        if (!Array.isArray(connections)) {
            return NextResponse.json({ error: "Format data router tidak valid." }, { status: 400 });
        }

        for (const conn of connections) {
            if (!conn.host || !conn.user || !conn.port) {
                return NextResponse.json({ error: "Host, user, dan port wajib diisi." }, { status: 400 });
            }
            if (isDisallowedRouterHost(conn.host)) {
                return NextResponse.json({ error: `Host router "${conn.host}" tidak diizinkan (alamat loopback/internal terlarang).` }, { status: 400 });
            }
            const portNum = parseInt(conn.port, 10);
            if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
                return NextResponse.json({ error: "Port router harus antara 1 - 65535" }, { status: 400 });
            }
        }

        const existingConfig = await getConfig();
        let newConnections = [];

        if (user.role === 'superadmin') {
            newConnections = connections.map(c => {
                const copy = { ...c, id: c.id || crypto.randomUUID() };
                const old = existingConfig.connections.find(o => o.id === copy.id);
                if (copy.password === '******') {
                    copy.password = old ? old.password : '';
                }
                if (old && old.ownerId && !copy.ownerId) {
                    copy.ownerId = old.ownerId;
                }
                return copy;
            });
        } else {
            // Admin: HANYA boleh memodifikasi koneksi milik sendiri (ownerId === user.id)
            const othersConnections = existingConfig.connections.filter(c => c.ownerId !== user.id);
            const otherIds = new Set(othersConnections.map(c => c.id));

            const myNewConnections = [];
            for (const c of connections) {
                const copy = { ...c };
                // Cegah tabrakan / pembajakan ID router milik tenant lain
                if (!copy.id || otherIds.has(copy.id)) {
                    if (copy.password === '******') {
                        return NextResponse.json({ error: "Koneksi router tidak valid untuk akun Anda" }, { status: 403 });
                    }
                    copy.id = crypto.randomUUID();
                }

                copy.ownerId = user.id;

                if (copy.password === '******') {
                    // WAJIB verifikasi old.ownerId === user.id agar password router tenant lain tidak bisa dicuri
                    const old = existingConfig.connections.find(o => o.id === copy.id && o.ownerId === user.id);
                    if (!old) {
                        return NextResponse.json({ error: "Password router wajib diisi ulang untuk koneksi baru" }, { status: 400 });
                    }
                    copy.password = old.password;
                }
                myNewConnections.push(copy);
            }

            newConnections = [...othersConnections, ...myNewConnections];
        }

        const newConfig = {
            ...existingConfig,
            connections: newConnections,
        };

        if (user.role === 'superadmin') {
            newConfig.title = title || newConfig.title;
            newConfig.wanInterface = wanInterface !== undefined ? wanInterface : newConfig.wanInterface;
            newConfig.activeConnectionId = activeConnectionId;

            if (email) {
                const emailCopy = { ...email };
                if (emailCopy.host && isDisallowedRouterHost(emailCopy.host)) {
                    return NextResponse.json({ error: "Host SMTP tidak valid" }, { status: 400 });
                }
                if (emailCopy.password === '******') {
                    emailCopy.password = existingConfig.email?.password || '';
                }
                newConfig.email = emailCopy;
            }
        }

        const saved = await saveConfig(newConfig);

        if (!saved) {
            return NextResponse.json({ error: "Gagal menyimpan konfigurasi." }, { status: 500 });
        }

        let syncResult = null;
        if (user.role === 'admin' && connections.length > 0) {
            const myFirstRouter = newConnections.find(c => c.ownerId === user.id);
            if (myFirstRouter) {
                try {
                    syncResult = await syncUsersFromRouter(user.id, myFirstRouter.id);
                } catch (e) {
                    console.log("Auto-sync failed for admin", e.message);
                }
            }
        } else if (user.role === 'superadmin') {
            try {
                syncResult = await syncUsersFromRouter(user.id, activeConnectionId);
            } catch (e) { }
        }

        return NextResponse.json({
            success: true,
            message: syncResult?.imported ? `Saved and synced ${syncResult.imported} users` : "Settings saved"
        });

    } catch (e) {
        console.error('[Settings POST] Error:', e);
        return NextResponse.json({ error: "Gagal menyimpan pengaturan" }, { status: 500 });
    }
}
