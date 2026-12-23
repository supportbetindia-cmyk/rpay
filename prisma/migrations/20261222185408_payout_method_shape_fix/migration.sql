-- Fix for 20261222185012_withdrawal: a pattern match on NULL is unknown, not false, and CHECK only
-- rejects false, so a BANK entry with no IFSC or no last-4 slipped through. Require them explicitly.
ALTER TABLE "payout_method" DROP CONSTRAINT "payout_method_shape";
ALTER TABLE "payout_method" ADD CONSTRAINT "payout_method_shape" CHECK (
  ("type" = 'BANK' AND "accountNumberEnc" IS NOT NULL
                   AND "accountLast4" IS NOT NULL AND "accountLast4" ~ '^[0-9]{4}$'
                   AND "ifsc" IS NOT NULL AND "ifsc" ~ '^[A-Z]{4}0[A-Z0-9]{6}$'
                   AND "upiId" IS NULL) OR
  ("type" = 'UPI'  AND "upiId" IS NOT NULL AND "accountNumberEnc" IS NULL
                   AND "accountLast4" IS NULL AND "ifsc" IS NULL));
