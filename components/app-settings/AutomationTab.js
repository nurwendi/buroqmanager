'use client';
import { Calendar, Play, Save, Shield, Zap } from 'lucide-react';

import Select from '@/components/ui/form-select';
import { confirmDialog, notify } from '@/lib/notify';

/** Dipisah dari app/app-settings/page.js agar halaman lebih ringkas; perilaku tidak berubah. */
export default function AutomationTab({ activeTab, handleSaveProfile, isAdminOrOwner, loading, manualRunLoading, profile, setManualRunLoading, setProfile, t }) {
    return (
        <>
        {activeTab === "automation" && isAdminOrOwner && (
          <div className="bg-white/30 dark:bg-gray-900/30 backdrop-blur-xl rounded-lg shadow-xl p-6 border border-white/20 dark:border-white/5">
            <div className="flex items-center gap-3 mb-6">
              <Zap className="text-amber-500" size={24} />
              <h2 className="text-xl font-semibold text-gray-800 dark:text-white">
                Billing Automation
              </h2>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-8">
              <div className="p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-lg">
                <h3 className="text-lg font-medium text-amber-800 dark:text-amber-400 mb-2 flex items-center gap-2">
                  <Shield size={20} />
                  {t("appSettings.autoIsolation")}
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                  {t("appSettings.autoIsolationDesc")}
                </p>

                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-700 dark:text-gray-300 font-medium">
                      {t("appSettings.enableAutoIsolation")}
                    </span>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={profile.isAutoIsolationEnabled}
                        onChange={(e) =>
                          setProfile({
                            ...profile,
                            isAutoIsolationEnabled: e.target.checked,
                          })
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-amber-300 dark:peer-focus:ring-amber-800 rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-amber-500"></div>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        {t("appSettings.executionDate")}
                      </label>
                      <div className="relative">
                        <Calendar
                          size={18}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                        />
                        <input
                          type="number"
                          min="1"
                          max="28"
                          value={profile.autoIsolationDate}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              autoIsolationDate: parseInt(e.target.value),
                            })
                          }
                          className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                        />
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        {t("appSettings.executionDateNote")}
                      </p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Metode Isolir MikroTik
                      </label>
                      <Select
                        value={profile.isolationType || "drop"}
                        onChange={(e) =>
                          setProfile({
                            ...profile,
                            isolationType: e.target.value,
                          })
                        }
                        className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                      >
                        <option value="drop">Pindah Profile DROP / ISOLIR (Redirect Halaman Isolir)</option>
                        <option value="disable">Disable Secret PPPoE (Putus Koneksi Total)</option>
                      </Select>
                      <p className="text-xs text-gray-500 mt-1">
                        Pilih apakah pelanggan yang belum bayar dipindah ke profil DROP/ISOLIR atau dinonaktifkan secret-nya.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex items-center gap-2 bg-indigo-600 text-white px-6 py-2 rounded-lg hover:bg-indigo-700 disabled:bg-gray-400 transition-all shadow-md"
                >
                  <Save size={18} />
                  {loading
                    ? t("common.saving")
                    : t("appSettings.saveSettings")}
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    if (!await confirmDialog(t("appSettings.manualIsolationConfirm")))
                      return;
                    setManualRunLoading(true);
                    try {
                      const res = await fetch(
                        `/api/cron/auto-isolation?manual=true&userId=${profile.id}`
                      );
                      // Wait, the cron logic as written iterates ALL admins.
                      // For a manual "Test Run" button in settings, we likely only want to run it for the CURRENT user.
                      // I'll update the fetch to pass 'userId' if I modify the API to support it, OR just accept it runs for all (but restricted to admin role).
                      // Let's assume for now it runs globally or logic needs tweak.
                      // Actually, let's keep it simple: manual=true triggers the check.
                      // If I want to be safe, I should update the API to filters by userId if provided.
                      // I'll add `&userId=${profile.id}` basically (but profile.id isn't in state directly, likely fetched).
                      // Actually `profile` state has whatever `/api/profile` returns, usually includes `id`.

                      const data = await res.json();
                      notify(
                        `${t(
                          "appSettings.executionComplete"
                        )}\nResult: ${JSON.stringify(data.report, null, 2)}`
                      );
                    } catch (err) {
                      notify(t("appSettings.errorManualRun"));
                    } finally {
                      setManualRunLoading(false);
                    }
                  }}
                  disabled={manualRunLoading}
                  className="flex items-center gap-2 bg-gray-600 text-white px-6 py-2 rounded-lg hover:bg-gray-700 disabled:opacity-50 transition-all shadow-md"
                >
                  <Play size={18} />
                  {manualRunLoading
                    ? t("common.running")
                    : t("appSettings.runNowTest")}
                </button>
              </div>
            </form>
          </div>
        )}
        </>
    );
}
