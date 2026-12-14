import { NextResponse } from 'next/server';
import { executeOltCommands, canUserAccessGlobalOlt } from '@/lib/olt-telnet';
import { getUserFromRequest, unauthorizedResponse, forbiddenResponse } from '@/lib/api-auth';

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user) return unauthorizedResponse();
        if (!(await canUserAccessGlobalOlt(user))) {
            return forbiddenResponse('Akses OLT ditolak untuk role atau tenant Anda');
        }

        const data = await request.json();
        const { olt = 'olt1', slot_port } = data;

        const rawSlot = String(slot_port || '').trim();
        if (!/^\d+\/\d+\/\d+(?::\d{1,3})?$/.test(rawSlot)) {
            return NextResponse.json({ status: 'error', message: 'Format Slot/Port tidak valid' }, { status: 400 });
        }

        const commands = [
            "configure terminal",
            `pon-onu-mng gpon-onu_${rawSlot}`,
            "security-mgmt 212 state enable mode forward protocol web",
            "exit",
            "exit"
        ];

        const result = await executeOltCommands(olt, commands);

        return NextResponse.json({
            status: 'success',
            message: 'Remote ONU berhasil diaktifkan!',
            details: result.combinedOutput
        });
    } catch (error) {
        return NextResponse.json({ status: 'error', message: 'Gagal mengaktifkan remote ONU' }, { status: 500 });
    }
}
