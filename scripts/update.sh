#!/usr/bin/env bash
# =============================================================
#  Update backend Buroq di server (dijalankan DI SERVER)
#  Pakai:  bash scripts/update.sh
#  Urutan: git pull -> npm install -> migrasi DB -> prisma generate
#          -> build -> reload PM2 (billing, isolir-server, acs-server)
#  Berhenti di langkah pertama yang gagal; aplikasi lama tetap jalan
#  kalau build gagal (reload hanya dilakukan setelah build sukses).
# =============================================================
set -euo pipefail
cd "$(dirname "$0")/.."

step() { echo; echo "===== $* ====="; }

step "1/6 Ambil kode terbaru (git pull)"
# BEFORE boleh diisi pemanggil (update-server.bat sudah git pull lebih dulu agar skrip ini selalu versi terbaru)
if [ -z "${BEFORE:-}" ]; then
  BEFORE=$(git rev-parse HEAD)
  git pull --ff-only
fi
AFTER=$(git rev-parse HEAD)
if [ "$BEFORE" = "$AFTER" ] && [ "${FORCE:-0}" != "1" ]; then
  echo "Tidak ada perubahan baru. (Jalankan FORCE=1 bash scripts/update.sh untuk tetap build ulang.)"
  exit 0
fi
git log --oneline "$BEFORE..$AFTER" | head -20

step "2/6 Pasang paket (npm install)"
if git diff --name-only "$BEFORE" "$AFTER" | grep -qE '^package(-lock)?\.json$' || [ "${FORCE:-0}" = "1" ]; then
  npm install --no-audit --no-fund
else
  echo "package.json tidak berubah, dilewati."
fi

step "3/6 Migrasi database (prisma migrate deploy)"
npx prisma migrate deploy

step "4/6 Prisma generate"
npx prisma generate

step "5/6 Build Next.js"
npm run build

step "6/6 Reload layanan (PM2)"
pm2 startOrReload ecosystem.config.js --update-env
pm2 save

echo
echo "===== SELESAI: backend sudah diperbarui ====="
pm2 status
