import { describe, expect, it } from "vitest";
import { ConflictError, UnavailableError } from "@/core/errors";
import { Prisma } from "@/generated/prisma/client";
import { translateTxError } from "./unit-of-work";

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError("vendor message", {
    code,
    clientVersion: "test",
  });

describe("translateTxError", () => {
  it("turns a busy pool (P2028) into UnavailableError", () => {
    expect(translateTxError(prismaError("P2028"))).toBeInstanceOf(
      UnavailableError,
    );
  });

  it("passes our own errors and other Prisma errors through untouched", () => {
    const conflict = new ConflictError("Already applied");
    const other = prismaError("P2002");
    expect(translateTxError(conflict)).toBe(conflict);
    expect(translateTxError(other)).toBe(other);
  });
});
