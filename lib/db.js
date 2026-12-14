import { PrismaClient } from '@prisma/client';

/**
 * Batasi pool koneksi per proses. Dalam mode cluster (PM2 instances: 'max' / server.js) setiap worker
 * membuka pool sendiri; tanpa batas, total koneksi = core x (core*2+1) dan bisa melewati
 * max_connections PostgreSQL (default 100). Atur lewat DB_POOL_SIZE (default 5 per worker)
 * atau tulis connection_limit langsung di DATABASE_URL.
 */
function withPoolLimit(url) {
    if (!url || /[?&]connection_limit=/.test(url)) return url;
    const limit = parseInt(process.env.DB_POOL_SIZE || '5', 10) || 5;
    return `${url}${url.includes('?') ? '&' : '?'}connection_limit=${limit}`;
}

const prismaClientSingleton = () => {
    return new PrismaClient({
        datasources: {
            db: {
                url: withPoolLimit(process.env.DATABASE_URL),
            },
        },
    });
};

const globalForPrisma = global;

const db = (process.env.BUILD_MODE === 'mobile')
    ? new Proxy({}, {
        get: (target, prop) => {
            // Return a mock function that returns a promise resolving to null
            // This prevents crashes if db.someTable.findMany() is called during build
            return new Proxy({}, {
                get: (t, p) => {
                    return async () => null;
                }
            });
        }
    })
    : (globalForPrisma.prisma || prismaClientSingleton());

export default db;

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db;
