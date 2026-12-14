'use client';
import { Camera, Download, Globe, MapPin, Monitor, Phone, Save, Smartphone, Upload, User } from 'lucide-react';



/** Dipisah dari app/app-settings/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function ProfileTab({ activeTab, handleProfileAvatarUpload, handleSaveProfile, language, loading, profile, setLanguage, setProfile, t, userRole }) {
    return (
        <>
        {activeTab === "profile" && (
          <>
            {/* User Profile Settings (New) */}
            <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl p-6 border border-white/20 dark:border-white/5">
              <div className="flex items-center gap-3 mb-6">
                <User
                  className="text-indigo-600 dark:text-indigo-400"
                  size={24}
                />
                <h2 className="text-xl font-semibold text-gray-800 dark:text-white">
                  {t("appSettings.userProfile")}
                </h2>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-6">
                {/* Avatar Upload */}
                <div className="flex items-center gap-6">
                  <div className="relative group">
                    <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-white dark:border-gray-700 shadow-lg bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
                      {profile.avatar ? (
                        <img loading="lazy" decoding="async"
                          src={profile.avatar}
                          alt="Profile"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User size={40} className="text-gray-400" />
                      )}
                    </div>
                    <label className="absolute bottom-0 right-0 p-2 bg-blue-600 rounded-full text-white cursor-pointer shadow-lg hover:bg-blue-700 transition-colors">
                      <Camera size={16} />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleProfileAvatarUpload}
                      />
                    </label>
                  </div>
                  <div>
                    <h3 className="font-medium text-gray-900 dark:text-white">
                      {t("appSettings.profilePicture")}
                    </h3>
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      {t("appSettings.clickToUpdate")}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      {t("login.username")}
                      {userRole !== "admin" && userRole !== "superadmin" && (
                        <span className="text-xs text-red-500 ml-2">
                          ({t("appSettings.contactAdminChange")})
                        </span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={profile.username}
                      onChange={(e) =>
                        setProfile({ ...profile, username: e.target.value })
                      }
                      className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white disabled:opacity-60 disabled:bg-gray-100 dark:disabled:bg-gray-800 cursor-not-allowed"
                      required
                      disabled={
                        userRole !== "admin" && userRole !== "superadmin"
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      {t("appSettings.fullName")}
                    </label>
                    <input
                      type="text"
                      value={profile.fullName}
                      onChange={(e) =>
                        setProfile({ ...profile, fullName: e.target.value })
                      }
                      className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                      placeholder="John Doe"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      {t("appSettings.phoneNumber")}
                    </label>
                    <div className="relative">
                      <Phone
                        size={18}
                        className="absolute left-3 top-3 text-gray-400"
                      />
                      <input
                        type="text"
                        value={profile.phone}
                        onChange={(e) =>
                          setProfile({ ...profile, phone: e.target.value })
                        }
                        className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                        placeholder="0812..."
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      {t("appSettings.address")}
                    </label>
                    <div className="relative">
                      <MapPin
                        size={18}
                        className="absolute left-3 top-3 text-gray-400"
                      />
                      <input
                        type="text"
                        value={profile.address}
                        onChange={(e) =>
                          setProfile({ ...profile, address: e.target.value })
                        }
                        className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                        placeholder="Street address..."
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-gray-100 dark:border-gray-700">
                  <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4">
                    {t("appSettings.changePasswordOptional")}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                        {t("appSettings.newPassword")}
                      </label>
                      <input
                        type="password"
                        value={profile.password}
                        onChange={(e) =>
                          setProfile({ ...profile, password: e.target.value })
                        }
                        className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                        placeholder={t("appSettings.leaveBlankToKeep")}
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                        {t("appSettings.confirmPassword")}
                      </label>
                      <input
                        type="password"
                        value={profile.confirmPassword}
                        onChange={(e) =>
                          setProfile({
                            ...profile,
                            confirmPassword: e.target.value,
                          })
                        }
                        className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                        placeholder={t("appSettings.confirmPassword")}
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="flex items-center gap-2 bg-indigo-600 text-white px-6 py-2 rounded-lg hover:bg-indigo-700 disabled:bg-gray-400 transition-all shadow-md"
                >
                  <Save size={18} />
                  {loading
                    ? t("common.saving")
                    : t("appSettings.saveProfileChanges")}
                </button>
              </form>

              {/* Language Settings (Moved from Appearance) */}
              <div className="pt-6 mt-6 border-t border-gray-100 dark:border-gray-700">
                <div className="flex items-center gap-3 mb-4">
                  <Globe
                    className="text-green-600 dark:text-green-400"
                    size={20}
                  />
                  <h3 className="font-medium text-gray-900 dark:text-white">
                    {t("appSettings.language")}
                  </h3>
                </div>
                <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                  {t("appSettings.selectLanguage")}
                </p>

                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => setLanguage("auto")}
                    className={`p-3 rounded-lg border-2 flex items-center justify-center gap-2 transition-all ${
                      language === "auto"
                        ? "border-green-500 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300"
                        : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 text-gray-700 dark:text-gray-300"
                    }`}
                  >
                    <Monitor
                      size={18}
                      className={
                        language === "auto"
                          ? "text-green-600"
                          : "text-gray-500"
                      }
                    />
                    <span className="text-sm font-medium">
                      {t("appSettings.automatic")}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage("id")}
                    className={`p-3 rounded-lg border-2 flex items-center justify-center gap-2 transition-all ${
                      language === "id"
                        ? "border-green-500 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300"
                        : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 text-gray-700 dark:text-gray-300"
                    }`}
                  >
                    <span className="text-xl">🇮🇩</span>
                    <span className="text-sm font-medium">
                      {t("appSettings.indonesian")}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage("en")}
                    className={`p-3 rounded-lg border-2 flex items-center justify-center gap-2 transition-all ${
                      language === "en"
                        ? "border-green-500 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300"
                        : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 text-gray-700 dark:text-gray-300"
                    }`}
                  >
                    <span className="text-xl">🇺🇸</span>
                    <span className="text-sm font-medium">
                      {t("appSettings.english")}
                    </span>
                  </button>
                </div>
              </div>

              {/* App Download Quick Access inside Profile tab */}
              <div className="pt-6 mt-6 border-t border-gray-100 dark:border-gray-700">
                <div className="flex items-center gap-3 mb-4">
                  <Smartphone
                    className="text-blue-600 dark:text-blue-400"
                    size={20}
                  />
                  <h3 className="font-medium text-gray-900 dark:text-white">
                    {t("apk.sectionTitle")}
                  </h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-sm text-gray-900 dark:text-white">{t("apk.portalTitle")} <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">v1.2.4</span></p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">{t("apk.portalShortDesc")}</p>
                    </div>
                    <a
                      href="https://bbs.buroqnet.id/portal-app.apk"
                      download="portal-app.apk"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg transition-all shrink-0"
                    >
                      <Download size={14} />
                      {t("apk.downloadApk")}
                    </a>
                  </div>
                  <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-sm text-gray-900 dark:text-white">{t("apk.managerTitle")} <span className="text-xs font-mono text-blue-600 dark:text-blue-400">v1.2.4</span></p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">{t("apk.managerShortDesc")}</p>
                    </div>
                    <a
                      href="https://bbs.buroqnet.id/billing-app.apk"
                      download="billing-app.apk"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-all shrink-0"
                    >
                      <Download size={14} />
                      {t("apk.downloadApk")}
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
        </>
    );
}
