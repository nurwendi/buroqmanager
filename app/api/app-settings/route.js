import { NextResponse } from "next/server";
import db from "@/lib/db";
import { getUserFromRequest } from "@/lib/api-auth";

const SETTINGS_KEY = "app_settings";
// Default background login: foto acak hitam-putih (Picsum).
// "none" disimpan bila superadmin sengaja mematikan semua background (pakai latar bawaan).
const DEFAULT_LOGIN_BG = "/api/random-wallpaper";
const publicLoginBg = (v) => (v === "none" ? "" : v || DEFAULT_LOGIN_BG);

function isSafeAssetUrl(val) {
  if (!val) return true;
  const s = String(val).trim();
  return s.startsWith('/') || s.startsWith('https://') || s.startsWith('http://');
}

export async function GET() {
  try {
    const setting = await db.systemSetting.findUnique({
      where: { key: SETTINGS_KEY },
    });

    if (setting) {
      const parsed = JSON.parse(setting.value);
      return NextResponse.json({
        appName: parsed.appName || "Buroq Billing",
        logoUrl: parsed.logoUrl || "",
        faviconUrl: parsed.faviconUrl || "",
        dashboardBgUrl: parsed.dashboardBgUrl || "",
        loginBgUrl: parsed.loginBgUseBing ? "/api/bing-wallpaper" : publicLoginBg(parsed.loginBgUrl),
        loginBgUseBing: Boolean(parsed.loginBgUseBing || parsed.loginBgUrl === "/api/bing-wallpaper"),
      });
    }

    return NextResponse.json({
      appName: "Buroq Billing",
      logoUrl: "",
      dashboardBgUrl: "",
      loginBgUrl: DEFAULT_LOGIN_BG,
      loginBgUseBing: false,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal membaca pengaturan." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const user = await getUserFromRequest(request);
    // Pengaturan branding global aplikasi hanya boleh diubah oleh Superadmin
    if (!user || user.role !== "superadmin") {
      return NextResponse.json({ error: "Hanya Superadmin yang dapat mengubah tampilan global sistem" }, { status: 403 });
    }

    const body = await request.json();
    const { appName, logoUrl, dashboardBgUrl, loginBgUrl, loginBgUseBing } = body;

    if (!isSafeAssetUrl(logoUrl) || !isSafeAssetUrl(dashboardBgUrl) || (loginBgUrl !== "none" && !isSafeAssetUrl(loginBgUrl))) {
      return NextResponse.json({ error: "URL aset tidak valid" }, { status: 400 });
    }

    const existingRecord = await db.systemSetting.findUnique({
      where: { key: SETTINGS_KEY },
    });

    let currentSettings = {};
    if (existingRecord) {
      currentSettings = JSON.parse(existingRecord.value);
    }

    const useBing =
      loginBgUseBing !== undefined
        ? Boolean(loginBgUseBing)
        : Boolean(currentSettings.loginBgUseBing);

    const resolvedLoginBgUrl = useBing
      ? "/api/bing-wallpaper"
      : loginBgUrl !== undefined
      ? loginBgUrl
      : currentSettings.loginBgUrl === "/api/bing-wallpaper"
      ? ""
      : currentSettings.loginBgUrl || "";

    const settings = {
      ...currentSettings,
      appName: appName ? String(appName).slice(0, 80) : currentSettings.appName || "Buroq Billing",
      logoUrl: logoUrl !== undefined ? logoUrl : currentSettings.logoUrl || "",
      dashboardBgUrl:
        dashboardBgUrl !== undefined
          ? dashboardBgUrl
          : currentSettings.dashboardBgUrl || "",
      loginBgUrl: resolvedLoginBgUrl,
      loginBgUseBing: useBing,
    };

    await db.systemSetting.upsert({
      where: { key: SETTINGS_KEY },
      update: { value: JSON.stringify(settings) },
      create: { key: SETTINGS_KEY, value: JSON.stringify(settings) },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal menyimpan pengaturan." },
      { status: 500 }
    );
  }
}
