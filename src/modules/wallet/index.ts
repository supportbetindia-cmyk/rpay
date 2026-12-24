// Composition root and public API of the wallet module.
// Deposit and withdrawal (phases 4–5) call these inside their own uow.run, passing its tx.
import { db } from "@/lib/db";
import { makeWalletService } from "./application/wallet-service";
import { makeWalletQueries } from "./infrastructure/prisma-wallet-queries";
import { makePrismaWalletRepo } from "./infrastructure/prisma-wallet-repo";

export const { credit, lock, unlock, debit, getBalance, reconcile } =
  makeWalletService({
    repo: makePrismaWalletRepo(db),
  });

export const { listLedger, walletTotals } = makeWalletQueries(db);

export type { Balance, Mismatch } from "./application/ports";
export type { LedgerRow } from "./infrastructure/prisma-wallet-queries";
