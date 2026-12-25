-- AlterTable
ALTER TABLE "upi_account" ADD COLUMN     "removedAt" TIMESTAMP(3);

-- ── Hand-written: a removed UPI ID can never be switched back on ──
ALTER TABLE "upi_account" ADD CONSTRAINT "upi_account_removed_is_off"
  CHECK ("removedAt" IS NULL OR "active" = false);
