import { vi } from 'vitest';

/** Database tiruan sederhana: setiap model.method adalah vi.fn yang bisa diatur per tes. */
export function makeDb() {
    const model = () => ({
        findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn(), createMany: vi.fn().mockResolvedValue({ count: 0 }),
        count: vi.fn().mockResolvedValue(0), delete: vi.fn(), deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        upsert: vi.fn(),
    });
    return {
        payment: model(), customer: model(), user: model(), commission: model(),
        registration: model(), log: model(), loginAttempt: model(), paymentGatewayConfig: model(),
        $transaction: vi.fn(async (arg) => (typeof arg === 'function' ? arg(this) : Promise.all(arg))),
    };
}

export function jsonRequest(url, body, headers = {}) {
    return new Request(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
}
