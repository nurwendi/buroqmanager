-- Kode aktivasi sekali pakai untuk pelanggan (pengganti password default bersama "buroq")
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "activationCode" TEXT;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "activationCodeExpiresAt" TIMESTAMP(3);
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "activationCodePurpose" TEXT;
