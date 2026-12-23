-- CreateEnum
CREATE TYPE "DepositStatus" AS ENUM ('AWAITING_PAYMENT', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED');

-- CreateTable
CREATE TABLE "deposit" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "DepositStatus" NOT NULL DEFAULT 'AWAITING_PAYMENT',
    "rpAmount" BIGINT NOT NULL,
    "inrPaise" BIGINT NOT NULL,
    "rate" DECIMAL(12,4) NOT NULL,
    "upiAccountId" TEXT NOT NULL,
    "utr" TEXT,
    "appTxnId" TEXT,
    "submittedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deposit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upi_account" (
    "id" TEXT NOT NULL,
    "upiId" TEXT NOT NULL,
    "payeeName" TEXT NOT NULL,
    "dailyCapPaise" BIGINT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "upi_account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate" (
    "id" TEXT NOT NULL,
    "buyRate" DECIMAL(12,4) NOT NULL,
    "sellRate" DECIMAL(12,4) NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "href" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "deposit_reference_key" ON "deposit"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "deposit_utr_key" ON "deposit"("utr");

-- CreateIndex
CREATE INDEX "deposit_status_createdAt_idx" ON "deposit"("status", "createdAt");

-- CreateIndex
CREATE INDEX "deposit_userId_createdAt_idx" ON "deposit"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "upi_account_upiId_key" ON "upi_account"("upiId");

-- CreateIndex
CREATE INDEX "rate_createdAt_idx" ON "rate"("createdAt");

-- CreateIndex
CREATE INDEX "notification_userId_readAt_createdAt_idx" ON "notification"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "audit_log_entityType_entityId_idx" ON "audit_log"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "audit_log_actorId_createdAt_idx" ON "audit_log"("actorId", "createdAt");

-- AddForeignKey
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_upiAccountId_fkey" FOREIGN KEY ("upiAccountId") REFERENCES "upi_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rate" ADD CONSTRAINT "rate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification" ADD CONSTRAINT "notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── Hand-written: Prisma doesn't model CHECK constraints, partial indexes or triggers ──

-- Backstops for the deposit rules (docs/modules/deposit.md section 6).
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_amounts_pos" CHECK ("rpAmount" > 0 AND "inrPaise" > 0 AND "rate" > 0);
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_utr_format" CHECK ("utr" IS NULL OR "utr" ~ '^[0-9]{12}$');
-- Only an order that never got a UTR can be open, expired or cancelled; every reviewed state has one.
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_utr_when_submitted"
  CHECK ("status" IN ('AWAITING_PAYMENT', 'EXPIRED', 'CANCELLED') OR "utr" IS NOT NULL);
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_reject_reason"
  CHECK ("status" <> 'REJECTED' OR "rejectReason" IS NOT NULL);

-- D4 (decision 1): at most one open order per user. A concurrent second insert waits, then fails.
CREATE UNIQUE INDEX "deposit_one_open_per_user" ON "deposit" ("userId") WHERE "status" = 'AWAITING_PAYMENT';

ALTER TABLE "rate" ADD CONSTRAINT "rate_spread" CHECK ("sellRate" > 0 AND "sellRate" <= "buyRate");
ALTER TABLE "upi_account" ADD CONSTRAINT "upi_account_cap_pos" CHECK ("dailyCapPaise" > 0);

-- D10: the audit log is append-only. forbid_mutation() comes from the wallet migration.
CREATE TRIGGER "audit_log_immutable" BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
