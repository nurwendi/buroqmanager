-- Email untuk akun staf (admin/teknisi/agen), bisa diubah dari profil
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "email" TEXT NOT NULL DEFAULT '';
