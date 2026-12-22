"use client";

/**
 * Dashboard web yang SAMA dengan dashboard aplikasi Android (admin, teknisi, superadmin).
 * Urutan & isi kartu mengikuti billing-app/src/screens/Dashboard/*DashboardView.tsx:
 * Status pelanggan (bar) + keuangan -> tagihan belum dibayar + persetujuan -> grafik & router -> pembayaran terbaru.
 * Superadmin: status server -> status pelanggan -> ringkasan -> menu utama -> pengaturan & keluar.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell, RefreshCw, Search, Activity, TrendingUp, Wallet, DollarSign, AlertCircle, UserPlus, CreditCard,
  ChevronRight, Settings, LogOut, Clock, Server, Users, Map, Megaphone, Ticket, ShieldCheck, Scale,
  ArrowUpRight, Smartphone, Download,
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useLiveEvent } from "@/lib/live-events";
import { invalidateCachedFetch } from "@/lib/cached-fetch";
import { confirmDialog } from "@/lib/notify";
import GettingStarted from "./GettingStarted";

const ROLE_LABEL = { admin: "ADMINISTRATOR", superadmin: "SUPER ADMIN", manager: "MANAJER", editor: "EDITOR" };
const fmtRp = (n) => `Rp ${Math.round(Number(n) || 0).toLocaleString("id-ID")}`;
const card = "rounded-[20px] border border-brand-500/25 bg-card/90 backdrop-blur-sm";
const gold = "text-brand-700 dark:text-brand-300";

async function getJson(url) {
  try {
    const r = await fetch(url, { cache: "no-store" });
    return r.ok ? await r.json() : {};
  } catch {
    return {};
  }
}

function Pill({ href, label, badge, active, icon: Icon }) {
  return (
    <Link
      href={href}
      className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
        active
          ? "border-brand-600 bg-brand-600 text-white"
          : "border-border bg-card text-foreground hover:border-brand-500"
      }`}
    >
      {Icon && <Icon size={15} />}
      {label}
      {badge !== undefined && badge !== null && badge !== 0 && (
        <span className={`rounded-full px-2 text-xs ${active ? "bg-white/25" : "bg-brand-500/15 " + gold}`}>{badge}</span>
      )}
    </Link>
  );
}

function SectionTitle({ title, subtitle, href, linkLabel, icon: Icon }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div>
        <h3 className="flex items-center gap-2 text-base font-bold text-foreground">
          {Icon && <Icon size={18} className={gold} />}
          {title}
        </h3>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      {href && (
        <Link href={href} className={`text-xs font-extrabold ${gold}`}>
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

function Donut({ online, offline, total, labels }) {
  const sum = Math.max(online + offline, 0);
  const r = 70, c = 2 * Math.PI * r;
  const onLen = sum > 0 ? (online / sum) * c : 0;
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-center sm:gap-10">
      <div className="relative h-44 w-44">
        <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90">
          <circle cx="90" cy="90" r={r} fill="none" strokeWidth="18" className="stroke-neutral-200 dark:stroke-neutral-800" />
          {sum > 0 && <circle cx="90" cy="90" r={r} fill="none" strokeWidth="18" stroke="var(--danger-400)" />}
          {onLen > 0 && (
            <circle cx="90" cy="90" r={r} fill="none" strokeWidth="18" stroke="var(--success-400)"
              strokeDasharray={`${onLen} ${c - onLen}`} />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-extrabold text-foreground">{total}</span>
          <span className="text-xs text-muted-foreground">{labels.all}</span>
        </div>
      </div>
      <div className="space-y-3">
        {[[labels.online, online, "bg-success-400"], [labels.offline, offline, "bg-danger-400"]].map(([l, v, dot]) => (
          <div key={l} className="flex items-center gap-3">
            <span className={`h-3 w-3 rounded-full ${dot}`} />
            <span className="w-20 text-sm text-muted-foreground">{l}</span>
            <span className="text-lg font-bold text-foreground">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function FinancialWidget({ gross, commission, net, unpaid, commissionLabel, href }) {
  return (
    <Link href={href} className="relative block overflow-hidden rounded-lg bg-gradient-to-br from-brand-700 via-brand-600 to-brand-400 p-5 text-white">
      <TrendingUp size={120} strokeWidth={1.5} className="pointer-events-none absolute -right-4 -top-4 text-white/10" />
      <div className="flex items-center gap-2">
        <span className="rounded-md bg-white/20 p-1.5"><TrendingUp size={18} /></span>
        <span className="text-sm font-semibold text-white/85">Keuangan Bulan Ini</span>
        <span className="ml-auto text-xs text-white/50">Ketuk untuk detail</span>
      </div>
      <p className="mt-3 text-3xl font-extrabold">{fmtRp(gross)}</p>
      <p className="text-xs text-white/60">Total Pendapatan</p>
      <div className="my-4 h-px bg-white/15" />
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          [Wallet, "bg-success-500/25 text-success-300", fmtRp(commission), commissionLabel, ""],
          [DollarSign, "bg-white/15 text-white", fmtRp(net), "Pendapatan Bersih", ""],
          [AlertCircle, "bg-warning-500/25 text-warning-300", fmtRp(unpaid), "Belum Bayar", "text-warning-300"],
        ].map(([Icon, ic, val, label, vc]) => (
          <div key={label} className="flex flex-col items-center">
            <span className={`mb-1 rounded-lg p-1.5 ${ic}`}><Icon size={14} /></span>
            <span className={`text-sm font-bold ${vc}`}>{val}</span>
            <span className="truncate text-xs text-white/55">{label}</span>
          </div>
        ))}
      </div>
    </Link>
  );
}

function StatCard({ href, title, value, subtitle, icon: Icon, tone }) {
  return (
    <Link href={href} className={`${card} flex flex-1 items-center gap-3 p-4 hover:border-brand-500`}>
      <span className={`rounded-lg p-2 ${tone}`}><Icon size={18} /></span>
      <span className="min-w-0">
        <span className="block text-xs text-muted-foreground">{title}</span>
        <span className="block text-xl font-bold text-foreground">{value}</span>
        <span className="block text-xs text-muted-foreground">{subtitle}</span>
      </span>
    </Link>
  );
}

function MenuRow({ href, onClick, icon: Icon, title, subtitle, danger }) {
  const inner = (
    <>
      <span className={`rounded-lg p-2.5 ${danger ? "bg-danger-500/15 text-danger-500" : "bg-neutral-100 text-foreground dark:bg-white/10"}`}>
        <Icon size={20} />
      </span>
      <span className="ml-3 min-w-0 flex-1 text-left">
        <span className={`block text-sm font-bold ${danger ? "text-danger-500" : "text-foreground"}`}>{title}</span>
        <span className={`block text-xs ${danger ? "text-danger-600 dark:text-danger-400" : "text-muted-foreground"}`}>{subtitle}</span>
      </span>
      <ChevronRight size={18} className={danger ? "text-danger-500" : gold} />
    </>
  );
  const cls = `${card} flex w-full items-center p-4 transition-colors hover:border-brand-500 ${danger ? "border-danger-500/30" : ""}`;
  return href ? <Link href={href} className={cls}>{inner}</Link> : <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}

function Bar({ label, value, pct, color }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-bold" style={{ color }}>{value}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-neutral-200 dark:bg-white/10">
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, pct))}%`, background: color }} />
      </div>
    </div>
  );
}

// --- Komponen gaya "Hitam Emas" ---
function Kpi({ label, value, sub, subTone = "text-muted-foreground", tone, warn, href, children }) {
  const cls = `block rounded-[20px] border p-5 transition-colors ${warn ? "border-warning-500/40 bg-warning-500/[0.06] hover:border-warning-500/70" : "border-brand-500/25 bg-card/90 hover:border-brand-500/50"}`;
  const body = (
    <>
      <div className={`text-[13px] ${warn ? "text-warning-600 dark:text-warning-400" : "text-muted-foreground"}`}>{label}</div>
      <div className={`mt-1.5 text-[28px] font-semibold leading-tight tabular-nums ${tone || "text-foreground"}`}>{value}</div>
      {children}
      {sub && <div className={`mt-2 text-xs ${subTone}`}>{sub}</div>}
    </>
  );
  return href ? <Link href={href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

function GoldLineChart({ data }) {
  const pts = (data || []).slice(-6);
  if (pts.length < 2) return <p className="py-16 text-center text-sm text-muted-foreground">Belum ada data pendapatan</p>;
  const vals = pts.map((d) => Number(d.revenue) || 0);
  const max = Math.max(...vals, 1);
  const W = 600, H = 170, top = 20, bottom = 150;
  const xy = vals.map((v, i) => [Math.round((i / (vals.length - 1)) * W), Math.round(bottom - (v / max) * (bottom - top))]);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
  const [lx, ly] = xy[xy.length - 1];
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 h-[200px] w-full" preserveAspectRatio="none" role="img" aria-label={`Grafik pendapatan ${pts[0].name} sampai ${pts[pts.length - 1].name}`}>
        <defs><linearGradient id="goldFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--brand-400)" stopOpacity=".35" /><stop offset="1" stopColor="var(--brand-400)" stopOpacity="0" /></linearGradient></defs>
        <g stroke="currentColor" className="text-foreground/10"><path d={`M0 ${top}H${W}M0 ${(top + bottom) / 2}H${W}M0 ${bottom}H${W}`} /></g>
        <path d={`${line} L${W} ${H} L0 ${H} Z`} fill="url(#goldFill)" />
        <path d={line} fill="none" stroke="var(--brand-300)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        <circle cx={lx} cy={ly} r="5" fill="var(--brand-300)" />
      </svg>
      <div className="flex justify-between text-xs text-muted-foreground">
        {pts.map((d, i) => <span key={i} className={i === pts.length - 1 ? "text-brand-600 dark:text-brand-300" : ""}>{d.name}</span>)}
      </div>
    </>
  );
}


// --- Kartu selaras dashboard aplikasi ---
const rpShort = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1e9) return `Rp ${(v / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 1 })} M`;
  if (Math.abs(v) >= 1e6) return `Rp ${(v / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`;
  return fmtRp(v);
};

function StatusCard({ total, online, offline, href, onlineHref, offlineHref }) {
  const sum = Math.max(online + offline, 0);
  const pct = sum > 0 ? Math.round((online / sum) * 100) : 0;
  return (
    <section className="rounded-[20px] border border-brand-500/40 bg-card/90 p-5">
      <div className="flex items-baseline justify-between">
        <h2 className="text-base font-semibold text-foreground">Status pelanggan</h2>
        <Link href={href} className={`text-[13px] ${gold}`}>Detail ›</Link>
      </div>
      <div className="mt-2.5 flex items-baseline gap-2"><span className="text-[32px] font-semibold tabular-nums text-foreground">{total}</span><span className="text-[13px] text-muted-foreground">pelanggan terdaftar</span></div>
      <div role="img" aria-label={`${online} online, ${offline} offline`} className={`mt-3 flex h-3.5 overflow-hidden rounded-full ${offline > 0 ? "bg-danger-400" : "bg-foreground/10"}`}>
        {online > 0 && <div className="bg-success-400" style={{ width: `${sum > 0 ? (online / sum) * 100 : 0}%` }} />}
      </div>
      <div className="mt-3 flex flex-wrap gap-6 text-[13px]">
        <Link href={onlineHref} className="flex items-center gap-2 hover:underline"><span className="h-2.5 w-2.5 rounded-full bg-success-400" /><span className="text-muted-foreground">Online</span><b className="text-[15px] tabular-nums text-foreground">{online}</b></Link>
        <Link href={offlineHref} className="flex items-center gap-2 hover:underline"><span className="h-2.5 w-2.5 rounded-full bg-danger-400" /><span className="text-muted-foreground">Offline</span><b className="text-[15px] tabular-nums text-foreground">{offline}</b></Link>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{sum > 0 ? `${pct}% pelanggan sedang online` : "Belum ada data koneksi"}</p>
    </section>
  );
}

function MoneyCell({ label, value, tone }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div title={fmtRp(value)} className={`mt-1 cursor-help text-xl font-semibold tabular-nums ${tone || "text-foreground"}`}>{rpShort(value)}</div>
    </div>
  );
}

export default function AppDashboard() {
  const { resolvedLanguage } = useLanguage();
  const router = useRouter();
  const [me, setMe] = useState(null);
  const [s, setS] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const meRes = await getJson("/api/auth/me");
    const user = meRes?.user || null;
    setMe(user);
    if (!user) { setLoading(false); return; }
    const role = String(user.role || "").toLowerCase();
    const [dash, bill, admin, regs] = await Promise.all([
      getJson("/api/dashboard/stats"),
      role === "superadmin" ? Promise.resolve({}) : getJson("/api/billing/stats"),
      role === "admin" || role === "superadmin" ? getJson("/api/admin/stats") : Promise.resolve({}),
      getJson("/api/registrations?count=1"),
    ]);
    const total = dash.totalCustomers ?? admin.totalCustomers ?? 0;
    const active = dash.pppoeActive ?? 0;
    setS({
      ...dash,
      totalCustomers: total,
      pppoeActive: active,
      pppoeOffline: dash.pppoeOffline ?? Math.max(0, total - active),
      isolatedCount: dash.isolatedCount || 0,
      staffWithoutPhone: Array.isArray(admin.staffWithoutPhone) ? admin.staffWithoutPhone : [],
      grossRevenue: bill.grossRevenue ?? 0,
      netRevenue: bill.netRevenue ?? 0,
      commission: role === "admin" || role === "manager" ? (bill.staffCommission ?? 0) : (bill.myCommission ?? bill.staffCommission ?? 0),
      totalUnpaid: bill.totalUnpaid ?? 0,
      recentTransactions: bill.recentTransactions || [],
      monthlyRevenue: bill.monthlyRevenue || [],
      pendingRegistrationsCount: typeof regs?.count === "number" ? regs.count : (admin.pendingRegistrationsCount ?? 0),
      pendingPaymentsCount: admin.pendingPaymentsCount ?? bill.pendingCount ?? 0,
      routers: dash.routers || [],
    });
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);
  // Tekan "/" untuk langsung mencari pelanggan
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const el = document.getElementById("dash-search");
      if (el) { e.preventDefault(); el.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  useLiveEvent("status", () => { if (typeof document === "undefined" || !document.hidden) load(); });

  const logout = async () => {
    if (!(await confirmDialog("Keluar dari akun ini?"))) return;
    invalidateCachedFetch();
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  };

  if (!me || !s) {
    return <div className="flex h-64 items-center justify-center text-muted-foreground">{loading ? "Memuat..." : "Gagal memuat dashboard."}</div>;
  }

  const role = String(me.role || "").toLowerCase();
  const isSuper = role === "superadmin";
  const isAdmin = role === "admin" || role === "manager";
  const isTech = !isSuper && !isAdmin;
  const roleLabel = ROLE_LABEL[role] || "TEKNISI";
  const name = me.fullName || me.username;
  const donutLabels = { all: "Semua", online: "Online", offline: "Offline" };
  const memPct = (u, t) => (t > 0 ? Math.round((u / t) * 100) : 0);
  const mb = (b) => (b > 0 ? `${(b / 1048576).toFixed(0)} MB` : "0 MB");
  const gb = (b) => (b > 0 ? `${(b / 1073741824).toFixed(1)} GB` : "0 GB");

  return (
    <div className="w-full space-y-4 pb-6">
      {/* Kepala halaman */}
      <header className="flex flex-wrap items-center gap-3.5">
        <div className="min-w-[240px] flex-1">
          <p className={`text-xs font-semibold tracking-[0.24em] ${gold}`}>{roleLabel}{isTech && me.staffNumber ? ` · ID ${me.staffNumber}` : ""}</p>
          <h1 className="mt-1.5 text-[28px] font-semibold leading-tight text-foreground">Dashboard</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Halo, {name} · {new Date().toLocaleDateString("id-ID", { month: "long", year: "numeric" })}
            <button type="button" onClick={load} className="ml-2 inline-flex items-center gap-1 align-middle hover:text-foreground" aria-label="Muat ulang">
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            </button>
          </p>
        </div>
        <form role="search" onSubmit={(e) => { e.preventDefault(); const q = new FormData(e.currentTarget).get("q"); router.push(`${isSuper ? "/superadmin/users" : "/users"}${q ? `?q=${encodeURIComponent(q)}` : ""}`); }}
          className="flex h-11 w-full items-center gap-2 rounded-xl border border-brand-500/25 bg-card/60 px-3.5 text-[13px] text-muted-foreground sm:w-[300px]">
          <Search size={16} aria-hidden="true" />
          <input id="dash-search" name="q" type="search" aria-label="Cari pelanggan" placeholder="Cari nama, ID, nomor HP…" className="min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground" />
          <kbd title="Tekan / untuk mencari" className={`hidden rounded-md border border-brand-500/40 px-1.5 text-[11px] font-semibold sm:inline ${gold}`}>/</kbd>
        </form>
        {!isSuper && (
          <Link href={isTech ? "/billing/staff" : "/billing?pay=1"} className={`inline-flex h-11 items-center gap-2 rounded-xl border border-brand-500/45 px-4 text-sm font-semibold ${gold}`}>
            <Wallet size={17} aria-hidden="true" /> Catat pembayaran
          </Link>
        )}
        {!isSuper && (
          <Link href="/users?add=1" className="inline-flex h-11 items-center rounded-xl px-5 text-sm font-semibold text-black" style={{ background: "linear-gradient(135deg,var(--brand-300),var(--brand-600))" }}>
            + Pelanggan baru
          </Link>
        )}
      </header>

      {isSuper ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            {/* Status server */}
            <section className={`${card} p-5`}>
              <SectionTitle title="Status Server" icon={Server} />
              <div className="space-y-3">
                <Bar label="Beban CPU" value={`${s.serverCpuLoad ?? 0}%`} pct={s.serverCpuLoad ?? 0} color="var(--brand-500)" />
                <Bar label="Pemakaian RAM" value={`${memPct(s.serverMemoryUsed, s.serverMemoryTotal)}%`} pct={memPct(s.serverMemoryUsed, s.serverMemoryTotal)} color="var(--brand-400)" />
                <p className="text-xs text-muted-foreground">Terpakai: {gb(s.serverMemoryUsed)} / {gb(s.serverMemoryTotal)}</p>
              </div>
            </section>
            <StatusCard total={s.totalCustomers} online={s.pppoeActive} offline={s.pppoeOffline} href="/superadmin/users" onlineHref="/active" offlineHref="/superadmin/users" />
            <div className="flex gap-3">
              <StatCard href="/superadmin/users" title="Total Admin" value={s.adminCount ?? 0} subtitle="Akun admin" icon={ShieldCheck} tone="bg-brand-500/15 text-brand-700 dark:text-brand-300" />
              <StatCard href="/superadmin/users" title="Semua Pelanggan" value={s.totalCustomers} subtitle="Seluruh admin" icon={Users} tone="bg-success-500/15 text-success-700 dark:text-success-400" />
            </div>
          </div>
          <div className="space-y-3">
            <h3 className="text-base font-bold text-foreground">Menu Utama</h3>
            <MenuRow href="/active" icon={Activity} title="Monitor" subtitle="Pantau koneksi PPPoE" />
            <MenuRow href="/superadmin/users" icon={Users} title="Pelanggan" subtitle="Lihat & kelola pelanggan" />
            <MenuRow href="/maps" icon={Map} title="Peta Pelanggan" subtitle="Lokasi pelanggan di peta" />
            <MenuRow href="/system-users" icon={ShieldCheck} title="Semua Pengguna" subtitle="Seluruh pengguna sistem" />
            <MenuRow href="/notifications" icon={Megaphone} title="Broadcast Pesan" subtitle="Kirim pesan massal" />
            <MenuRow href="/users" icon={UserPlus} title="Persetujuan Pengguna" subtitle="Menunggu validasi" />
            <MenuRow href="/tickets" icon={Ticket} title="Tiket" subtitle="Keluhan pelanggan" />
            <MenuRow href="/health" icon={Activity} title="Kesehatan Sistem" subtitle="Router, database, backup, notifikasi" />
            <MenuRow href="/reconcile" icon={Scale} title="Cek Selisih Data" subtitle="Akun router vs data billing" />
            <MenuRow href="/app-settings" icon={Settings} title="Pengaturan" subtitle="Konfigurasi utama sistem" />
            <MenuRow onClick={logout} icon={LogOut} title="Keluar" subtitle="Akhiri sesi sekarang" danger />
          </div>
        </div>
      ) : (
        <>
          {role === "admin" && <GettingStarted stats={s} />}

          {/* Teknisi: nomor HP sendiri belum diisi (dicetak di struk) */}
          {isTech && me && !String(me.phone || "").trim() && (
            <div className="flex items-start gap-3 rounded-[20px] border border-warning-500/45 bg-warning-500/[0.07] p-4">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warning-500/20 text-sm font-bold text-warning-600 dark:text-warning-400">!</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground">Nomor HP Anda belum diisi</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">Nomor HP teknisi dicetak di struk pembayaran. Minta admin melengkapinya di halaman pengguna.</span>
              </span>
            </div>
          )}

          {/* Pengingat: teknisi tanpa nomor HP (nomor dicetak di struk) */}
          {s.staffWithoutPhone?.length > 0 && (
            <Link href="/system-users" className="flex items-start gap-3 rounded-[20px] border border-warning-500/45 bg-warning-500/[0.07] p-4 transition-colors hover:border-warning-500/70">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warning-500/20 text-sm font-bold text-warning-600 dark:text-warning-400">!</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground">{s.staffWithoutPhone.length} teknisi belum mengisi nomor HP</span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  Nomor HP teknisi dicetak di struk pembayaran. Lengkapi: {s.staffWithoutPhone.slice(0, 4).map((u) => u.fullName || u.username).join(", ")}{s.staffWithoutPhone.length > 4 ? ` dan ${s.staffWithoutPhone.length - 4} lainnya` : ""}
                </span>
              </span>
              <span className={`shrink-0 text-[13px] ${gold}`}>Lengkapi ›</span>
            </Link>
          )}

          {/* 1. Status pelanggan + keuangan (urutan sama dengan aplikasi) */}
          <section className="grid gap-4 lg:grid-cols-2">
            <StatusCard total={s.totalCustomers} online={s.pppoeActive} offline={s.pppoeOffline} href="/users" onlineHref="/users?status=online" offlineHref="/users?status=offline" />
            <section className={`${card} p-5`}>
              <div className="flex items-baseline justify-between">
                <h2 className="text-base font-semibold text-foreground">Keuangan bulan ini</h2>
                <Link href={isTech ? "/billing/staff" : "/reports/financial"} className={`text-[13px] ${gold}`}>Laporan ›</Link>
              </div>
              <div className="mt-3.5 grid grid-cols-3 gap-3">
                <MoneyCell label="Pendapatan" value={s.grossRevenue} tone="text-brand-600 dark:text-brand-300" />
                <MoneyCell label={isTech ? "Fee saya" : "Fee teknisi"} value={s.commission} />
                <MoneyCell label="Laba bersih" value={s.netRevenue} tone="text-success-600 dark:text-success-400" />
              </div>
              <p className="mt-3.5 text-xs text-muted-foreground">Arahkan kursor ke angka untuk nilai lengkap</p>
            </section>
          </section>

          {/* 2. Perlu ditindaklanjuti: tagihan belum dibayar + persetujuan */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(() => {
              const all = (s.grossRevenue || 0) + (s.totalUnpaid || 0);
              const pct = all > 0 ? Math.round(((s.grossRevenue || 0) / all) * 100) : 0;
              return (
                <Link href={isTech ? "/billing/staff" : "/billing"} className="block rounded-[20px] border border-warning-500/45 bg-warning-500/[0.07] p-5 transition-colors hover:border-warning-500/70">
                  <div className="flex items-center justify-between"><span className="text-[13px] font-semibold text-warning-700 dark:text-warning-400">Tagihan belum dibayar</span><span className={`text-[13px] ${gold}`}>Lihat ›</span></div>
                  <div title={fmtRp(s.totalUnpaid)} className="mt-2 text-[28px] font-semibold tabular-nums text-warning-600 dark:text-warning-400">{rpShort(s.totalUnpaid)}</div>
                  <div className="mt-1.5 flex justify-between text-xs"><span className="text-muted-foreground">{s.pendingPaymentsCount ? `${s.pendingPaymentsCount} tagihan` : " "}</span>{all > 0 && <span className={`font-semibold ${gold}`}>{pct}% terkumpul</span>}</div>
                  {all > 0 && <div className="mt-2 h-1.5 rounded-full bg-foreground/10"><div className="h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} /></div>}
                </Link>
              );
            })()}
            <Link href="/users" className={`block rounded-[20px] border p-5 transition-colors ${s.pendingRegistrationsCount > 0 ? "border-danger-500/50 hover:border-danger-500/80" : "border-brand-500/25 hover:border-brand-500/50"} bg-card/90`}>
              <div className="flex items-center gap-2"><span className="flex-1 text-[13px] font-semibold text-foreground">Persetujuan</span>{s.pendingRegistrationsCount > 0 && <span className="flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-danger-500 px-1.5 text-xs font-bold text-white">{s.pendingRegistrationsCount > 99 ? "99+" : s.pendingRegistrationsCount}</span>}</div>
              <div className={`mt-2 text-[28px] font-semibold tabular-nums ${s.pendingRegistrationsCount > 0 ? "text-danger-500" : "text-foreground"}`}>{s.pendingRegistrationsCount || 0}</div>
              <div className="mt-1.5 text-xs text-muted-foreground">{s.pendingRegistrationsCount > 0 ? "pendaftaran & perubahan menunggu persetujuan" : "tidak ada yang menunggu"}</div>
            </Link>
            <Link href="/isolir" className="block rounded-[20px] border border-brand-500/25 bg-card/90 p-5 transition-colors hover:border-brand-500/50 sm:col-span-2 lg:col-span-1">
              <div className="flex items-center justify-between"><span className="text-[13px] font-semibold text-foreground">Terisolir</span><span className={`text-[13px] ${gold}`}>Lihat ›</span></div>
              <div className={`mt-2 text-[28px] font-semibold tabular-nums ${s.isolatedCount > 0 ? "text-danger-500" : "text-foreground"}`}>{s.isolatedCount || 0}</div>
              <div className="mt-1.5 text-xs text-muted-foreground">{s.isolatedCount > 0 ? "pelanggan diblokir karena tunggakan" : "tidak ada pelanggan terisolir"}</div>
            </Link>
          </section>

          {/* Grafik + router */}
          <section className="grid gap-4 xl:grid-cols-3">
            <div className={`${card} p-5 xl:col-span-2`}>
              <div className="flex items-baseline justify-between">
                <h2 className="text-base font-semibold text-foreground">Pendapatan 6 bulan</h2>
                {!isTech && <Link href="/reports/financial" className={`text-[13px] ${gold}`}>Laporan lengkap</Link>}
              </div>
              <GoldLineChart data={s.monthlyRevenue} />
            </div>
            <div className={`${card} flex flex-col gap-3.5 p-5`}>
              <h2 className="text-base font-semibold text-foreground">Status router</h2>
              {s.routers.length === 0 && <p className="text-sm text-muted-foreground">Belum ada router.</p>}
              {s.routers.slice(0, 6).map((r) => {
                const on = r.status === "online";
                return (
                  <div key={r.id} className="flex items-center gap-2.5 text-sm">
                    <span className={`h-2 w-2 rounded-full ${on ? "bg-success-500" : "bg-danger-500"}`} />
                    <span className="flex-1 truncate text-foreground">{r.name || "Router"}</span>
                    <span className={`text-xs ${on ? "text-muted-foreground" : "text-danger-500"}`}>{on ? `CPU ${r.cpuLoad || 0}% · RAM ${memPct(r.memoryUsed, r.memoryTotal)}%` : "Offline"}</span>
                  </div>
                );
              })}
              {isAdmin && <Link href="/routers" className={`mt-auto text-[13px] ${gold}`}>Semua router</Link>}
            </div>
          </section>

          {/* Pembayaran terbaru */}
          <section className={`${card} p-5`}>
            <div className="mb-2.5 flex items-baseline justify-between">
              <h2 className="text-base font-semibold text-foreground">Pembayaran terbaru</h2>
              <Link href={isTech ? "/billing/staff" : "/billing"} className={`text-[13px] ${gold}`}>Semua tagihan</Link>
            </div>
            {s.recentTransactions.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="px-2 py-2 font-medium">Pelanggan</th>
                      <th className="px-2 py-2 font-medium">Invoice</th>
                      <th className="px-2 py-2 font-medium">Periode</th>
                      <th className="px-2 py-2 font-medium">Metode</th>
                      <th className="px-2 py-2 font-medium">Teknisi</th>
                      <th className="px-2 py-2 text-right font-medium">Jumlah</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.recentTransactions.slice(0, 8).map((it) => (
                      <tr key={it.id} className="border-t border-foreground/[0.06]">
                        <td className="px-2 py-3 text-foreground">{it.customerName || "-"}</td>
                        <td className="px-2 py-3 text-muted-foreground">{it.invoiceNumber || "-"}</td>
                        <td className="px-2 py-3 text-foreground">{it.month !== undefined && it.year ? new Date(it.year, it.month, 1).toLocaleDateString(resolvedLanguage === "en" ? "en-US" : "id-ID", { month: "short", year: "numeric" }) : (it.date ? new Date(it.date).toLocaleDateString("id-ID", { day: "numeric", month: "short" }) : "-")}</td>
                        <td className="px-2 py-3 text-foreground">{String(it.method || "cash").toLowerCase() === "cash" ? "Tunai" : String(it.method).toLowerCase() === "transfer" ? "Transfer" : String(it.method || "-")}</td>
                        <td className="px-2 py-3 text-foreground">{it.staffName || "-"}</td>
                        <td className={`px-2 py-3 text-right font-semibold tabular-nums ${gold}`}>{fmtRp(it.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">Belum ada transaksi</p>
            )}
          </section>

          {/* Unduh aplikasi Android (web saja) */}
          <section className={`${card} flex flex-wrap items-center gap-3 p-4`}>
            <Smartphone size={20} className={gold} aria-hidden="true" />
            <span className="min-w-[200px] flex-1 text-sm text-foreground">Aplikasi Android Buroq <span className="text-muted-foreground">· untuk pengelola dan pelanggan</span></span>
            <a href="/billing-app.apk" download="billing-app.apk" className="inline-flex items-center gap-2 rounded-xl border border-brand-500/40 px-4 py-2 text-xs font-bold text-foreground hover:border-brand-500"><Download size={14} /> Manager APK</a>
            <a href="/portal-app.apk" download="portal-app.apk" className="inline-flex items-center gap-2 rounded-xl border border-brand-500/25 px-4 py-2 text-xs font-bold text-foreground hover:border-brand-500"><Download size={14} /> Portal APK</a>
          </section>
        </>
      )}
    </div>
  );
}
