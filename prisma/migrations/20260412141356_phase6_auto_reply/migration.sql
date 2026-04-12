-- AlterTable
ALTER TABLE "Rule" ADD COLUMN     "autoReplyBody" TEXT,
ADD COLUMN     "autoReplyEnabled" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "labelName" DROP NOT NULL;

-- CreateTable
CREATE TABLE "SentReply" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SentReply_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SentReply_userId_idx" ON "SentReply"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "SentReply_userId_ruleId_threadId_key" ON "SentReply"("userId", "ruleId", "threadId");

-- AddForeignKey
ALTER TABLE "SentReply" ADD CONSTRAINT "SentReply_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
