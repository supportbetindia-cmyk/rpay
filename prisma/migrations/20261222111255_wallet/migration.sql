-- CreateEnum
CREATE TYPE "LedgerKind" AS ENUM ('DEPOSIT_CREDIT', 'WITHDRAWAL_LOCK', 'WITHDRAWAL_UNLOCK', 'WITHDRAWAL_DEBIT', 'ADJUSTMENT');

-- CreateTable
CREATE TABLE "wallet" (
    "userId" TEXT NOT NULL,
    "availableRp" BIGINT NOT NULL DEFAULT 0,
    "lockedRp" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "ledger_entry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "LedgerKind" NOT NULL,
    "availableDelta" BIGINT NOT NULL,
    "lockedDelta" BIGINT NOT NULL,
    "availableAfter" BIGINT NOT NULL,
    "lockedAfter" BIGINT NOT NULL,
    "referenceType" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ledger_entry_userId_createdAt_idx" ON "ledger_entry"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_entry_referenceType_referenceId_kind_key" ON "ledger_entry"("referenceType", "referenceId", "kind");

-- AddForeignKey
ALTER TABLE "wallet" ADD CONSTRAINT "wallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entry" ADD CONSTRAINT "ledger_entry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entry" ADD CONSTRAINT "ledger_entry_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── Hand-written: Prisma doesn't model CHECK constraints or triggers ─────────

-- Backstop for rule W3: the app's conditional updates already refuse to go negative.
ALTER TABLE "wallet" ADD CONSTRAINT "wallet_available_nonneg" CHECK ("availableRp" >= 0);
ALTER TABLE "wallet" ADD CONSTRAINT "wallet_locked_nonneg" CHECK ("lockedRp" >= 0);

-- Rule W6: the ledger is append-only. Corrections are new entries, never edits.
-- (Reused for audit_log when the audit module arrives.)
CREATE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ledger_entry_immutable" BEFORE UPDATE OR DELETE ON "ledger_entry"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
