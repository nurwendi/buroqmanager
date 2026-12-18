"use client";

import { cachedFetch, invalidateCachedFetch } from '@/lib/cached-fetch';
import { notify, confirmDialog } from '@/lib/notify';
import { useState, useEffect } from "react";
import {
  Upload,
  Save,
  User,
  Key,
  Image as ImageIcon,
  Palette,
  Clock,
  Gauge,
  Globe,
  LogOut,
  Monitor,
  Camera,
  MapPin,
  Phone,
  Mail,
  CreditCard,
  Zap,
  Calendar,
  Play,
  ClipboardList,
  Sun,
  Moon,
  Shield,
  FileText,
  Database,
  Smartphone,
  Download,
  Copy,
  Check,
  ExternalLink,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";
import { useDashboard } from "@/contexts/DashboardContext";
import { useTheme, accentColors } from "@/contexts/ThemeContext";
import { motion } from '@/lib/motion';
import PaymentGatewaySettings from "@/components/settings/PaymentGatewaySettings";
import InvoiceSettings from "@/components/settings/InvoiceSettings";
import BackupSettings from "@/components/settings/BackupSettings";
import HeaderBanner from '@/components/HeaderBanner';
import Select from '@/components/ui/form-select';
import ProfileTab from '@/components/app-settings/ProfileTab';
import AppearanceTab from '@/components/app-settings/AppearanceTab';
import AutomationTab from '@/components/app-settings/AutomationTab';
import DisplayPreferencesSection from '@/components/app-settings/DisplayPreferencesSection';
import SessionSecuritySection from '@/components/app-settings/SessionSecuritySection';
import DashboardSettingsSection from '@/components/app-settings/DashboardSettingsSection';
import LogSettingsSection from '@/components/app-settings/LogSettingsSection';
import ChangePasswordSection from '@/components/app-settings/ChangePasswordSection';

export default function AppSettingsPage() {
  const { language, setLanguage, t } = useLanguage();
  const { theme, updateTheme, setAccentColor } = useTheme();

  const modes = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ];

  const { preferences: contextPreferences, updatePreferences } = useDashboard(); // Rename context pref

  const router = useRouter();

  const [userRole, setUserRole] = useState(null);
  const [activeTab, setActiveTab] = useState("profile");

  // Define restricted roles (Everyone except Superadmin)
  // const isRestricted = userRole !== 'superadmin';

  const isSuperAdmin = userRole === "superadmin";
  const isAdminOrOwner = userRole === "admin" || userRole === "superadmin";

  const tabs = [
    { id: "profile", label: t("appSettings.userProfile"), icon: User },
    {
      id: "appearance",
      label: t("appSettings.appearance"),
      icon: Palette,
      hidden: !isSuperAdmin,
    },
    {
      id: "payment",
      label: t("appSettings.paymentGateway"),
      icon: CreditCard,
      hidden: !isAdminOrOwner,
    },
    {
      id: "automation",
      label: t("appSettings.billingAutomation"),
      icon: Zap,
      hidden: !isAdminOrOwner,
    },
    {
      id: "system",
      label: t("appSettings.general"),
      icon: Gauge,
      hidden: !isSuperAdmin,
    },
    {
      id: "invoice",
      label: t("sidebar.invoiceSettings"),
      icon: FileText,
      hidden: !isSuperAdmin,
    },
    {
      id: "security",
      label: t("appSettings.securitySettings"),
      icon: Shield,
      hidden: !isSuperAdmin,
    },
    {
      id: "backup",
      label: t('sidebar.backup') || "Backup & Restore",
      icon: Database,
      hidden: !['superadmin', 'admin', 'manager'].includes(userRole),
    },
    {
      id: "downloads",
      label: t("sidebar.downloadApps"),
      icon: Smartphone,
      hidden: false,
    },
  ].filter((tab) => !tab.hidden);

  const [copiedApp, setCopiedApp] = useState(null);

  const [settings, setSettings] = useState({
    appName: "Mikrotik Manager",
    logoUrl: "",
    dashboardBgUrl: "",
    loginBgUrl: "",
    loginBgUseBing: false,
    adminUsername: "",
    adminPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  // Local state for form editing
  const [preferences, setPreferences] = useState({
    display: {
      dateFormat: "DD/MM/YYYY",
      timeFormat: "24h",
      timezone: "Asia/Jakarta",
      bandwidthUnit: "auto",
      memoryUnit: "auto",
      temperatureUnit: "celsius",
    },
    dashboard: {
      refreshInterval: 5000,
    },
    tables: {
      rowsPerPage: 25,
    },
    logs: {
      enabled: false,
      highCpu: true,
      cpuThreshold: 80,

      voltageLow: true,
    },
    security: {
      sessionTimeout: 30,
    },
  });

  const [profile, setProfile] = useState({
    username: "",
    fullName: "",
    phone: "",
    address: "",
    avatar: "",
    password: "",
    confirmPassword: "",
    isAutoIsolationEnabled: false,
    autoIsolationDate: 20,
    isolationType: "drop",
  });

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });
  const [manualRunLoading, setManualRunLoading] = useState(false);

  // Sync local state with context when context loads
  useEffect(() => {
    if (contextPreferences) {
      setPreferences((prev) => ({
        ...prev,
        ...contextPreferences,
        display: { ...prev.display, ...(contextPreferences.display || {}) },
        dashboard: {
          ...prev.dashboard,
          ...(contextPreferences.dashboard || {}),
        },
        tables: { ...prev.tables, ...(contextPreferences.tables || {}) },
        logs: {
          ...prev.logs,
          ...(contextPreferences.logs || {}),
        },
        security: { ...prev.security, ...(contextPreferences.security || {}) },
      }));
    }
  }, [contextPreferences]);

  useEffect(() => {
    cachedFetch("/api/auth/me")
      .then((res) => {
        if (res.ok) return res.json();
        throw new Error("Failed to fetch user");
      })
      .then((data) => setUserRole(data.user.role))
      .catch(() => setUserRole(null));
    fetchSettings();
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const res = await fetch("/api/profile");
      if (res.ok) {
        const data = await res.json();
        setProfile((prev) => ({
          ...prev,
          ...data,
          password: "",
          confirmPassword: "",
          isAutoIsolationEnabled: data.isAutoIsolationEnabled || false,
          autoIsolationDate: data.autoIsolationDate || 20,
          isolationType: data.isolationType || "drop",
        }));
      }
    } catch (error) {
      console.error("Failed to fetch profile", error);
    }
  };

  const fetchSettings = async () => {
    try {
      const res = await cachedFetch("/api/app-settings");
      if (res.ok) {
        const data = await res.json();
        const useBing = Boolean(
          data.loginBgUseBing || data.loginBgUrl === "/api/bing-wallpaper"
        );
        setSettings((prev) => ({
          ...prev,
          appName: data.appName || "Mikrotik Manager",
          logoUrl: data.logoUrl || "",
          dashboardBgUrl: data.dashboardBgUrl || "",
          loginBgUrl: useBing ? "/api/bing-wallpaper" : data.loginBgUrl || "",
          loginBgUseBing: useBing,
        }));
      }
    } catch (error) {
      console.error("Failed to fetch settings", error);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: "", text: "" });

    if (profile.password && profile.password !== profile.confirmPassword) {
      setMessage({ type: "error", text: t("appSettings.passwordsDoNotMatch") });
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });

      if (res.ok) {
        setMessage({ type: "success", text: t("appSettings.profileUpdated") });
        if (profile.password) {
          setProfile((prev) => ({
            ...prev,
            password: "",
            confirmPassword: "",
          }));
        }
        // Refresh profile data
        fetchProfile();
      } else {
        const data = await res.json();
        setMessage({
          type: "error",
          text: data.error || "Failed to update profile",
        });
      }
    } catch (error) {
      setMessage({ type: "error", text: "Error updating profile" });
    } finally {
      setLoading(false);
    }
  };

  const handleProfileAvatarUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const data = new FormData();
    data.append("file", file);

    try {
      const res = await fetch("/api/profile/upload", {
        method: "POST",
        body: data,
      });
      if (res.ok) {
        const result = await res.json();
        setProfile((prev) => ({ ...prev, avatar: result.avatarUrl }));
        setMessage({ type: "success", text: t("appSettings.avatarUploaded") });
      } else {
        const errorData = await res.json();
        setMessage({
          type: "error",
          text: errorData.error || "Failed to upload avatar",
        });
      }
    } catch (error) {
      setMessage({ type: "error", text: "Error uploading avatar" });
    }
  };

  const handleSaveAppearance = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: "", text: "" });

    try {
      invalidateCachedFetch('/api/app-settings');
      const res = await fetch("/api/app-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appName: settings.appName,
          logoUrl: settings.logoUrl,
          dashboardBgUrl: settings.dashboardBgUrl,
          // Kosong = sengaja tanpa background (bukan default foto acak)
          loginBgUrl: settings.loginBgUseBing
            ? "/api/bing-wallpaper"
            : settings.loginBgUrl || "none",
          loginBgUseBing: settings.loginBgUseBing,
        }),
      });

      if (res.ok) {
        setMessage({ type: "success", text: t("appSettings.appearanceSaved") });
        setTimeout(() => window.location.reload(), 1000);
      } else {
        setMessage({ type: "error", text: "Failed to save settings" });
      }
    } catch (error) {
      setMessage({ type: "error", text: "Error saving settings" });
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e, type) => {
    const file = e.target.files[0];
    if (!file) return;

    const data = new FormData();
    data.append("file", file);
    data.append("type", type);

    try {
      const res = await fetch("/api/settings/upload", {
        method: "POST",
        body: data,
      });
      if (res.ok) {
        const dataText =
          type === "logo"
            ? "Logo"
            : type === "background"
            ? t("appSettings.dashboardBackground")
            : type === "loginbg"
            ? "Background Login"
            : "Favicon";
        setMessage({
          type: "success",
          text: `${dataText} uploaded successfully. Refresh to see changes.`,
        });

        // If logo or background, update the preview by reloading or letting user do it
        if (type === "logo" || type === "background" || type === "loginbg") {
          setTimeout(() => window.location.reload(), 1000);
        }
      } else {
        setMessage({ type: "error", text: "Failed to upload file" });
      }
    } catch (error) {
      setMessage({ type: "error", text: "Error uploading file" });
    }
  };

  const handleSavePreferences = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: "", text: "" });

    try {
      await updatePreferences(preferences);
      setMessage({ type: "success", text: "Preferences saved successfully" });
    } catch (error) {
      console.error("Failed to save preferences", error);
      setMessage({ type: "error", text: "Failed to save preferences" });
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: "", text: "" });

    if (settings.newPassword !== settings.confirmPassword) {
      setMessage({ type: "error", text: t("appSettings.passwordsDoNotMatch") });
      setLoading(false);
      return;
    }

    if (settings.newPassword.length < 6) {
      setMessage({
        type: "error",
        text: "Password baru minimal 6 karakter!",
      });
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/app-settings/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: settings.adminUsername,
          newPassword: settings.newPassword,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        setMessage({ type: "success", text: t("appSettings.profileUpdated") });
        setSettings((prev) => ({
          ...prev,
          adminUsername: "",
          newPassword: "",
          confirmPassword: "",
        }));
      } else {
        setMessage({
          type: "error",
          text: data.error || "Failed to change password",
        });
      }
    } catch (error) {
      setMessage({ type: "error", text: "Error changing password" });
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    invalidateCachedFetch(); await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  };

  return (
    <div className="space-y-6">
      <HeaderBanner
        title={t("appSettings.title")}
        description="Configure application preferences, language options, user credentials, custom branding, and settings."
        icon={Gauge}
      />

      {message.text && (
        <div
          className={`p-4 rounded-lg ${
            message.type === "success"
              ? "bg-green-100 text-green-800"
              : "bg-red-100 text-red-800"
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-8 items-start">
        {/* Sidebar */}
        <div className="w-full lg:w-64 shrink-0 space-y-2 sticky top-4">
          <div className="bg-white/50 dark:bg-gray-800/50 backdrop-blur-xl rounded-xl p-3 border border-gray-200 dark:border-gray-700 space-y-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all font-medium ${
                  activeTab === tab.id
                    ? "bg-blue-600 text-white shadow-lg shadow-blue-500/30"
                    : "text-gray-600 dark:text-gray-400 hover:bg-white dark:hover:bg-gray-700"
                }`}
              >
                <tab.icon size={18} />
                <span>{tab.label}</span>
              </button>
            ))}

            <div className="pt-2 mt-2 border-t border-gray-200 dark:border-gray-700">
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all font-medium"
              >
                <LogOut size={18} />
                <span>{t("common.logout")}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 space-y-6 w-full">
          <ProfileTab activeTab={activeTab} handleProfileAvatarUpload={handleProfileAvatarUpload} handleSaveProfile={handleSaveProfile} language={language} loading={loading} profile={profile} setLanguage={setLanguage} setProfile={setProfile} t={t} userRole={userRole} />
          <AppearanceTab activeTab={activeTab} handleFileUpload={handleFileUpload} handleSaveAppearance={handleSaveAppearance} isSuperAdmin={isSuperAdmin} loading={loading} modes={modes} setAccentColor={setAccentColor} setSettings={setSettings} settings={settings} t={t} theme={theme} updateTheme={updateTheme} />

          {activeTab === "payment" && isAdminOrOwner && (
            <PaymentGatewaySettings />
          )}

          <AutomationTab activeTab={activeTab} handleSaveProfile={handleSaveProfile} isAdminOrOwner={isAdminOrOwner} loading={loading} manualRunLoading={manualRunLoading} profile={profile} setManualRunLoading={setManualRunLoading} setProfile={setProfile} t={t} />

          {/* Display Preferences */}
          <DisplayPreferencesSection activeTab={activeTab} handleSavePreferences={handleSavePreferences} isSuperAdmin={isSuperAdmin} loading={loading} preferences={preferences} setPreferences={setPreferences} t={t} />

          {/* Security Settings */}
          <SessionSecuritySection activeTab={activeTab} handleSavePreferences={handleSavePreferences} isSuperAdmin={isSuperAdmin} loading={loading} preferences={preferences} setPreferences={setPreferences} t={t} />

          {/* Dashboard Settings */}
          <DashboardSettingsSection activeTab={activeTab} handleSavePreferences={handleSavePreferences} isSuperAdmin={isSuperAdmin} loading={loading} preferences={preferences} setPreferences={setPreferences} t={t} />

          {/* Log Settings */}
          <LogSettingsSection activeTab={activeTab} handleSavePreferences={handleSavePreferences} isSuperAdmin={isSuperAdmin} loading={loading} preferences={preferences} setPreferences={setPreferences} t={t} />

          {/* Admin User Settings */}
          <ChangePasswordSection activeTab={activeTab} handleChangePassword={handleChangePassword} isSuperAdmin={isSuperAdmin} loading={loading} setSettings={setSettings} settings={settings} t={t} />

          {activeTab === "invoice" && isSuperAdmin && (
             <InvoiceSettings />
          )}

          {activeTab === "backup" && ['superadmin', 'admin', 'manager'].includes(userRole) && (
             <BackupSettings />
          )}

          {activeTab === "downloads" && (
            <div className="space-y-6">
              <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-2xl shadow-xl p-6 border border-white/20 dark:border-white/5">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-3 bg-blue-500/10 dark:bg-blue-400/10 rounded-xl text-blue-600 dark:text-blue-400">
                    <Smartphone size={24} />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-gray-800 dark:text-white">
                      {t("apk.pageTitle")}
                    </h2>
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      {t("apk.pageDesc")}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                  {/* Card 1: Aplikasi Pelanggan */}
                  <div className="bg-white/60 dark:bg-gray-800/60 rounded-xl p-5 border border-gray-200/50 dark:border-gray-700/50 flex flex-col justify-between hover:shadow-lg transition-all">
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="px-3 py-1 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold rounded-full">
                          {t("apk.portalBadge")}
                        </span>
                        <span className="text-xs font-mono text-gray-400">v1.2.3</span>
                      </div>
                      <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-1">
                        {t("apk.portalTitle")}
                      </h3>
                      <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
                        {t("apk.portalFullDesc")}
                      </p>
                      <div className="p-2.5 bg-gray-50 dark:bg-gray-900/50 rounded-lg text-xs font-mono text-gray-600 dark:text-gray-400 break-all mb-4 select-all">
                        https://bbs.buroqnet.id/portal-app.apk
                      </div>
                    </div>
                    <div className="flex gap-2 pt-2">
                      <a
                        href="https://bbs.buroqnet.id/portal-app.apk"
                        download="portal-app.apk"
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium text-sm transition-all shadow-sm shadow-emerald-500/20"
                      >
                        <Download size={16} />
                        {t("apk.downloadApk")}
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText("https://bbs.buroqnet.id/portal-app.apk");
                          setCopiedApp("portal");
                          setTimeout(() => setCopiedApp(null), 2000);
                        }}
                        className="px-3 py-2.5 border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg text-gray-700 dark:text-gray-200 text-sm transition-all flex items-center gap-1.5"
                        title={t("apk.copyLink")}
                      >
                        {copiedApp === "portal" ? <Check size={16} className="text-emerald-500" /> : <Copy size={16} />}
                        <span className="hidden sm:inline text-xs">{copiedApp === "portal" ? t("apk.copied") : t("apk.copyLink")}</span>
                      </button>
                    </div>
                  </div>

                  {/* Card 2: Aplikasi Admin & Teknisi */}
                  <div className="bg-white/60 dark:bg-gray-800/60 rounded-xl p-5 border border-gray-200/50 dark:border-gray-700/50 flex flex-col justify-between hover:shadow-lg transition-all">
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="px-3 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs font-semibold rounded-full">
                          {t("apk.managerBadge")}
                        </span>
                        <span className="text-xs font-mono text-gray-400">v1.2.3</span>
                      </div>
                      <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-1">
                        {t("apk.managerTitle")}
                      </h3>
                      <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
                        {t("apk.managerFullDesc")}
                      </p>
                      <div className="p-2.5 bg-gray-50 dark:bg-gray-900/50 rounded-lg text-xs font-mono text-gray-600 dark:text-gray-400 break-all mb-4 select-all">
                        https://bbs.buroqnet.id/billing-app.apk
                      </div>
                    </div>
                    <div className="flex gap-2 pt-2">
                      <a
                        href="https://bbs.buroqnet.id/billing-app.apk"
                        download="billing-app.apk"
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium text-sm transition-all shadow-sm shadow-blue-500/20"
                      >
                        <Download size={16} />
                        {t("apk.downloadApk")}
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText("https://bbs.buroqnet.id/billing-app.apk");
                          setCopiedApp("manager");
                          setTimeout(() => setCopiedApp(null), 2000);
                        }}
                        className="px-3 py-2.5 border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg text-gray-700 dark:text-gray-200 text-sm transition-all flex items-center gap-1.5"
                        title={t("apk.copyLink")}
                      >
                        {copiedApp === "manager" ? <Check size={16} className="text-blue-500" /> : <Copy size={16} />}
                        <span className="hidden sm:inline text-xs">{copiedApp === "manager" ? t("apk.copied") : t("apk.copyLink")}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
