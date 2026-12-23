import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/env";
import { makePrismaUnitOfWork } from "./unit-of-work";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
  });

if (env.NODE_ENV !== "production") globalForPrisma.prisma = db;

/** The app's shared unit of work. Modules pass its Tx to each other's public APIs. */
export const uow = makePrismaUnitOfWork(db);
