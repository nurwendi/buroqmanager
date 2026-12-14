'use client';
import { Save, Shield } from 'lucide-react';

import Select from '@/components/ui/form-select';

/** Dipisah dari app/app-settings/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function SessionSecuritySection({ activeTab, handleSavePreferences, isSuperAdmin, loading, preferences, setPreferences, t }) {
    return (
        <>
        {activeTab === "security" && isSuperAdmin && (
          <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl p-6 border border-white/20 dark:border-white/5">
            <div className="flex items-center gap-3 mb-4">
              <Shield className="text-red-600 dark:text-red-400" size={24} />
              <h2 className="text-xl font-semibold text-gray-800 dark:text-white">
                {t("appSettings.securitySettings")}
              </h2>
            </div>

            <form onSubmit={handleSavePreferences} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  {t("appSettings.sessionTimeout")}
                </label>
                <Select
                  value={preferences.security?.sessionTimeout || 0}
                  onChange={(e) =>
                    setPreferences({
                      ...preferences,
                      security: {
                        ...preferences.security,
                        sessionTimeout: parseInt(e.target.value),
                      },
                    })
                  }
                  className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                >
                  <option value="0">{t("appSettings.disabled")}</option>
                  <option value="15">15 {t("common.minutes")}</option>
                  <option value="30">30 {t("common.minutes")}</option>
                  <option value="60">1 {t("common.hour")}</option>
                  <option value="240">4 {t("common.hours")}</option>
                </Select>
                <p className="text-xs text-gray-500 mt-1">
                  {t("appSettings.sessionTimeoutNote")}
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex items-center gap-2 bg-accent text-white px-6 py-2 rounded-lg hover:opacity-90 disabled:bg-gray-400 transition-all"
              >
                <Save size={18} />
                {loading
                  ? t("common.saving") || "Saving..."
                  : t("appSettings.saveSecurity")}
              </button>
            </form>
          </div>
        )}
        </>
    );
}
