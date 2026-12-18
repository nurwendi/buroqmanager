import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Background login acak hitam-putih dari Picsum (picsum.photos).
 * GET /api/random-wallpaper?w=1080&h=1920  -> redirect ke foto acak grayscale.
 * Klien menambahkan ?t=<waktu> agar setiap buka halaman login fotonya berbeda.
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const clamp = (v, def) => {
    const n = parseInt(searchParams.get(v) || "", 10);
    return Number.isFinite(n) ? Math.min(Math.max(n, 320), 2560) : def;
  };
  const w = clamp("w", 1920);
  const h = clamp("h", 1080);
  const seed = Math.random().toString(36).slice(2, 10);
  const res = NextResponse.redirect(`https://picsum.photos/seed/${seed}/${w}/${h}?grayscale`, 302);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
