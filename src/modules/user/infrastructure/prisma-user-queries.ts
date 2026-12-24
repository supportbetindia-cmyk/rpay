import type { Role } from "@/core/roles";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

const PAGE = 50;

const LIST_FIELDS = {
  id: true,
  name: true,
  email: true,
  phoneNumber: true,
  role: true,
  banned: true,
  createdAt: true,
} as const;

export type UserListFilter = {
  q?: string;
  role?: Role;
  suspended?: boolean;
  cursor?: string;
};

/** Admin reads of users. Changes go through application/manage-user.ts. */
export function makeUserQueries(client: PrismaClient) {
  return {
    /** Admin home: all users, and how many are suspended (banned null = not suspended). */
    async countUsers() {
      const [total, suspended] = await Promise.all([
        client.user.count(),
        client.user.count({ where: { banned: true } }),
      ]);
      return { total, suspended };
    },

    /** Newest first, 50 per page. q matches name, email or mobile (case-insensitive contains). */
    async listUsers({ q, role, suspended, cursor }: UserListFilter = {}) {
      const text = q?.trim();
      const and: Prisma.UserWhereInput[] = [];
      if (text)
        and.push({
          OR: [
            { name: { contains: text, mode: "insensitive" } },
            { email: { contains: text, mode: "insensitive" } },
            { phoneNumber: { contains: text } },
          ],
        });
      // A null role is USER (Better Auth's default).
      if (role)
        and.push(
          role === "USER" ? { OR: [{ role }, { role: null }] } : { role },
        );
      if (suspended) and.push({ banned: true });
      const where: Prisma.UserWhereInput = { AND: and };
      const rows = await client.user.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PAGE + 1,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        select: LIST_FIELDS,
      });
      const items = rows.slice(0, PAGE).map((u) => ({
        ...u,
        role: u.role ?? "USER",
        banned: u.banned ?? false,
      }));
      return {
        items,
        nextCursor: rows.length > PAGE ? (items.at(-1)?.id ?? null) : null,
      };
    },

    async getUser(id: string) {
      const u = await client.user.findUnique({
        where: { id },
        select: { ...LIST_FIELDS, banReason: true },
      });
      return u
        ? { ...u, role: u.role ?? "USER", banned: u.banned ?? false }
        : null;
    },
  };
}
