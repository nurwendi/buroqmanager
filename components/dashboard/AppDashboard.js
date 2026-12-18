"use client";

/**
 * Dashboard web yang SAMA dengan dashboard aplikasi Android (admin, teknisi, superadmin).
 * Urutan & isi kartu mengikuti billing-app/src/screens/Dashboard/*DashboardView.tsx:
 * bar atas -> pil pintasan -> panduan -> daftar pelanggan baru -> status pelanggan (donat)
 * -> keuangan bulan ini (+ menunggu) -> status router -> 5 invoice terbaru -> pengaturan & keluar.
 * Superadmin: status server -> status pelanggan -> ringkasan -> menu utama -> pengaturan & keluar.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell, RefreshCw, Activity, TrendingUp, Wallet, DollarSign, AlertCircle, UserPlus, CreditCard,
  ChevronRight, Settings, LogOut, Clock, Server, Users, Map, Megaphone, Ticket, ShieldCheck, Scale,
  ArrowUpRight, Smartphone, Download,
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useLiveEvent } from "@/lib/live-events";
import { invalidateCachedFetch } from "@/lib/cached-fetch";
import { confirmDialog } from "@/lib/notify";
import GettingStarted from "./GettingStarted";
import dynamic from "next/dynamic";
const RevenueChart = dynamic(() => import("./RevenueChart"), { ssr: false });

const ROLE_LABEL = { admin: "ADMINISTRATOR", superadmin: "SUPER ADMIN", manager: "MANAJER", editor: "EDITOR" };
const fmtRp = (n) => `Rp ${Math.round(Number(n) || 0).toLocaleString("id-ID")}`;
const card = "rounded-lg border border-border bg-card";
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
    <div className="mx-auto w-full max-w-6xl space-y-4 pb-6">
      {/* Bar atas: foto, peran & nama, notifikasi */}
      <div className={`${card} flex items-center gap-3 p-3`}>
        <Link href="/app-settings" className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-brand-600 text-lg font-extrabold text-white">
          {me.avatar ? <img src={me.avatar} alt="" className="h-full w-full object-cover" /> : (name || "U").charAt(0).toUpperCase()}
        </Link>
        <div className="min-w-0 flex-1 text-center">
          <p className={`text-[11px] font-extrabold tracking-[0.2em] ${gold}`}>{roleLabel}</p>
          <p className="truncate text-base font-bold text-foreground">{name}</p>
        </div>
        <button type="button" onClick={load} title="Muat ulang" className="flex h-11 w-11 items-center justify-center rounded-full border border-border text-foreground hover:border-brand-500">
          <RefreshCw size={17} className={loading ? "animate-spin" : ""} />
        </button>
        <Link href="/notifications" title="Notifikasi" className="flex h-11 w-11 items-center justify-center rounded-full border border-border text-foreground hover:border-brand-500">
          <Bell size={18} />
        </Link>
      </div>

      {/* Pil pintasan */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <Pill href="/users" label="Semua" badge={s.totalCustomers} active />
        <Pill href="/users?status=online" label="Online" badge={s.pppoeActive} />
        <Pill href="/users?status=offline" label="Offline" badge={s.pppoeOffline} />
        {isAdmin && s.pendingRegistrationsCount > 0 && <Pill href="/users" label="Persetujuan" badge={s.pendingRegistrationsCount} />}
        {isAdmin && <Pill href="/billing" label="Tagihan" badge={s.totalUnpaid > 0 ? "!" : 0} />}
        {(isTech || isSuper) && <Pill href="/maps" label="Peta Pelanggan" icon={Map} />}
        {isSuper && <Pill href="/superadmin/users" label="Semua Pengguna" icon={Users} />}
        {!isSuper && <Pill href="/active" label="Monitor" icon={Activity} />}
      </div>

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
            <section className={`${card} p-5`}>
              <SectionTitle title="Status Pelanggan" href="/superadmin/users" linkLabel="Detail" />
              <Donut online={s.pppoeActive} offline={s.pppoeOffline} total={s.totalCustomers} labels={donutLabels} />
            </section>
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
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            {role === "admin" && <GettingStarted stats={s} />}

            {/* Daftarkan pelanggan baru */}
            <div className={`${card} overflow-hidden`}>
              <Link href="/users?add=1" className="flex items-center gap-3 p-4 hover:bg-brand-500/5">
                <span className="rounded-lg bg-brand-500/15 p-2.5 text-brand-700 dark:text-brand-300"><UserPlus size={20} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-foreground">Daftarkan pelanggan baru</span>
                  <span className="block text-xs text-muted-foreground">
                    {isTech ? "Data dikirim ke admin untuk disetujui" : "Akun PPPoE & data pelanggan dibuat langsung"}
                  </span>
                </span>
                <ChevronRight size={18} className={gold} />
              </Link>
              {s.pendingRegistrationsCount > 0 && (
                <Link href="/users" className="flex items-center gap-2 border-t border-border bg-warning-500/10 px-4 py-2.5 text-sm font-bold text-warning-700 dark:text-warning-400">
                  <Clock size={16} />
                  <span className="flex-1">{s.pendingRegistrationsCount} pendaftaran menunggu persetujuan</span>
                  <ChevronRight size={16} />
                </Link>
              )}
            </div>

            {/* Status pelanggan */}
            <section className={`${card} p-5`}>
              <SectionTitle title="Status Pelanggan" href="/users" linkLabel="Detail" />
              <Donut online={s.pppoeActive} offline={s.pppoeOffline} total={s.totalCustomers} labels={donutLabels} />
            </section>

            {/* Grafik pendapatan bulanan */}
            <RevenueChart data={s.monthlyRevenue} />
          </div>

          <div className="space-y-4">
            {/* Keuangan bulan ini */}
            <div>
              <FinancialWidget
                gross={s.grossRevenue} commission={s.commission} net={s.netRevenue} unpaid={s.totalUnpaid}
                commissionLabel={isTech ? "Komisi Saya" : "Komisi Teknisi"}
                href={isTech ? "/billing/staff" : "/reports/financial"}
              />
              {(s.pendingRegistrationsCount > 0 || s.pendingPaymentsCount > 0) && (
                <div className="mt-3 flex gap-3">
                  {s.pendingRegistrationsCount > 0 && (
                    <StatCard href="/users" title="Persetujuan Pengguna" value={s.pendingRegistrationsCount} subtitle="Menunggu validasi" icon={UserPlus} tone="bg-warning-500/15 text-warning-700 dark:text-warning-400" />
                  )}
                  {s.pendingPaymentsCount > 0 && (
                    <StatCard href="/billing" title="Tagihan Pending" value={s.pendingPaymentsCount} subtitle="Menunggu bayar" icon={CreditCard} tone="bg-brand-500/15 text-brand-700 dark:text-brand-300" />
                  )}
                </div>
              )}
            </div>

            {/* Status router (admin) */}
            {isAdmin && s.routers.length > 0 && (
              <section>
                <SectionTitle title="Status Router" icon={Activity} />
                <div className="space-y-3">
                  {s.routers.map((r) => {
                    const on = r.status === "online";
                    const cpu = r.cpuLoad || 0;
                    const mp = memPct(r.memoryUsed, r.memoryTotal);
                    return (
                      <div key={r.id} className={`${card} p-4`}>
                        <div className="mb-2 flex items-center gap-2">
                          <span className={`h-2.5 w-2.5 rounded-full ${on ? "bg-success-500" : "bg-danger-500"}`} />
                          <span className="font-bold text-foreground">{r.name || "Router"}</span>
                          {on && r.identity && <span className={`text-xs ${gold}`}>{r.identity}</span>}
                          <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-extrabold ${on ? "bg-success-500/15 text-success-600" : "bg-danger-500/15 text-danger-500"}`}>{on ? "Online" : "Offline"}</span>
                        </div>
                        {on && (
                          <div className="space-y-2">
                            <Bar label="CPU Load" value={`${cpu}%`} pct={cpu} color={cpu > 80 ? "var(--danger-500)" : "var(--brand-500)"} />
                            <Bar label={`RAM (${mb(r.memoryUsed)})`} value={`${mp}%`} pct={mp} color="var(--brand-400)" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 5 invoice terbaru (ringkas) */}
            <section className={`${card} p-5`}>
              <SectionTitle title="Invoice Terbaru" subtitle="Transaksi terbayar terakhir" href={isTech ? "/billing/staff" : "/billing"} linkLabel="Semua" />
              {s.recentTransactions.length > 0 ? (
                <div className="divide-y divide-border">
                  {s.recentTransactions.slice(0, 5).map((it) => (
                    <div key={it.id} className="flex items-center gap-3 py-2.5">
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-500/15 text-sm font-extrabold ${gold}`}>
                        {it.customerName ? String(it.customerName).charAt(0).toUpperCase() : "?"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-foreground">{it.customerName}</span>
                        {it.invoiceNumber && <span className="block text-xs text-muted-foreground">{it.invoiceNumber}</span>}
                        <span className="flex items-center gap-1 text-[11px] font-bold text-success-600 dark:text-success-400">
                          <ArrowUpRight size={11} />{String(it.method || "cash").toUpperCase()}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="block rounded-md bg-success-500/10 px-2 py-0.5 text-sm font-bold text-success-700 dark:text-success-400">{fmtRp(it.amount)}</span>
                        <span className="block text-xs text-muted-foreground">
                          {new Date(it.date).toLocaleDateString(resolvedLanguage === "en" ? "en-US" : "id-ID", { day: "numeric", month: "short" })}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-4 text-center text-sm text-muted-foreground">Belum ada transaksi</p>
              )}
            </section>

            {/* Banner unduh aplikasi Android */}
            <div className={`${card} p-4`}>
              <div className="flex items-center gap-3">
                <span className="rounded-lg bg-brand-600 p-2.5 text-white"><Smartphone size={20} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-foreground">Aplikasi Android Buroq</span>
                  <span className="block text-xs text-muted-foreground">Unduh APK terbaru untuk pengelola (Manager) maupun pelanggan (Portal).</span>
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <a href="/billing-app.apk" download="billing-app.apk" className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700">
                  <Download size={15} /> Manager APK
                </a>
                <a href="/portal-app.apk" download="portal-app.apk" className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-xs font-bold text-foreground hover:border-brand-500">
                  <Download size={15} /> Portal Pelanggan APK
                </a>
              </div>
            </div>

            {/* Pengaturan & keluar */}
            <div className="space-y-3">
              <MenuRow href="/app-settings" icon={Settings} title="Pengaturan" subtitle="Konfigurasi sistem & aplikasi" />
              <MenuRow onClick={logout} icon={LogOut} title="Keluar" subtitle="Akhiri sesi sekarang" danger />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
