import { randomUUID } from "node:crypto";
import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";
import { AppError, RateLimitedError } from "@/core/errors";
import type { ActionResult } from "@/core/result";
import { logger } from "./logger";

/**
 * Wraps every server action: parse the input with its Zod schema, run the handler,
 * and turn errors into an ActionResult. The handler must start with requireUser()/requireRole().
 */
export function runAction<S extends z.ZodType, T>(
  schema: S,
  handler: (input: z.infer<S>) => Promise<T>,
) {
  return async (raw: unknown): Promise<ActionResult<T>> => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        code: "VALIDATION",
        message: parsed.error.issues[0]?.message ?? "Invalid input",
      };
    }

    try {
      return { ok: true, data: await handler(parsed.data) };
    } catch (error) {
      // redirect()/notFound() (e.g. from requireUser) work by throwing; let Next handle them.
      unstable_rethrow(error);

      if (error instanceof AppError) {
        return {
          ok: false,
          code: error.code,
          message: error.message,
          ...(error instanceof RateLimitedError && {
            retryAfterSec: error.retryAfterSec,
          }),
        };
      }

      // Unknown = a bug or an outage. Log the details; never send them to the client.
      const requestId = randomUUID().slice(0, 8);
      logger.error({ err: error, requestId }, "server action failed");
      return {
        ok: false,
        code: "INTERNAL",
        message: `Something went wrong. Please try again (ref ${requestId}).`,
      };
    }
  };
}
