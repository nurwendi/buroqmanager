import { NextResponse } from 'next/server';
import { verifyToken, isValidSessionPayload } from '@/lib/security';

export async function proxy(request) {
    const authToken = request.cookies.get('auth_token');
    const { pathname } = request.nextUrl;

    // Allow access to public pages, PWA manifest, and downloadable APKs
    if (
        pathname.startsWith('/login') ||
        pathname.startsWith('/invoice') ||
        pathname.startsWith('/isolir') ||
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
        pathname.startsWith('/api/isolir') ||
        (pathname === '/api/app-settings' && request.method === 'GET') ||
        (pathname === '/api/bing-wallpaper' && request.method === 'GET') ||
        pathname.startsWith('/api/uploads') ||
        pathname.startsWith('/api/webhooks/midtrans') ||
        pathname.startsWith('/api/webhooks/tripay') ||
        (pathname.startsWith('/api/webhooks/ppp-notify') && request.method === 'POST') ||
        pathname.startsWith('/api/cron') ||
        pathname.startsWith('/api/app-version') ||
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

    // Restrict /superadmin strictly to superadmin role
    if (pathname.startsWith('/superadmin') && user.role !== 'superadmin') {
        return NextResponse.redirect(new URL('/', request.url));
    }

    // If user is superadmin, allow everything
    if (user.role === 'superadmin') {
        return NextResponse.next();
    }

    // If user is admin, allow everything (except /superadmin handled above)
    if (user.role === 'admin') {
        return NextResponse.next();
    }

    // Role: Customer — only allow specific customer pages
    if (user.role === 'customer') {
        const allowedForCustomer = ['/billing', '/invoice', '/isolir', '/profile', '/tickets', '/notifications'];
        const isAllowed =
            pathname === '/' ||
            allowedForCustomer.some(path => pathname === path || pathname.startsWith(path + '/'));
        if (!isAllowed) {
            return NextResponse.redirect(new URL('/', request.url));
        }
        return NextResponse.next();
    }

    // Role: Editor
    if (user.role === 'editor') {
        const restrictedForEditor = ['/system-users', '/system-admin', '/routers', '/app-settings', '/superadmin'];
        if (restrictedForEditor.some(path => pathname.startsWith(path))) {
            return NextResponse.redirect(new URL('/', request.url));
        }
        return NextResponse.next();
    }

    // Role: Manager
    if (user.role === 'manager') {
        const restrictedForManager = ['/system-users', '/system-admin', '/superadmin'];
        if (restrictedForManager.some(path => pathname.startsWith(path))) {
            return NextResponse.redirect(new URL('/', request.url));
        }
        return NextResponse.next();
    }

    // Other Roles (agent, technician, staff)
    const restrictedPaths = [
        '/settings',
        '/system-users',
        '/system-admin',
        '/superadmin',
        '/routers',
        '/app-settings',
        '/drop-users',
        '/radius/nas'
    ];
    if (restrictedPaths.some(path => pathname.startsWith(path))) {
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
