import { NextResponse } from 'next/server';
import { getMikrotikClient, clearSharedRouterCache } from '@/lib/mikrotik';
import { isManagement } from '@/lib/permissions';

const ALLOWED_DIRECT_MUTATE_ROLES = ['superadmin', 'admin', 'manager', 'technician'];

function withTimeout(promise, ms = 5000, label = 'Router operation') {
    let timer;
    return Promise.race([
        promise,
        new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
        })
    ]).finally(() => clearTimeout(timer));
}

export async function PUT(request, { params }) {
    try {
        const { id } = await params;
        const body = await request.json();
        const { name, password, profile, service, comment, disconnectActive } = body;

        if (!id) {
            return NextResponse.json({ error: "ID user wajib diisi." }, { status: 400 });
        }

        const { getUserFromRequest } = await import('@/lib/api-auth');
        const { getConfig, resolveAuthorizedRouterId } = await import('@/lib/config');

        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: "Sesi Anda berakhir. Silakan login kembali." }, { status: 401 });
        if (!ALLOWED_DIRECT_MUTATE_ROLES.includes(user.role)) {
            return NextResponse.json({ error: "Anda tidak punya izin untuk melakukan ini." }, { status: 403 });
        }
        // Kredensial PPPoE (username, password) dan paket hanya boleh diubah langsung oleh admin/manajer.
        // Teknisi wajib lewat permintaan edit yang disetujui admin (/api/registrations type 'edit').
        if (user.role === 'technician' && (name || password || profile)) {
            return NextResponse.json({ error: "Perubahan username, password, atau paket PPPoE perlu persetujuan admin. Kirim sebagai permintaan edit." }, { status: 403 });
        }

        const config = await getConfig();
        let requestedConnId = null;
        let targetId = id;

        if (id && id.includes('_')) {
            const parts = id.split('_');
            requestedConnId = parts[0];
            targetId = parts.slice(1).join('_');
        }

        let connectionId;
        try {
            connectionId = resolveAuthorizedRouterId(user, requestedConnId, config);
        } catch (authErr) {
            if (authErr.message === 'FORBIDDEN_ROUTER') {
                return NextResponse.json({ error: "Anda tidak punya akses ke router ini." }, { status: 403 });
            }
            throw authErr;
        }

        if (!connectionId && user.role !== 'superadmin') {
            return NextResponse.json({ error: "Router tidak ditemukan untuk akun Anda" }, { status: 403 });
        }

        let client;
        try {
            client = await withTimeout(getMikrotikClient(connectionId), 4000, 'Router connection');
        } catch (connError) {
            console.error('Connection error:', connError);
            return NextResponse.json({ error: "Gagal terhubung ke router" }, { status: 503 });
        }

        if (name) {
            try {
                const existingSecrets = await withTimeout(
                    client.write('/ppp/secret/print', [`?name=${name}`, '.proplist=.id,name']),
                    3500,
                    'Secret lookup'
                );
                if (Array.isArray(existingSecrets) && existingSecrets.length > 0 && existingSecrets[0]['.id']) {
                    targetId = existingSecrets[0]['.id'];
                }
            } catch (lookupErr) {
                console.warn(`Secret lookup warning on router ${connectionId}:`, lookupErr.message);
            }
        }

        const effectivePassword = (password && password !== '******') ? password : null;
        const updateParams = [`=.id=${targetId}`];
        if (name) updateParams.push(`=name=${name}`);
        if (effectivePassword) updateParams.push(`=password=${effectivePassword}`);
        if (profile) updateParams.push(`=profile=${profile}`);
        if (service && service !== 'any') updateParams.push(`=service=${service}`);
        if (comment !== undefined) updateParams.push(`=comment=${comment || ''}`);

        try {
            await withTimeout(client.write('/ppp/secret/set', updateParams), 5000, 'Secret update');
        } catch (updateError) {
            if (updateError.errno === 'UNKNOWNREPLY' || updateError.message?.includes('!empty')) {
                // normal empty reply
            } else if (updateError.errno === 'SOCKTMOUT' || updateError.message?.includes('timed out') || updateError.message?.includes('Timed out')) {
                return NextResponse.json({ error: "Koneksi ke router timeout saat menyimpan perubahan. Silakan coba lagi." }, { status: 503 });
            } else {
                throw updateError;
            }
        }

        const shouldDisconnect = name && disconnectActive !== false && Boolean(effectivePassword || profile || service);
        if (shouldDisconnect) {
            try {
                const activeConnections = await withTimeout(
                    client.write('/ppp/active/print', [`?name=${name}`, '.proplist=.id,name']),
                    3000,
                    'Active session check'
                );
                if (activeConnections && Array.isArray(activeConnections) && activeConnections.length > 0) {
                    for (const conn of activeConnections) {
                        if (conn['.id']) {
                            try {
                                await withTimeout(
                                    client.write('/ppp/active/remove', [`=.id=${conn['.id']}`]),
                                    2500,
                                    'Remove active session'
                                );
                            } catch (removeError) {
                                // ignore transient session disconnect errors
                            }
                        }
                    }
                }
            } catch {
                // ignore
            }
        }

        clearSharedRouterCache();
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Update error:', error);
        return NextResponse.json({ error: 'Gagal memperbarui user PPPoE' }, { status: 500 });
    }
}

export async function DELETE(request, { params }) {
    try {
        const { id } = await params;

        const { getUserFromRequest } = await import('@/lib/api-auth');
        const { getConfig, resolveAuthorizedRouterId } = await import('@/lib/config');

        const user = await getUserFromRequest(request);
        if (!user) return NextResponse.json({ error: "Sesi Anda berakhir. Silakan login kembali." }, { status: 401 });
        if (!isManagement(user)) {
            return NextResponse.json({ error: "Hanya Admin/Manager yang dapat menghapus langsung" }, { status: 403 });
        }

        const config = await getConfig();
        let requestedConnId = null;
        let targetId = id;

        if (id && id.includes('_')) {
            const parts = id.split('_');
            requestedConnId = parts[0];
            targetId = parts.slice(1).join('_');
        }

        let connectionId;
        try {
            connectionId = resolveAuthorizedRouterId(user, requestedConnId, config);
        } catch (authErr) {
            if (authErr.message === 'FORBIDDEN_ROUTER') {
                return NextResponse.json({ error: "Anda tidak punya akses ke router ini." }, { status: 403 });
            }
            throw authErr;
        }

        if (!connectionId && user.role !== 'superadmin') {
            return NextResponse.json({ error: "Router tidak ditemukan untuk akun Anda" }, { status: 403 });
        }

        const client = await withTimeout(getMikrotikClient(connectionId), 4000, 'Router connection');

        try {
            await withTimeout(client.write('/ppp/secret/remove', [`=.id=${targetId}`]), 5000, 'Delete secret');
        } catch (deleteError) {
            if (deleteError.errno === 'UNKNOWNREPLY' || deleteError.message?.includes('!empty')) {
                // normal
            } else {
                throw deleteError;
            }
        }

        clearSharedRouterCache();
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Error deleting PPPoE user:', error);
        return NextResponse.json({ error: 'Gagal menghapus user PPPoE' }, { status: 500 });
    }
}
