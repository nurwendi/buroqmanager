import { NextResponse } from 'next/server';
import { executeOltCommands, canUserAccessGlobalOlt } from '@/lib/olt-telnet';
import { getUserFromRequest, unauthorizedResponse, forbiddenResponse } from '@/lib/api-auth';

function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return unauthorizedResponse();
        if (!(await canUserAccessGlobalOlt(user))) {
            return forbiddenResponse('Akses OLT ditolak untuk role atau tenant Anda');
        }

        const data = await request.json();
        const { olt = 'olt1', slot_port, serial } = data;

        const cleanSlotPort = /^\d+\/\d+\/\d+$/.test(String(slot_port || '').trim()) ? String(slot_port).trim() : '';
        const cleanSerial = /^[A-Za-z0-9]{8,20}$/.test(String(serial || '').trim()) ? String(serial).trim() : '';

        if (!cleanSlotPort || !cleanSerial) {
            return NextResponse.json({ status: 'error', message: 'Format slot_port dan serial tidak valid' }, { status: 400 });
        }

        const result = await executeOltCommands(olt, [`show gpon onu state gpon-olt_${cleanSlotPort}`]);
        const output = result.combinedOutput;

        const pattern = new RegExp(`${escapeRegExp(cleanSlotPort)}:(\\d+)\\s+enable`, 'g');
        const ids = [];
        let match;
        while ((match = pattern.exec(output)) !== null) {
            ids.push(parseInt(match[1], 10));
        }

        let onu_id = 1;
        if (ids.length > 0) {
            onu_id = Math.max(...ids) + 1;
        }

        return NextResponse.json({
            status: 'success',
            slot_port: cleanSlotPort,
            serial: cleanSerial,
            onu_id
        });
    } catch (error) {
        return NextResponse.json({ status: 'error', message: 'Gagal memeriksa detail OLT' }, { status: 500 });
    }
}
