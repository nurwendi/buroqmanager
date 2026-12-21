/** @type {import('next').NextConfig} */
const isMobileBuild = process.env.BUILD_MODE === 'mobile';
const allowedCorsOrigin = process.env.NEXT_PUBLIC_APP_URL || 'https://bbs.buroqnet.id';

/** @type {import('next').NextConfig} */
const nextConfig = {
    output: isMobileBuild ? 'export' : undefined,
    poweredByHeader: false,
    compress: true,
    experimental: {
        // Hanya ikon/komponen yang dipakai yang masuk bundle (lucide, framer-motion, recharts besar)
        optimizePackageImports: ['lucide-react', 'framer-motion', 'recharts', 'date-fns'],
    },
    images: {
        unoptimized: isMobileBuild,
    },
    // Link APK tetap, nama file unduhan bervesi (app/api/apk/[app]/route.js)
    async rewrites() {
        return {
            beforeFiles: [
                { source: '/billing-app.apk', destination: '/api/apk/admin' },
                { source: '/portal-app.apk', destination: '/api/apk/portal' },
            ],
        };
    },
    async headers() {
        return [
            {
                source: "/:path*",
                headers: [
                    { key: "X-Content-Type-Options", value: "nosniff" },
                    { key: "X-Frame-Options", value: "SAMEORIGIN" },
                    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
                    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
                    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }
                ]
            },
            {
                source: "/api/:path*",
                headers: [
                    { key: "Access-Control-Allow-Origin", value: allowedCorsOrigin },
                    { key: "Access-Control-Allow-Methods", value: "GET,DELETE,PATCH,POST,PUT,OPTIONS" },
                    { key: "Access-Control-Allow-Headers", value: "X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization" },
                    { key: "Vary", value: "Origin" }
                ]
            }
        ]
    }
}

module.exports = nextConfig
