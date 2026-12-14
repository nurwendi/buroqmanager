import { vi } from 'vitest';

/** Penghitung invoice tiruan yang berperilaku seperti database (atomik per kunci). */
export function counterModel() {
    const rows = new Map();
    const key = (w) => `${w.ownerKey_year.ownerKey}|${w.ownerKey_year.year}`;
    return {
        rows,
        findUnique: vi.fn(async ({ where }) => rows.get(key(where)) || null),
        create: vi.fn(async ({ data }) => {
            const k = `${data.ownerKey}|${data.year}`;
            if (rows.has(k)) { const e = new Error('unique'); e.code = 'P2002'; throw e; }
            rows.set(k, { ...data }); return { ...data };
        }),
        update: vi.fn(async ({ where, data }) => {
            const r = rows.get(key(where)); r.last += data.last.increment; return { ...r };
        }),
    };
}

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
        invoiceCounter: counterModel(),
        $transaction: vi.fn(async (arg) => (typeof arg === 'function' ? arg(this) : Promise.all(arg))),
    };
}

export function jsonRequest(url, body, headers = {}) {
    return new Request(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
}
