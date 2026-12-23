import type { Tx } from "@/core/unit-of-work";

export type PayoutType = "BANK" | "UPI";

export type PayoutMethod = {
  id: string;
  userId: string;
  type: PayoutType;
  holderName: string;
  accountNumberEnc: string | null;
  accountLast4: string | null;
  ifsc: string | null;
  upiId: string | null;
  usableAfter: Date;
  disabledAt: Date | null;
  createdAt: Date;
};

export type NewPayoutMethod = Omit<
  PayoutMethod,
  "id" | "disabledAt" | "createdAt"
> & { accountHash: string };

/** What a sell keeps (W2): enough to pay out later, with the account number still encrypted. */
export type PayoutSnapshot = Pick<
  PayoutMethod,
  "type" | "holderName" | "accountNumberEnc" | "accountLast4" | "ifsc" | "upiId"
>;

export interface PayoutMethodRepo {
  /** The same active account twice → ConflictError. */
  insert(tx: Tx, m: NewPayoutMethod): Promise<PayoutMethod>;
  find(tx: Tx, id: string): Promise<PayoutMethod | null>;
  /** false = not the user's, or already removed. */
  disable(tx: Tx, id: string, userId: string, at: Date): Promise<boolean>;
}

/** src/lib/field-crypto.ts in production; a reversible fake in unit tests. */
export type Cipher = {
  encrypt(plain: string): string;
  hash(value: string): string;
};

export type Clock = () => Date;
