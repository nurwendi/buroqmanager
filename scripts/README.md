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
| `generate-staff-ids.js` | Buat nomor ID staf yang belum ada |
| `reset-data.js` | Kosongkan data (hati-hati, lihat `DEPLOYMENT.md`) |
| `decrypt-backup.mjs` | Buka backup terenkripsi dari Google Drive |

## Migrasi satu kali (jalankan sekali saat upgrade, aman diulang)
| Skrip | Fungsi |
|---|---|
| `merge-staff-roles.js` | Satukan Sales & Staff menjadi Teknisi (tanpa `--apply` = laporan saja) |
| `dedupe-push-tokens.js` | Bersihkan kode notifikasi HP yang tercatat di lebih dari satu akun (tanpa `--apply` = laporan saja) |
| `move-chat-uploads.js` | Pindahkan gambar chat lama ke folder privat `storage/chat` |
| `migrate-customer-ids.js` / `migrate-batch-prefixes.js` | Format ulang ID pelanggan lama |

`archive/` berisi migrasi lama yang sudah tidak diperlukan; disimpan hanya sebagai referensi.
