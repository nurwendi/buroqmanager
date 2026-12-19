# Skrip

Jalankan dari folder `billing/`, misalnya `node scripts/check-db-sync.js`.

## Layanan (dijalankan PM2, lihat `ecosystem.config.js`)
| Skrip | Fungsi |
|---|---|
| `isolir-server.mjs` | Halaman isolir untuk pelanggan yang terblokir (`npm run isolir`) |
| `acs-server.mjs` | Server ACS/TR-069 untuk perangkat pelanggan (`npm run acs`) |
| `install.sh` / `uninstall.sh` | Pasang / hapus aplikasi di server (lihat `DEPLOYMENT.md`) |

## Perawatan
| Skrip | Fungsi |
|---|---|
| `check-db-sync.js` | Cek kecocokan skema database |
| `check-mikrotik.js` | Uji koneksi ke router MikroTik |
| `check-superadmin.js` | Cek / perbaiki akun superadmin |
| `manual-sync.js` | Sinkronisasi manual pelanggan dari router |
| `decrypt-backup.mjs` | Buka backup terenkripsi dari Google Drive |


