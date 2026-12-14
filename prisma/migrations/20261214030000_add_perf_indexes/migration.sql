-- Indeks tambahan untuk pencarian yang sering dipakai (token push, daftar notifikasi, pesan chat)
CREATE INDEX IF NOT EXISTS "User_expoPushToken_idx" ON "User"("expoPushToken");
CREATE INDEX IF NOT EXISTS "Customer_expoPushToken_idx" ON "Customer"("expoPushToken");
CREATE INDEX IF NOT EXISTS "Notification_ownerId_createdAt_idx" ON "Notification"("ownerId", "createdAt");
CREATE INDEX IF NOT EXISTS "Notification_createdAt_idx" ON "Notification"("createdAt");
CREATE INDEX IF NOT EXISTS "ChatMessage_senderId_idx" ON "ChatMessage"("senderId");
