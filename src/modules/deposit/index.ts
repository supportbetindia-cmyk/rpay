// Public API of the deposit module: page queries and components.
// The use cases are wired in composition.ts and reached through the server actions.
import { queries } from "./composition";

export const {
  getUserDeposit,
  listUserDeposits,
  listForReview,
  upiStats,
  depositStats,
} = queries;

export type { Deposit, DepositStatus } from "./application/ports";
export { isExpired } from "./domain/expiry";

export { BuyForm } from "./presentation/components/buy-form";
export { DepositView } from "./presentation/components/deposit-view";
export { AdminDepositList } from "./presentation/components/admin-deposit-list";
