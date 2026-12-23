import { UnavailableError } from "@/core/errors";
import type { Tx, UnitOfWork } from "@/core/unit-of-work";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";

/**
 * Real transactions. Takes the client as a parameter (no import of ./db) so
 * integration tests can hand it the test-branch client instead.
 */
export function makePrismaUnitOfWork(client: PrismaClient): UnitOfWork {
  return {
    run: (fn) =>
      client
        .$transaction((ptx) => fn(ptx as unknown as Tx), {
          // The wallet's single-statement conditional updates are designed for READ COMMITTED
          // (Postgres's default); stated here so nobody changes it without reading the spec.
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          // Prisma's defaults (2 s to get a pooled connection, 5 s per transaction) made money
          // actions fail under a burst on one wallet: those queue on its row lock. Waiting a few
          // seconds beats failing an approval.
          maxWait: 10_000,
          timeout: 15_000,
        })
        .catch((error: unknown) => {
          throw translateTxError(error);
        }),
  };
}

/** Vendor errors stay in infrastructure (CLAUDE.md): a busy pool becomes UnavailableError. */
export function translateTxError(error: unknown): unknown {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2028"
  ) {
    return new UnavailableError("Database is busy, please try again");
  }
  return error;
}

/** The only place a Tx becomes a Prisma client again. Infrastructure repos call this. */
export function prismaTx(tx: Tx): Prisma.TransactionClient {
  return tx as unknown as Prisma.TransactionClient;
}
