// pnpm user:role <email> <ROLE> — dev bootstrapping only (e.g. the first ADMIN). In the app, use Admin → Users.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { isRole, ROLES } from "../src/core/roles";

const [email, role] = process.argv.slice(2);
if (process.env.NODE_ENV === "production") {
  console.error("Refusing to change roles from a script in production.");
  process.exit(1);
}
if (!email || !role || !isRole(role)) {
  console.error(`Usage: pnpm user:role <email> <${ROLES.join("|")}>`);
  process.exit(1);
}

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL ?? "" }),
});
const { count } = await db.user.updateMany({
  where: { email: email.toLowerCase() },
  data: { role },
});
console.log(
  count
    ? `${email} is now ${role}. Sign out and in again to refresh the session.`
    : `No user with email ${email}.`,
);
await db.$disconnect();
process.exit(count ? 0 : 1);
