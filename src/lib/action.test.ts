import { redirect } from "next/navigation";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  ConflictError,
  InvalidTransitionError,
  RateLimitedError,
} from "@/core/errors";
import { runAction } from "./action";
import { logger } from "./logger";

const schema = z.object({ name: z.string().min(1, "Name is required") });

afterEach(() => vi.restoreAllMocks());

describe("runAction", () => {
  it("passes parsed input to the handler and wraps the result", async () => {
    const action = runAction(schema, async ({ name }) => `hi ${name}`);
    expect(await action({ name: "Asha" })).toEqual({
      ok: true,
      data: "hi Asha",
    });
  });

  it("returns the first Zod message and never calls the handler on bad input", async () => {
    const handler = vi.fn(async () => "never");
    const action = runAction(schema, handler);
    expect(await action({ name: "" })).toEqual({
      ok: false,
      code: "VALIDATION",
      message: "Name is required",
    });
    expect(await action("not an object")).toMatchObject({
      ok: false,
      code: "VALIDATION",
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("strips fields the schema doesn't declare", async () => {
    const action = runAction(schema, async (input) => input);
    expect(await action({ name: "Asha", isAdmin: true })).toEqual({
      ok: true,
      data: { name: "Asha" },
    });
  });

  it.each([
    [new ConflictError("This UTR has already been used"), "CONFLICT"],
    [new InvalidTransitionError("Already reviewed"), "INVALID_TRANSITION"],
  ])("maps %s to its code and message", async (error, code) => {
    const action = runAction(schema, async () => {
      throw error;
    });
    expect(await action({ name: "x" })).toEqual({
      ok: false,
      code,
      message: error.message,
    });
  });

  it("includes retryAfterSec for rate limits", async () => {
    const action = runAction(schema, async () => {
      throw new RateLimitedError(42);
    });
    expect(await action({ name: "x" })).toEqual({
      ok: false,
      code: "RATE_LIMITED",
      message: "Too many requests",
      retryAfterSec: 42,
    });
  });

  it("hides unknown errors behind a generic message and logs them with a ref", async () => {
    const log = vi.spyOn(logger, "error").mockImplementation(() => {});
    const action = runAction(schema, async () => {
      throw new Error("connection to db-host:5432 refused");
    });

    const result = await action({ name: "x" });

    expect(result).toMatchObject({ ok: false, code: "INTERNAL" });
    if (result.ok) throw new Error("expected failure");
    expect(result.message).not.toContain("db-host");
    const ref = /ref ([0-9a-f]{8})/.exec(result.message)?.[1];
    expect(ref).toBeDefined();
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: ref }),
      "server action failed",
    );
  });

  it("rethrows redirects so requireUser() can send the user to sign-in", async () => {
    const action = runAction(schema, async () => redirect("/sign-in"));
    await expect(action({ name: "x" })).rejects.toThrow("NEXT_REDIRECT");
  });
});
