/**
 * SATU-SATUNYA rumus status pelanggan PPPoE (Total / Online / Offline), dipakai oleh dashboard web,
 * dashboard aplikasi, widget Android, dan halaman PPPoE agar angkanya selalu sama.
 *
 * - Total   = akun PPPoE (secret) unik di router yang terjangkau, sesuai cakupan user.
 *             Nama dibandingkan tanpa beda huruf besar/kecil; akun yang sama di dua router (atau dua entri
 *             router yang menunjuk alamat yang sama) dihitung SATU kali.
 * - Online  = akun di atas yang sedang punya sesi aktif di router mana pun.
 * - Offline = Total - Online  (selalu, sehingga Online + Offline = Total).
 *
 * @param {Array<{ data?: { online?: boolean, secrets?: Array<{name?: string}>, active?: Array<{name?: string}> } }>} routerResults
 * @param {Set<string>|null} allowed  nama (huruf kecil) yang boleh dihitung; null = semua secret di router cakupan
 */
export function summarizePppoeStatus(routerResults, allowed = null) {
    const status = new Map(); // nama -> online?
    const isolated = new Set(); // akun berprofil DROP/ISOLIR atau dinonaktifkan
    let reachableRouters = 0;
    for (const item of routerResults || []) {
        const data = item?.data;
        if (!data?.online) continue;
        reachableRouters++;
        const active = new Set((data.active || []).map((a) => String(a?.name || '').toLowerCase()).filter(Boolean));
        for (const s of data.secrets || []) {
            const name = String(s?.name || '').toLowerCase();
            if (!name || (allowed && !allowed.has(name))) continue;
            status.set(name, Boolean(status.get(name)) || active.has(name));
            const prof = String(s?.profile || '').toLowerCase();
            if (prof === 'drop' || prof === 'isolir' || String(s?.disabled) === 'true') isolated.add(name);
        }
    }
    let online = 0;
    for (const v of status.values()) if (v) online++;
    return { total: status.size, online, offline: status.size - online, isolated: isolated.size, reachableRouters };
}
