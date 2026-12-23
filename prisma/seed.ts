// pnpm db:seed — idempotent defaults for the buy flow (docs/modules/deposit.md section 7).
// Safe to re-run: it never overwrites values an admin has changed.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL ?? "" }),
});

async function main() {
  // Placeholder rates until admins can edit them (phase 6). Strings, never floats.
  if ((await db.rate.count()) === 0) {
    await db.rate.create({ data: { buyRate: "1.0000", sellRate: "0.9500" } });
    console.log("seeded rate: buy ₹1.0000/RP, sell ₹0.9500/RP");
  }

  // D12: "nopsp" is not a real UPI handle, so scanning the simulated QR can't pay anyone.
  const upi = await db.upiAccount.upsert({
    where: { upiId: "rpay.simulated@nopsp" },
    create: {
      upiId: "rpay.simulated@nopsp",
      payeeName: "RPay (simulated)",
      dailyCapPaise: 50_000_000n, // ₹5,00,000
    },
    update: {},
  });
  console.log(`UPI account ready: ${upi.upiId}`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
