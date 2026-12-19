# Arsitektur Buroq Billing

Peta singkat kode supaya mudah dirawat. Tiga bagian:
- `billing/`: server + web (Next.js, Prisma/PostgreSQL)
- `billing-app/`: aplikasi Android admin, manager & teknisi ("Buroq Manager", Expo)
- `portal/`: aplikasi Android pelanggan ("Buroq Portal", Expo)

## Struktur `billing/`
| Folder | Isi |
|---|---|
| `app/` | Halaman web (satu folder = satu halaman) |
| `app/api/` | Rute API; dipakai web dan kedua aplikasi |
| `components/` | Komponen web; `components/<halaman>/` = bagian halaman besar yang dipecah |
| `lib/` | Logika bisnis bersama (lihat di bawah) |
| `prisma/` | Skema database & migrasi (`npx prisma migrate deploy`) |
| `scripts/` | Skrip perawatan & migrasi (lihat `scripts/README.md`) |
| `tests/` | Tes otomatis (`npm test`) |
| `storage/` | File privat (gambar chat); tidak disajikan publik, ikut backup |

## Modul inti di `lib/`
| Modul | Tanggung jawab |
|---|---|
| `permissions.js` | **Satu-satunya aturan hak akses**: kelompok role, halaman yang boleh dibuka, pemilik data (`tenantOwnerId`) |
| `roles.js` | Penyatuan Sales/Staff menjadi Teknisi (`technician`) |
| `api-auth.js`, `security.js` | Sesi login (token bertanda tangan, dicabut otomatis saat password diganti) |
| `router-poller.js` | Mengambil data semua router tiap 20 dtk ke cache bersama; semua halaman membaca cache ini |
| `mikrotik.js` | Koneksi RouterOS + cache bersama lintas worker PM2 |
| `customer-status.js` | **Satu rumus** Total/Online/Offline untuk dashboard, widget & halaman PPPoE |
| `billing.js`, `invoice-number.js` | Pembuatan tagihan bulanan & nomor invoice (`INV/YY/MM/ID/NNNNNN`) |
| `payment-effects.js` | Langkah setelah lunas untuk SEMUA jalur bayar: buka isolir, struk WA, notifikasi, email |
| `billing-actions.js` | Isolir & buka isolir di router |
| `commission.js` | Aturan insentif teknisi |
| `registrations/` | Persetujuan pendaftaran: baru, edit, aktivasi, hapus |
| `notifications-db.js`, `firebase.js` | Notifikasi di aplikasi + push Android |
| `whatsapp.js`, `wa-notify.js` | Gateway WhatsApp generik + pesan tagihan/struk |
| `health-state.js` | Catatan kesehatan layanan untuk halaman `/health` |
| `http-errors.js` | Respons error 500 seragam (detail database tidak bocor) |
| `api-client.js` | Pemanggil API untuk halaman web (pesan error, sesi habis, koneksi putus) |
| `scheduler.js` | Jadwal latar belakang (hanya di worker PM2 pertama) |

## Alur penting
**Pembayaran**: bayar manual / tandai lunas massal / Midtrans / Tripay -> tagihan jadi `completed` ->
`afterPaymentCompleted()` -> buka isolir hanya jika **semua** tagihan (selain yang ditunda) lunas.

**Isolir otomatis**: penjadwal -> pelanggan dengan tagihan lewat tempo & tidak ditunda -> profil isolir di router.

**Status pelanggan**: penjadwal (`router-poller`) -> cache -> `/api/dashboard/stats` (`?only=status` untuk versi ringan)
-> dashboard web/aplikasi, widget Android, halaman PPPoE.

**Notifikasi**: `sendNotification()` -> tersimpan di database + push Firebase. Satu HP = satu akun
(token dilepas saat logout / saat akun lain login). Token yang sudah tidak berlaku dibersihkan otomatis.

**Pembaruan langsung (web)**: `/api/events` (Server-Sent Events) -> `useLiveEvent()` di halaman.

## Mengubah tampilan
- **Warna**: ubah hue di `app/globals.css` (`--brand-h`), atau `src/theme/palette.ts` (`BRAND_HUE`) di aplikasi.
  Semua kelas warna Tailwind sudah dipetakan ke 5 peran: brand, aksen, sukses, peringatan, bahaya.
- **Dropdown/pop-up**: `components/ui/form-select.js`, gaya di `app/ui-polish.css`.

## Kebiasaan kode
- Pesan error API dalam bahasa Indonesia, kalimat lengkap.
- Hak akses: pakai helper di `lib/permissions.js`, jangan menulis daftar role baru.
- Halaman web baru: pakai `api.get/post` dari `lib/api-client.js`.
- Data router: baca `getSharedRouterCache()`; ambil langsung hanya lewat `refreshRouter()`.
- Setiap perubahan logika penting disertai tes di `tests/`.
