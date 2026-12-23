import { prismaTx } from "@/lib/unit-of-work";
import type { UserRepo } from "../application/ports";

export function makePrismaUserRepo(): UserRepo {
  return {
    async find(tx, id) {
      const u = await prismaTx(tx).user.findUnique({
        where: { id },
        select: { id: true, role: true, banned: true },
      });
      return u ? { id: u.id, role: u.role, banned: u.banned ?? false } : null;
    },
    async update(tx, id, expected, set) {
      // One statement; every guard is in the WHERE, so a concurrent change makes it match 0 rows.
      // banned is nullable in Better Auth's schema; null means not banned.
      const { count } = await prismaTx(tx).user.updateMany({
        where: {
          id,
          role: expected.role,
          ...(expected.banned
            ? { banned: true }
            : { OR: [{ banned: false }, { banned: null }] }),
        },
        data: set,
      });
      return count === 1;
    },
  };
}
