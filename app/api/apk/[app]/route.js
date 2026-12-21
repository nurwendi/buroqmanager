import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { APKS, apkDownloadName } from '@/lib/app-release';

export const dynamic = 'force-dynamic';

/**
 * /billing-app.apk dan /portal-app.apk (lihat rewrites di next.config.js) diarahkan ke sini:
 * file tetap sama, tetapi disimpan di HP dengan nama bervesi, mis. Buroq-Manager-1.3.8.apk.
 */
export async function GET(request, { params }) {
    const { app } = await params;
    const kind = app === 'portal' ? 'customer' : app === 'admin' ? 'admin' : null;
    if (!kind) return new Response('Not found', { status: 404 });
    const filePath = path.join(process.cwd(), 'public', APKS[kind].file);
    let stat;
    try { stat = fs.statSync(filePath); } catch { return new Response('APK belum tersedia', { status: 404 }); }
    const name = apkDownloadName(kind);
    return new Response(Readable.toWeb(fs.createReadStream(filePath)), {
        headers: {
            'Content-Type': 'application/vnd.android.package-archive',
            'Content-Length': String(stat.size),
            'Content-Disposition': `attachment; filename="${name}"`,
            'Cache-Control': 'no-cache',
            'Last-Modified': stat.mtime.toUTCString(),
        },
    });
}
