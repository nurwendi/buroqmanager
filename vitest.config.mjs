import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
    resolve: {
        alias: { '@': path.resolve(__dirname, '.') },
    },
    test: {
        environment: 'node',
        include: ['tests/**/*.test.js'],
        env: {
            JWT_SECRET: 'test-secret-key-0123456789abcdef',
            WEBHOOK_SECRET: 'test-webhook-secret',
            NODE_ENV: 'test',
        },
    },
});
