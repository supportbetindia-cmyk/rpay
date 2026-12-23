import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Integration tests run against the Neon `test` branch and TRUNCATE tables there.
 * This module builds its own client and never touches src/lib/db.ts (the dev database).
 */

// Neon endpoint id, e.g. "ep-steep-wave-bickcvkj": the same for a branch's pooled and direct hosts.
function endpoint(url: string | undefined): string | undefined {
  return url
    ? new URL(url).hostname.split(".")[0]?.replace(/-pooler$/, "")
    : undefined;
}

const url = process.env.DATABASE_URL_TEST;
if (!url) {
  throw new Error(
    "DATABASE_URL_TEST is not set: integration tests need the Neon test branch",
  );
}
const devEndpoints = [process.env.DATABASE_URL, process.env.DIRECT_URL].map(
  endpoint,
);
if (devEndpoints.includes(endpoint(url))) {
  throw new Error(
    "DATABASE_URL_TEST points at the dev database. Refusing to run tests that TRUNCATE.",
  );
}

export const testDb = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url }),
});

const TEST_EMAIL_DOMAIN = "@int.test";

/** A real user row, so wallet foreign keys are satisfied. */
export async function createTestUser(): Promise<string> {
  const id = `int-${randomUUID()}`;
  await testDb.user.create({
    data: { id, name: "Int Test", email: `${id}${TEST_EMAIL_DOMAIN}` },
  });
  return id;
}

/**
 * Empties every app table and removes test users. TRUNCATE skips the append-only
 * row triggers (ledger_entry, audit_log); that's only possible here, on the test branch.
 */
export async function resetTables(): Promise<void> {
  await testDb.$executeRaw`TRUNCATE audit_log, app_setting, notification, withdrawal, payout_method, deposit, upi_account, rate, ledger_entry, wallet`;
  await testDb.user.deleteMany({
    where: { email: { endsWith: TEST_EMAIL_DOMAIN } },
  });
}
