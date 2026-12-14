'use client';
import { Key, User } from 'lucide-react';



/** Dipisah dari app/app-settings/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function ChangePasswordSection({ activeTab, handleChangePassword, isSuperAdmin, loading, setSettings, settings, t }) {
    return (
        <>
        {activeTab === "security" && isSuperAdmin && (
          <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl p-6 border border-white/20 dark:border-white/5">
            <div className="flex items-center gap-3 mb-4">
              <Key className="text-blue-600 dark:text-blue-400" size={24} />
              <h2 className="text-xl font-semibold text-gray-800 dark:text-white">
                {t("appSettings.changePassword")}
              </h2>
            </div>

            <form onSubmit={handleChangePassword}>
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  {t("login.username")}
                </label>
                <input
                  type="text"
                  value={settings.adminUsername}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      adminUsername: e.target.value,
                    })
                  }
                  className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  placeholder="admin"
                  required
                />
              </div>

              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  {t("appSettings.newPassword")}
                </label>
                <input
                  type="password"
                  value={settings.newPassword}
                  onChange={(e) =>
                    setSettings({ ...settings, newPassword: e.target.value })
                  }
                  className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  placeholder="Enter new password"
                  required
                />
              </div>

              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  {t("appSettings.confirmPassword")}
                </label>
                <input
                  type="password"
                  value={settings.confirmPassword}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      confirmPassword: e.target.value,
                    })
                  }
                  className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  placeholder="Confirm new password"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex items-center gap-2 bg-accent text-white px-6 py-2 rounded-lg hover:opacity-90 disabled:bg-gray-400 transition-all"
              >
                <User size={18} />
                {loading
                  ? t("common.changing")
                  : t("appSettings.changePassword")}
              </button>
            </form>
          </div>
        )}
        </>
    );
}
