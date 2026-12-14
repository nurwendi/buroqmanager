import { NextResponse } from 'next/server';
import { serverError } from '@/lib/http-errors';
import { checkAndDropUsers } from '@/lib/auto-drop';
import { getUserFromRequest, unauthorizedResponse } from '@/lib/api-auth';

export async function POST(request) {
    try {
        const user = await getUserFromRequest(request);
        if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
            return unauthorizedResponse();
        }

        const { action } = await request.json();

        if (action !== 'check-and-drop') {
            return NextResponse.json({ error: 'Aksi tidak dikenali.' }, { status: 400 });
        }

        const result = await checkAndDropUsers({
            manual: true,
            specificUserId: user.role === 'admin' ? user.id : null
        });

        return NextResponse.json(result);

    } catch (error) {
        console.error('Auto-drop error:', error);
        return serverError(error);
    }
}
