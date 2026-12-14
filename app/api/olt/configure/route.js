import { NextResponse } from 'next/server';
import { executeOltCommands, sanitizeOltToken, sanitizeOltName, canUserAccessGlobalOlt } from '@/lib/olt-telnet';
import { getUserFromRequest, unauthorizedResponse, forbiddenResponse } from '@/lib/api-auth';

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return unauthorizedResponse();
        if (!(await canUserAccessGlobalOlt(user))) {
            return forbiddenResponse('Akses OLT ditolak untuk role atau tenant Anda');
        }

        const data = await request.json();
        const {
            olt = 'olt1',
            slot_port,
            onu_id,
            serial,
            name = '',
            pppoe_user = '',
            pppoe_pass = '',
            vlan = '',
            profile = '',
            vlan_profile = ''
        } = data;

        const cleanSlotPort = /^\d+\/\d+\/\d+$/.test(String(slot_port || '').trim()) ? String(slot_port).trim() : '';
        const cleanOnuId = /^\d{1,3}$/.test(String(onu_id || '').trim()) ? String(onu_id).trim() : '';
        const cleanSerial = /^[A-Za-z0-9]{8,20}$/.test(String(serial || '').trim()) ? String(serial).trim() : '';

        if (!cleanSlotPort || !cleanOnuId || !cleanSerial) {
            return NextResponse.json({ status: 'error', message: 'Format slot/port, ONU ID, atau Serial Number tidak valid' }, { status: 400 });
        }

        const cleanName = sanitizeOltName(name) || cleanSerial;
        const cleanPppoeUser = sanitizeOltToken(pppoe_user);
        const cleanPppoePass = sanitizeOltToken(pppoe_pass);
        const cleanVlan = /^\d{1,4}$/.test(String(vlan || '').trim()) ? String(vlan).trim() : '';
        const cleanProfile = sanitizeOltToken(profile);
        const cleanVlanProfile = sanitizeOltToken(vlan_profile);

        if (!cleanVlan || !cleanPppoeUser || !cleanPppoePass || !cleanProfile || !cleanVlanProfile) {
            return NextResponse.json({ status: 'error', message: 'Parameter VLAN, PPPoE, atau Profile mengandung karakter tidak valid / kosong' }, { status: 400 });
        }

        const commands = [
            `configure terminal`,
            `interface gpon-olt_${cleanSlotPort}`,
            `no onu ${cleanOnuId}`,
            `exit`,
            `interface gpon-olt_${cleanSlotPort}`,
            `onu ${cleanOnuId} type ALL-ONU sn ${cleanSerial}`,
            `exit`,
            `interface gpon-onu_${cleanSlotPort}:${cleanOnuId}`,
            `name ${cleanName}`,
            `tcont 1 profile ${cleanProfile}`,
            `gemport 1 name INET tcont 1`,
            `service-port 1 vport 1 user-vlan ${cleanVlan} vlan ${cleanVlan}`,
            `exit`,
            `pon-onu-mng gpon-onu_${cleanSlotPort}:${cleanOnuId}`,
            `service INET gemport 1 vlan ${cleanVlan}`,
            `wan-ip 1 mode pppoe username ${cleanPppoeUser} password ${cleanPppoePass} vlan-profile ${cleanVlanProfile} host 1`,
            `wan 1 service internet host 1`,
            `end`
        ];

        const result = await executeOltCommands(olt, commands);

        return NextResponse.json({
            status: 'success',
            message: 'ONU configured successfully',
            details: result.combinedOutput
        });

    } catch (error) {
        return NextResponse.json({ status: 'error', message: 'Gagal mengonfigurasi ONU pada OLT' }, { status: 500 });
    }
}
