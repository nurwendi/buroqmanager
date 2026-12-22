import { NextResponse } from 'next/server';
import { verifyToken, isValidSessionPayload } from '@/lib/security';
import { canAccessPage } from '@/lib/permissions';

export async function proxy(request) {
    const authToken = request.cookies.get('auth_token');
    const { pathname } = request.nextUrl;

    // Allow access to public pages, PWA manifest, and downloadable APKs
    if (
        pathname.startsWith('/login') ||
        pathname.startsWith('/invoice') ||
        pathname.startsWith('/isolir') ||
        pathname.startsWith('/v/') ||
        pathname.startsWith('/_next') ||
        pathname === '/manifest.json' ||
        pathname === '/billing-app.apk' ||
        pathname === '/portal-app.apk'
    ) {
        return NextResponse.next();
    }

    // Allow public API routes (masing-masing memverifikasi signature/token sendiri)
    if (
        pathname === '/api/auth/login' ||
        pathname === '/api/auth/logout' ||
        pathname === '/api/auth/activate' ||
        (pathname === '/api/app-settings' && request.method === 'GET') ||
        (pathname === '/api/bing-wallpaper' && request.method === 'GET') ||
        (pathname === '/api/random-wallpaper' && request.method === 'GET') ||
        pathname.startsWith('/api/uploads') ||
        pathname.startsWith('/api/webhooks/midtrans') ||
        pathname.startsWith('/api/webhooks/tripay') ||
        (pathname.startsWith('/api/webhooks/ppp-notify') && request.method === 'POST') ||
        pathname.startsWith('/api/cron') ||
        pathname.startsWith('/api/app-version') ||
        (pathname.startsWith('/api/verify/') && request.method === 'GET') || // token struk ditandatangani
        (pathname.startsWith('/api/chat/image/') && request.method === 'GET') || // memverifikasi tanda tangan / sesi sendiri
        (pathname === '/api/client-errors' && request.method === 'POST')
    ) {
        return NextResponse.next();
    }

    // Check if user is authenticated
    let token = authToken?.value;

    // Also check for Bearer token in Authorization header (for mobile app)
    const authHeader = request.headers.get('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.substring(7).trim();
    }

    if (!token) {
        if (pathname.startsWith('/api/')) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        return NextResponse.redirect(new URL('/login', request.url));
    }

    const user = await verifyToken(token);

    if (!user || !isValidSessionPayload(user)) {
        if (pathname.startsWith('/api/')) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        return NextResponse.redirect(new URL('/login', request.url));
    }

    // API routes handle their own fine-grained authorization
    if (pathname.startsWith('/api/')) {
        return NextResponse.next();
    }

    // Aturan halaman per role ada di satu tempat: lib/permissions.js
    if (!canAccessPage(user.role, pathname)) {
        return NextResponse.redirect(new URL('/', request.url));
    }

    return NextResponse.next();
}

export const config = {
    // Pastikan SEMUA /api/* selalu melewati proxy walau diakhiri ekstensi gambar
    matcher: [
        '/api/:path*',
        '/((?!_next/static|_next/image|favicon.ico|manifest.json|logo.png|uploads|.*\\.(?:jpg|jpeg|gif|png|webp|svg|apk)).*)'
    ],
};
