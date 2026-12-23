// Public API of the payout-method module: where a seller's rupees go.
// Withdrawal calls getUsable inside its own transaction; pages use the list and components.
import { fieldCrypto, payoutMethods, payoutQueries } from "./composition";

export const { getUsable } = payoutMethods;
export const { listUserPayoutMethods } = payoutQueries;
/** Only for the admin paying out a claimed sell (decision 5). */
export const decryptAccountNumber = (enc: string) => fieldCrypto.decrypt(enc);

export type { PayoutSnapshot, PayoutType } from "./application/ports";
export { maskAccount } from "./domain/payout";

export { AddPayoutMethodForm } from "./presentation/components/add-payout-method-form";
export { PayoutMethodList } from "./presentation/components/payout-method-list";
