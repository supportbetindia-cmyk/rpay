export type ErrorCode =
  | "NOT_FOUND"
  | "CONFLICT"
  | "VALIDATION"
  | "FORBIDDEN"
  | "RATE_LIMITED"
  | "UNAVAILABLE"
  | "INSUFFICIENT_BALANCE"
  | "INVALID_TRANSITION"
  | "REAUTH_REQUIRED";

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not found") {
    super("NOT_FOUND", message);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Already exists") {
    super("CONFLICT", message);
  }
}

export class ValidationError extends AppError {
  constructor(message = "Invalid input") {
    super("VALIDATION", message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Not allowed") {
    super("FORBIDDEN", message);
  }
}

export class RateLimitedError extends AppError {
  constructor(
    readonly retryAfterSec: number,
    message = "Too many requests",
  ) {
    super("RATE_LIMITED", message);
  }
}

/** An external service (SMS, email, Redis…) failed. Infrastructure translates vendor errors into this. */
export class UnavailableError extends AppError {
  constructor(message = "Service unavailable") {
    super("UNAVAILABLE", message);
  }
}

/** A wallet change would make a balance negative. Callers abort their transaction. */
export class InsufficientBalanceError extends AppError {
  constructor(message = "Insufficient balance") {
    super("INSUFFICIENT_BALANCE", message);
  }
}

/** A conditional status update matched 0 rows: the record isn't in the expected state (e.g. already reviewed). */
export class InvalidTransitionError extends AppError {
  constructor(message = "This item has already changed") {
    super("INVALID_TRANSITION", message);
  }
}

/** A sensitive admin action needs a recent sign-in (spec P9). The UI offers "Sign in again". */
export class ReauthRequiredError extends AppError {
  constructor(message = "For safety, sign in again to do this.") {
    super("REAUTH_REQUIRED", message);
  }
}
