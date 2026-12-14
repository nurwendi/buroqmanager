export async function register() {
    if (process.env.NEXT_RUNTIME === 'nodejs') {
        const isPrimaryWorker = !process.env.NODE_APP_INSTANCE || process.env.NODE_APP_INSTANCE === '0';
        if (isPrimaryWorker) {
            const { initScheduler } = await import('./lib/scheduler');
            initScheduler();
        } else {
            console.log(`[Instrumentation] Worker instance #${process.env.NODE_APP_INSTANCE} — skipping duplicate scheduler initialization.`);
        }
    }
}

/** Semua error request di server (route/API/render) dilaporkan ke log + Sentry (jika SENTRY_DSN diisi). */
export async function onRequestError(error, request, context) {
    if (process.env.NEXT_RUNTIME !== 'nodejs') return;
    const { reportError } = await import('./lib/error-report');
    await reportError(error, {
        source: 'server',
        url: request?.path,
        extra: { method: request?.method, routePath: context?.routePath, routeType: context?.routeType },
    });
}
