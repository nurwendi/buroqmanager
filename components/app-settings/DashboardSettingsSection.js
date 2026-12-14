'use client';
import { Gauge, Save } from 'lucide-react';

import Select from '@/components/ui/form-select';

/** Dipisah dari app/app-settings/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function DashboardSettingsSection({ activeTab, handleSavePreferences, isSuperAdmin, loading, preferences, setPreferences, t }) {
    return (
        <>
        {activeTab === "system" && isSuperAdmin && (
          <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl p-6 border border-white/20 dark:border-white/5">
            <div className="flex items-center gap-3 mb-4">
              <Gauge className="text-blue-600 dark:text-blue-400" size={24} />
              <h2 className="text-xl font-semibold text-gray-800 dark:text-white">
                {t("appSettings.dashboardSettings")}
              </h2>
            </div>

            <form onSubmit={handleSavePreferences} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  {t("appSettings.refreshInterval")}
                </label>
                <Select
                  value={preferences.dashboard.refreshInterval}
                  onChange={(e) =>
                    setPreferences({
                      ...preferences,
                      dashboard: {
                        ...preferences.dashboard,
                        refreshInterval: parseInt(e.target.value),
                      },
                    })
                  }
                  className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                >
                  <option value="0">
                    {t("appSettings.disabled") || "Disabled"}
                  </option>
                  <option value="5000">
                    5 {t("common.seconds") || "seconds"}
                  </option>
                  <option value="10000">
                    10 {t("common.seconds") || "seconds"}
                  </option>
                  <option value="30000">
                    30 {t("common.seconds") || "seconds"}
                  </option>
                  <option value="60000">
                    1 {t("common.minute") || "minute"}
                  </option>
                  <option value="300000">
                    5 {t("common.minutes") || "minutes"}
                  </option>
                </Select>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex items-center gap-2 bg-accent text-white px-6 py-2 rounded-lg hover:opacity-90 disabled:bg-gray-400 transition-all"
              >
                <Save size={18} />
                {loading
                  ? t("common.saving") || "Saving..."
                  : t("appSettings.saveDashboard")}
              </button>
            </form>
          </div>
        )}
        </>
    );
}
