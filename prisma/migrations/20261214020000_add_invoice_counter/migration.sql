-- Penghitung nomor urut invoice per owner per tahun (lib/invoice-number.js)
CREATE TABLE IF NOT EXISTS "InvoiceCounter" (
    "ownerKey" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "InvoiceCounter_pkey" PRIMARY KEY ("ownerKey", "year")
);
