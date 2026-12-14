'use client';
import { ClipboardList, Save } from 'lucide-react';

import { notify } from '@/lib/notify';

/** Dipisah dari app/app-settings/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function LogSettingsSection({ activeTab, handleSavePreferences, isSuperAdmin, loading, preferences, setPreferences, t }) {
    return (
        <>
        {activeTab === "system" && isSuperAdmin && (
          <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl p-6 border border-white/20 dark:border-white/5">
            <div className="flex items-center gap-3 mb-4">
              <ClipboardList
                className="text-yellow-600 dark:text-yellow-400"
                size={24}
              />
              <h2 className="text-xl font-semibold text-gray-800 dark:text-white">
                {t("appSettings.logSettings")}
              </h2>
            </div>

            <form onSubmit={handleSavePreferences} className="space-y-6">
              <div className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-100 dark:border-gray-700">
                <div>
                  <h3 className="font-medium text-gray-900 dark:text-white">
                    {t("appSettings.browserLogs")}
                  </h3>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {t("appSettings.enablePushLogs")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const { requestLogPermission } = await import(
                      "@/components/LogManager"
                    );
                    const granted = await requestLogPermission();
                    if (granted) {
                      setPreferences((prev) => ({
                        ...prev,
                        logs: {
                          ...prev.logs,
                          enabled: true,
                        },
                      }));
                      notify(t("appSettings.logsEnabled"));
                    } else {
                      notify(t("appSettings.logDenied"));
                    }
                  }}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    preferences.logs?.enabled
                      ? "bg-green-600"
                      : "bg-gray-200 dark:bg-gray-700"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      preferences.logs?.enabled
                        ? "translate-x-6"
                        : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                      <input
                        type="checkbox"
                        checked={preferences.logs?.highCpu !== false}
                        onChange={(e) =>
                          setPreferences({
                            ...preferences,
                            logs: {
                              ...preferences.logs,
                              highCpu: e.target.checked,
                            },
                          })
                        }
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                      {t("appSettings.highCpuAlert")}
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-gray-500">
                        {t("appSettings.threshold")}:
                      </span>
                      <input
                        type="number"
                        min="50"
                        max="100"
                        value={preferences.logs?.cpuThreshold || 80}
                        onChange={(e) =>
                          setPreferences({
                            ...preferences,
                            logs: {
                              ...preferences.logs,
                              cpuThreshold: parseInt(e.target.value),
                            },
                          })
                        }
                        className="w-20 px-2 py-1 text-sm border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                      />
                      <span className="text-sm text-gray-500">%</span>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                    <input
                      type="checkbox"
                      checked={
                        preferences.logs?.voltageLow !== false
                      }
                      onChange={(e) =>
                        setPreferences({
                          ...preferences,
                          logs: {
                            ...preferences.logs,
                            voltageLow: e.target.checked,
                          },
                        })
                      }
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    {t("appSettings.voltageLowAlert")}
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex items-center gap-2 bg-accent text-white px-6 py-2 rounded-lg hover:opacity-90 disabled:bg-gray-400 transition-all"
              >
                <Save size={18} />
                {loading
                  ? t("common.saving")
                  : t("appSettings.saveLogs")}
              </button>
            </form>
          </div>
        )}
        </>
    );
}
