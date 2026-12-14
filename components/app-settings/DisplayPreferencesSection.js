'use client';
import { Clock, Save } from 'lucide-react';

import Select from '@/components/ui/form-select';

/** Dipisah dari app/app-settings/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function DisplayPreferencesSection({ activeTab, handleSavePreferences, isSuperAdmin, loading, preferences, setPreferences, t }) {
    return (
        <>
        {activeTab === "system" && isSuperAdmin && (
          <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl p-6 border border-white/20 dark:border-white/5">
            <div className="flex items-center gap-3 mb-4">
              <Clock className="text-blue-600 dark:text-blue-400" size={24} />
              <h2 className="text-xl font-semibold text-gray-800 dark:text-white">
                {t("appSettings.displayPreferences")}
              </h2>
            </div>

            <form onSubmit={handleSavePreferences} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    {t("appSettings.dateFormat")}
                  </label>
                  <Select
                    value={preferences.display.dateFormat}
                    onChange={(e) =>
                      setPreferences({
                        ...preferences,
                        display: {
                          ...preferences.display,
                          dateFormat: e.target.value,
                        },
                      })
                    }
                    className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  >
                    <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                  </Select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t("appSettings.timeFormat")}
                  </label>
                  <Select
                    value={preferences.display.timeFormat}
                    onChange={(e) =>
                      setPreferences({
                        ...preferences,
                        display: {
                          ...preferences.display,
                          timeFormat: e.target.value,
                        },
                      })
                    }
                    className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  >
                    <option value="12h">{t("common.12h")}</option>
                    <option value="24h">{t("common.24h")}</option>
                  </Select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t("appSettings.bandwidthUnit")}
                  </label>
                  <Select
                    value={preferences.display.bandwidthUnit}
                    onChange={(e) =>
                      setPreferences({
                        ...preferences,
                        display: {
                          ...preferences.display,
                          bandwidthUnit: e.target.value,
                        },
                      })
                    }
                    className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  >
                    <option value="auto">{t("appSettings.automatic")}</option>
                    <option value="bps">bps</option>
                    <option value="Kbps">Kbps</option>
                    <option value="Mbps">Mbps</option>
                    <option value="Gbps">Gbps</option>
                  </Select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t("appSettings.memoryUnit")}
                  </label>
                  <Select
                    value={preferences.display.memoryUnit}
                    onChange={(e) =>
                      setPreferences({
                        ...preferences,
                        display: {
                          ...preferences.display,
                          memoryUnit: e.target.value,
                        },
                      })
                    }
                    className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  >
                    <option value="auto">{t("appSettings.automatic")}</option>
                    <option value="B">{t("common.bytes")}</option>
                    <option value="KB">KB</option>
                    <option value="MB">MB</option>
                    <option value="GB">GB</option>
                  </Select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t("appSettings.temperatureUnit")}
                  </label>
                  <Select
                    value={preferences.display.temperatureUnit}
                    onChange={(e) =>
                      setPreferences({
                        ...preferences,
                        display: {
                          ...preferences.display,
                          temperatureUnit: e.target.value,
                        },
                      })
                    }
                    className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  >
                    <option value="celsius">
                      {t("common.celsius")} (°C)
                    </option>
                    <option value="fahrenheit">
                      {t("common.fahrenheit")} (°F)
                    </option>
                  </Select>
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
                  : t("appSettings.savePreferences")}
              </button>
            </form>
          </div>
        )}
        </>
    );
}
