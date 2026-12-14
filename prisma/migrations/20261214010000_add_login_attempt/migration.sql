-- Rate limit login lintas worker (lib/rate-limit.js)
CREATE TABLE IF NOT EXISTS "LoginAttempt" (
    "key" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "resetAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("key")
);
CREATE INDEX IF NOT EXISTS "LoginAttempt_resetAt_idx" ON "LoginAttempt"("resetAt");
