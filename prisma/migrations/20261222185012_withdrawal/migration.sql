-- CreateEnum
CREATE TYPE "WithdrawalStatus" AS ENUM ('PENDING', 'PROCESSING', 'PAID', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PayoutType" AS ENUM ('BANK', 'UPI');

-- CreateTable
CREATE TABLE "withdrawal" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "WithdrawalStatus" NOT NULL DEFAULT 'PENDING',
    "rpAmount" BIGINT NOT NULL,
    "inrPaise" BIGINT NOT NULL,
    "rate" DECIMAL(12,4) NOT NULL,
    "payoutMethodId" TEXT NOT NULL,
    "payoutSnapshot" JSONB NOT NULL,
    "claimedById" TEXT,
    "claimedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "payoutRef" TEXT,
    "paidAt" TIMESTAMP(3),
    "rejectedById" TEXT,
    "rejectReason" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "withdrawal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payout_method" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "PayoutType" NOT NULL,
    "holderName" TEXT NOT NULL,
    "accountNumberEnc" TEXT,
    "accountLast4" TEXT,
    "ifsc" TEXT,
    "upiId" TEXT,
    "accountHash" TEXT NOT NULL,
    "usableAfter" TIMESTAMP(3) NOT NULL,
    "disabledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payout_method_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "withdrawal_reference_key" ON "withdrawal"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "withdrawal_payoutRef_key" ON "withdrawal"("payoutRef");

-- CreateIndex
CREATE INDEX "withdrawal_status_createdAt_idx" ON "withdrawal"("status", "createdAt");

-- CreateIndex
CREATE INDEX "withdrawal_userId_createdAt_idx" ON "withdrawal"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "payout_method_userId_idx" ON "payout_method"("userId");

-- AddForeignKey
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_payoutMethodId_fkey" FOREIGN KEY ("payoutMethodId") REFERENCES "payout_method"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_claimedById_fkey" FOREIGN KEY ("claimedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_rejectedById_fkey" FOREIGN KEY ("rejectedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_method" ADD CONSTRAINT "payout_method_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── Hand-written: Prisma doesn't model CHECK constraints or partial indexes ──

-- Backstops for the sell rules (docs/modules/withdrawal.md section 6).
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_amounts_pos" CHECK ("rpAmount" > 0 AND "inrPaise" > 0 AND "rate" > 0);
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_payout_ref_format" CHECK ("payoutRef" IS NULL OR "payoutRef" ~ '^[A-Z0-9]{6,35}$');
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_paid_has_ref" CHECK ("status" <> 'PAID' OR "payoutRef" IS NOT NULL);
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_reject_reason" CHECK ("status" <> 'REJECTED' OR "rejectReason" IS NOT NULL);
-- Picked-up and paid sells always have the admin who picked them up (W9).
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_claimed" CHECK ("status" NOT IN ('PROCESSING', 'PAID') OR "claimedById" IS NOT NULL);

-- W4 (decision 1): at most one open sell per user. A concurrent second insert waits, then fails.
CREATE UNIQUE INDEX "withdrawal_one_open_per_user" ON "withdrawal" ("userId") WHERE "status" IN ('PENDING', 'PROCESSING');

-- A bank entry has an account number and IFSC and no UPI ID; a UPI entry the reverse.
ALTER TABLE "payout_method" ADD CONSTRAINT "payout_method_shape" CHECK (
  ("type" = 'BANK' AND "accountNumberEnc" IS NOT NULL AND "accountLast4" ~ '^[0-9]{4}$'
                   AND "ifsc" ~ '^[A-Z]{4}0[A-Z0-9]{6}$' AND "upiId" IS NULL) OR
  ("type" = 'UPI'  AND "upiId" IS NOT NULL AND "accountNumberEnc" IS NULL
                   AND "accountLast4" IS NULL AND "ifsc" IS NULL));
-- The same account can't be saved twice while active; after removal it can be added again.
CREATE UNIQUE INDEX "payout_method_active_unique" ON "payout_method" ("userId", "accountHash") WHERE "disabledAt" IS NULL;
