// Public API of the config module (rates, pause switches, receiving UPI IDs): reads and components.
// The admin actions are wired in composition.ts and reached through the server actions.
import { db } from "@/lib/db";
import { makePrismaConfig } from "./infrastructure/prisma-config";

export const {
  getCurrentRate,
  isPaused,
  listActiveUpiAccounts,
  listRateHistory,
  listRemovedUpiAccounts,
  listUpiAccounts,
} = makePrismaConfig(db);
export type { CurrentRate, UpiAccount } from "./infrastructure/prisma-config";

export { AddUpiForm } from "./presentation/components/add-upi-form";
export { PauseSwitch } from "./presentation/components/pause-switch";
export { RateForm } from "./presentation/components/rate-form";
export { RestoreUpiButton } from "./presentation/components/restore-upi-button";
export { UpiAccountList } from "./presentation/components/upi-account-list";
