-- Migration to add Custom Lightweight Built-in ACS (TR-069 / CWMP) tables

CREATE TABLE IF NOT EXISTS "AcsDevice" (
    "id" TEXT NOT NULL,
    "serialNumber" TEXT NOT NULL,
    "oui" TEXT NOT NULL DEFAULT '',
    "productClass" TEXT NOT NULL DEFAULT '',
    "manufacturer" TEXT NOT NULL DEFAULT '-',
    "model" TEXT NOT NULL DEFAULT '-',
    "softwareVersion" TEXT NOT NULL DEFAULT '-',
    "hardwareVersion" TEXT NOT NULL DEFAULT '-',
    "pppoeUsername" TEXT NOT NULL DEFAULT '-',
    "externalIp" TEXT NOT NULL DEFAULT 'N/A',
    "ssid" TEXT NOT NULL DEFAULT '-',
    "rxPower" TEXT NOT NULL DEFAULT '-',
    "temperature" TEXT NOT NULL DEFAULT '-',
    "dataModel" TEXT NOT NULL DEFAULT 'TR-098',
    "connectionRequestUrl" TEXT,
    "connectionReqUser" TEXT,
    "connectionReqPass" TEXT,
    "rawParameters" TEXT,
    "lastInform" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcsDevice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AcsTask" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "executedAt" TIMESTAMP(3),

    CONSTRAINT "AcsTask_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AcsDevice_serialNumber_key" ON "AcsDevice"("serialNumber");
CREATE INDEX IF NOT EXISTS "AcsDevice_pppoeUsername_idx" ON "AcsDevice"("pppoeUsername");
CREATE INDEX IF NOT EXISTS "AcsDevice_serialNumber_idx" ON "AcsDevice"("serialNumber");
CREATE INDEX IF NOT EXISTS "AcsDevice_lastInform_idx" ON "AcsDevice"("lastInform");

CREATE INDEX IF NOT EXISTS "AcsTask_deviceId_status_idx" ON "AcsTask"("deviceId", "status");
CREATE INDEX IF NOT EXISTS "AcsTask_status_createdAt_idx" ON "AcsTask"("status", "createdAt");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'AcsTask_deviceId_fkey'
    ) THEN
        ALTER TABLE "AcsTask" ADD CONSTRAINT "AcsTask_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "AcsDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
