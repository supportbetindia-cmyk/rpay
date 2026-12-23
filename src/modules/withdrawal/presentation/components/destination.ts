import { maskAccount } from "@/modules/payout-method";
import type { PayoutSnapshot } from "../../application/ports";

/** Where the money goes, without the full account number. */
export function destinationLabel(s: PayoutSnapshot): string {
  return s.type === "BANK"
    ? `${s.ifsc ?? "Bank"} ${maskAccount(s.accountLast4 ?? "")}`
    : (s.upiId ?? "UPI");
}
