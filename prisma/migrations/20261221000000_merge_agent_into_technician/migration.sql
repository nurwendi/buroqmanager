-- Gabungkan peran "agen" ke "teknisi": satu petugas, satu fee.

-- 1. Pelanggan & pendaftaran: petugas = technicianId (isi dari agentId bila kosong)
UPDATE "Customer" SET "technicianId" = "agentId" WHERE "technicianId" IS NULL AND "agentId" IS NOT NULL;
UPDATE "Registration" SET "technicianId" = "agentId" WHERE "technicianId" IS NULL AND "agentId" IS NOT NULL;

-- 2. User: tarif fee tunggal = technicianRate (ambil yang terbesar), status teknisi digabung
UPDATE "User" SET "technicianRate" = GREATEST("technicianRate", "agentRate"), "isTechnician" = ("isTechnician" OR "isAgent");

-- 3. Riwayat fee: jenis 'agent' menjadi 'technician'
UPDATE "Commission" SET "role" = 'technician' WHERE "role" = 'agent';

-- 4. Hapus kolom agen
ALTER TABLE "Customer" DROP CONSTRAINT IF EXISTS "Customer_agentId_fkey";
DROP INDEX IF EXISTS "Customer_agentId_idx";
ALTER TABLE "Customer" DROP COLUMN IF EXISTS "agentId";
ALTER TABLE "Registration" DROP COLUMN IF EXISTS "agentId";
ALTER TABLE "User" DROP COLUMN IF EXISTS "isAgent";
ALTER TABLE "User" DROP COLUMN IF EXISTS "agentRate";
