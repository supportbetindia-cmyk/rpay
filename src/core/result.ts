import type { ErrorCode } from "./errors";

/** What every server action returns to the client. Errors are data, never thrown across the wire. */
export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: ErrorCode | "INTERNAL";
      message: string;
      retryAfterSec?: number;
    };
