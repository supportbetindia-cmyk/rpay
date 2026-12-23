import { Prisma } from "@/generated/prisma/client";

/** The unique index a P2002 hit, as reported by the pg driver adapter. */
export function uniqueIndex(error: unknown): string | undefined {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== "P2002"
  )
    return undefined;
  const meta = error.meta as
    | { driverAdapterError?: { cause?: { constraint?: { index?: string } } } }
    | undefined;
  return meta?.driverAdapterError?.cause?.constraint?.index;
}
