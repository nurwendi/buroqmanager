'use client';
import { Globe, Image as ImageIcon, Palette, Save, Upload } from 'lucide-react';

import { accentColors } from '@/contexts/ThemeContext';

/** Dipisah dari app/app-settings/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function AppearanceTab({ activeTab, handleFileUpload, handleSaveAppearance, isSuperAdmin, loading, modes, setAccentColor, setSettings, settings, t, theme, updateTheme }) {
    return (
        <>
        {activeTab === "appearance" && isSuperAdmin && (
          <>
            <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl p-6 border border-white/20 dark:border-white/5">
              <div className="flex items-center gap-3 mb-4">
                <ImageIcon
                  className="text-blue-600 dark:text-blue-400"
                  size={24}
                />
                <h2 className="text-xl font-semibold text-gray-800 dark:text-white">
                  {t("appSettings.appearance")}
                </h2>
              </div>

              <form onSubmit={handleSaveAppearance}>
                <div className="mb-4">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    {t("appSettings.appName")}
                  </label>
                  <input
                    type="text"
                    value={settings.appName}
                    onChange={(e) =>
                      setSettings({ ...settings, appName: e.target.value })
                    }
                    className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                    placeholder="Mikrotik Manager"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      {t("appSettings.appLogoPng")}
                    </label>
                    <input
                      type="file"
                      accept="image/png"
                      onChange={(e) => handleFileUpload(e, "logo")}
                      className="block w-full text-sm text-gray-500
                              file:mr-4 file:py-2 file:px-4
                              file:rounded-full file:border-0
                              file:text-sm file:font-semibold
                              file:bg-blue-50 file:text-blue-700
                              hover:file:bg-blue-100"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      {t("appSettings.appLogoNote")}
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      {t("appSettings.faviconIco")}
                    </label>
                    <input
                      type="file"
                      accept=".ico"
                      onChange={(e) => handleFileUpload(e, "favicon")}
                      className="block w-full text-sm text-gray-500
                              file:mr-4 file:py-2 file:px-4
                              file:rounded-full file:border-0
                              file:text-sm file:font-semibold
                              file:bg-blue-50 file:text-blue-700
                              hover:file:bg-blue-100"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      {t("appSettings.faviconNote")}
                    </p>
                  </div>
                </div>

                <div className="mb-4">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    {t("appSettings.orUseUrl")}
                  </label>
                  <input
                    type="text"
                    value={settings.logoUrl}
                    onChange={(e) =>
                      setSettings({ ...settings, logoUrl: e.target.value })
                    }
                    className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                    placeholder="https://example.com/logo.png"
                  />
                </div>

                {settings.logoUrl && (
                  <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      {t("appSettings.logoPreview")}
                    </label>
                    <div className="border border-gray-300 dark:border-gray-600 rounded-lg p-4 bg-gray-50 dark:bg-gray-700/50">
                      <img loading="lazy" decoding="async"
                        src={settings.logoUrl}
                        alt="Logo preview"
                        className="h-12 object-contain"
                        onError={(e) => {
                          e.target.style.display = "none";
                          e.target.nextSibling.style.display = "block";
                        }}
                      />
                      <p className="text-red-500 text-sm hidden">
                        Failed to load image
                      </p>
                    </div>
                  </div>
                )}

                <hr className="my-8 border-gray-200 dark:border-gray-700" />

                <div className="flex items-center gap-3 mb-4">
                  <ImageIcon
                    size={20}
                    className="text-purple-600 dark:text-purple-400"
                  />
                  <h3 className="text-lg font-medium text-gray-800 dark:text-white">
                    {t("appSettings.dashboardBackground")}
                  </h3>
                </div>

                <div className="mb-6 space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      {t("appSettings.uploadBackground")}
                    </label>
                    <input
                      type="file"
                      accept="image/png, image/jpeg, image/webp"
                      onChange={(e) => handleFileUpload(e, "background")}
                      className="block w-full text-sm text-gray-500
                              file:mr-4 file:py-2 file:px-4
                              file:rounded-full file:border-0
                              file:text-sm file:font-semibold
                              file:bg-purple-50 file:text-purple-700
                              hover:file:bg-purple-100 dark:file:bg-purple-900/40 dark:file:text-purple-300"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      {t("appSettings.backgroundNote")}
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      {t("appSettings.orUseBackgroundUrl")}
                    </label>
                    <input
                      type="text"
                      value={settings.dashboardBgUrl}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          dashboardBgUrl: e.target.value,
                        })
                      }
                      className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                      placeholder="/dashboard-bg.png"
                    />
                  </div>

                  {settings.dashboardBgUrl && (
                    <div className="mt-4">
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                        {t("appSettings.backgroundPreview")}
                      </label>
                      <div className="border border-gray-300 dark:border-gray-600 rounded-lg overflow-hidden bg-gray-50 dark:bg-gray-700/50">
                        <img loading="lazy" decoding="async"
                          src={settings.dashboardBgUrl}
                          alt="Dashboard Background preview"
                          className="w-full h-32 object-cover object-center"
                          onError={(e) => {
                            e.target.style.display = "none";
                            e.target.nextSibling.style.display = "block";
                          }}
                        />
                        <p className="text-red-500 text-sm hidden p-4">
                          {t("appSettings.failedLoadBackground")}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <hr className="my-8 border-gray-200 dark:border-gray-700" />

                {/* Login Page Background */}
                <div className="flex items-center gap-3 mb-4">
                  <ImageIcon size={20} className="text-green-600 dark:text-green-400" />
                  <h3 className="text-lg font-medium text-gray-800 dark:text-white">
                    Background Halaman Login
                  </h3>
                </div>

                <div className="mb-6 space-y-4">
                  {/* Bing Daily Wallpaper Toggle */}
                  <div className="flex items-center justify-between p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/50">
                    <div className="space-y-0.5 pr-4">
                      <div className="flex items-center gap-2">
                        <Globe size={16} className="text-blue-600 dark:text-blue-400" />
                        <span className="text-sm font-medium text-gray-800 dark:text-white">
                          Gunakan Bing Daily Wallpaper
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Background halaman login akan berganti secara otomatis setiap hari mengikuti Bing Daily Wallpaper.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={Boolean(settings.loginBgUseBing)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSettings((prev) => ({
                            ...prev,
                            loginBgUseBing: checked,
                            loginBgUrl: checked
                              ? "/api/bing-wallpaper"
                              : prev.loginBgUrl === "/api/bing-wallpaper"
                              ? ""
                              : prev.loginBgUrl,
                          }));
                        }}
                      />
                      <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-green-500/40 dark:bg-gray-600 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-600"></div>
                    </label>
                  </div>

                  {/* Foto acak hitam-putih (Picsum) */}
                  <div className="flex items-center justify-between p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/50">
                    <div className="space-y-0.5 pr-4">
                      <div className="flex items-center gap-2">
                        <Globe size={16} className="text-gray-600 dark:text-gray-300" />
                        <span className="text-sm font-medium text-gray-800 dark:text-white">
                          Foto acak hitam-putih (Picsum)
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Setiap kali halaman login dibuka (web, aplikasi admin, dan aplikasi pelanggan), fotonya berganti secara acak.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={String(settings.loginBgUrl || "").startsWith("/api/random-wallpaper")}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSettings((prev) => ({
                            ...prev,
                            loginBgUseBing: false,
                            loginBgUrl: checked ? "/api/random-wallpaper" : "",
                          }));
                        }}
                      />
                      <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-green-500/40 dark:bg-gray-600 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-600"></div>
                    </label>
                  </div>

                  {!settings.loginBgUseBing && !String(settings.loginBgUrl || "").startsWith("/api/random-wallpaper") && (
                    <>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                          Upload Gambar Background Login
                        </label>
                        <input
                          type="file"
                          accept="image/png, image/jpeg, image/webp"
                          onChange={(e) => handleFileUpload(e, "loginbg")}
                          className="block w-full text-sm text-gray-500
                                  file:mr-4 file:py-2 file:px-4
                                  file:rounded-full file:border-0
                                  file:text-sm file:font-semibold
                                  file:bg-green-50 file:text-green-700
                                  hover:file:bg-green-100 dark:file:bg-green-900/40 dark:file:text-green-300"
                        />
                        <p className="text-xs text-gray-500 mt-1">
                          Ukuran disarankan: 1920×1080px atau lebih. Format: PNG, JPG, WebP.
                        </p>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                          Atau gunakan URL gambar
                        </label>
                        <input
                          type="text"
                          value={settings.loginBgUrl}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              loginBgUrl: e.target.value,
                              loginBgUseBing: false,
                            })
                          }
                          className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                          placeholder="/login-bg.png atau https://..."
                        />
                      </div>
                    </>
                  )}

                  {(settings.loginBgUseBing || settings.loginBgUrl) && (
                    <div className="mt-4">
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                        {settings.loginBgUseBing
                          ? "Preview Bing Daily Wallpaper Hari Ini"
                          : "Preview"}
                      </label>
                      <div className="border border-gray-300 dark:border-gray-600 rounded-lg overflow-hidden bg-gray-50 dark:bg-gray-700/50">
                        <img loading="lazy" decoding="async"
                          src={
                            settings.loginBgUseBing
                              ? "/api/bing-wallpaper"
                              : settings.loginBgUrl
                          }
                          alt="Login Background preview"
                          className="w-full h-32 object-cover object-center"
                          onError={(e) => {
                            e.target.style.display = "none";
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="flex items-center gap-2 bg-accent text-white px-6 py-2 rounded-lg hover:opacity-90 disabled:bg-gray-400 transition-all"
                >
                  <Save size={18} />
                  {loading
                    ? t("common.saving")
                    : t("appSettings.saveAppearance")}
                </button>
              </form>
            </div>

            {/* Theme Settings (Available to ALL) */}
            <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl p-6 border border-white/20 dark:border-white/5">
              <div className="flex items-center gap-3 mb-6">
                <Palette
                  className="text-purple-600 dark:text-purple-400"
                  size={24}
                />
                <h2 className="text-xl font-semibold text-gray-800 dark:text-white">
                  Theme Settings
                </h2>
              </div>

              <div className="space-y-8">
                {/* Mode Selection */}
                <div>
                  <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-3">
                    Mode
                  </h3>
                  <div className="grid grid-cols-3 gap-4">
                    {modes.map((mode) => {
                      const Icon = mode.icon;
                      const isActive = theme.mode === mode.value;
                      return (
                        <button
                          key={mode.value}
                          onClick={() => updateTheme({ mode: mode.value })}
                          className={`
                                          flex flex-col items-center justify-center p-4 rounded-xl border-2 transition-all
                                          ${
                                            isActive
                                              ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400"
                                              : "border-transparent bg-white/50 dark:bg-gray-800/50 hover:bg-white dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400"
                                          }
                                      `}
                        >
                          <Icon size={24} className="mb-2" />
                          <span className="text-sm font-medium">
                            {mode.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Accent Color Selection */}
                <div>
                  <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-3">
                    Accent Color
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {Object.entries(accentColors).map(([name, color]) => (
                      <button
                        key={name}
                        onClick={() => setAccentColor(name)}
                        className={`
                                      group relative p-3 rounded-lg border-2 transition-all flex items-center justify-center
                                      ${
                                        theme.accentName === name
                                          ? "border-gray-400 dark:border-gray-500 bg-white/50 dark:bg-gray-800/50"
                                          : "border-transparent hover:bg-white/50 dark:hover:bg-gray-800/50"
                                      }
                                  `}
                      >
                        <div
                          className="w-8 h-8 rounded-full shadow-sm"
                          style={{ backgroundColor: color }}
                        />
                        <span className="ml-2 text-sm font-medium capitalize text-gray-700 dark:text-gray-300">
                          {name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
        </>
    );
}
