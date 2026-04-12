-- AlterTable
ALTER TABLE "GoogleAccount" ADD COLUMN     "historyId" TEXT,
ADD COLUMN     "watchExpiration" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "ActivityLog_userId_createdAt_idx" ON "ActivityLog"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Rule_userId_idx" ON "Rule"("userId");

-- CreateIndex
CREATE INDEX "Rule_userId_enabled_idx" ON "Rule"("userId", "enabled");

-- CreateIndex
CREATE INDEX "User_email_idx" ON "User"("email");
