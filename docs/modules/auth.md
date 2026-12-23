# Module spec: auth

Status: **COMPLETE 2026-12-22** (approved 2026-12-22), including the merged sign-in flow and deferring the payment-provider strategy. Roadmap phase 2.

## 1. Responsibilities

**Does:**
- Passwordless sign-in and sign-up with an email OTP or a mobile OTP (via Better Auth).
- Onboarding: collect the name and verify the mobile before the account becomes active.
- OTP dispatch through interchangeable providers, with per-identifier rate limiting.
- Session lookup and authorization guards (`requireUser`, `requireRole`).
- Role ranking.

**Does not:**
- Profile editing or changing email/mobile (user module, phase 7).
- Admin user management or role changes (admin pages, phase 6).
- Anything involving money.

## 2. Flows

One entry point instead of separate sign-up and sign-in pages. This is simpler, and it never reveals whether an account exists.

```
/sign-in ─ "Continue with email" ─► email ─► email OTP ─► session
       │                                              └─ profile incomplete? ─► /onboarding
       └ "Continue with mobile" ─► mobile ─► SMS OTP ─► session (existing accounts only)

/onboarding ─► name + mobile ─► SMS OTP (attaches the verified phone) ─► /dashboard
```

- **Email** can create an account (the first OTP sign-in creates the user with the email already verified).
- **Mobile** can only sign in to an existing, fully onboarded account. Phone sign-up on verification is disabled.
- An account is **active** only when `emailVerified && phoneNumberVerified && name`. Otherwise every protected page redirects to `/onboarding`.

## 3. Dependencies

| Depends on | Used for | Layer |
|---|---|---|
| Better Auth (`emailOTP`, `phoneNumber`, `admin`, `nextCookies` plugins) | Sessions, OTP storage and verification, auth tables | infrastructure |
| Prisma (via the Better Auth adapter) | User and Account tables (sessions and verification codes live in Redis via secondary storage) | infrastructure |
| Redis | Rate-limit counters, Better Auth secondary storage, dev OTP mirror | infrastructure |
| MSG91, Resend | Sending OTPs | infrastructure |
| `src/core/errors.ts` | `RateLimitedError`, `ForbiddenError` | all |
| `src/lib/logger.ts` | Logging sends and failures (codes are redacted) | infrastructure |

**Depended on by:** every protected page and server action (guards), and `api/auth/[...all]/route.ts`.
**Depends on no other module.**

## 4. Interfaces

### Domain (pure)
```ts
// domain/roles.ts
export const ROLES = ["USER", "SUPPORT", "FINANCE", "ADMIN", "SUPER_ADMIN"] as const;
export type Role = (typeof ROLES)[number];
export function hasRole(actual: Role, required: Role): boolean;
export function isRole(value: string): value is Role; // type guard for the DB string role

// domain/phone.ts
/** Accepts "9876543210", "+91 98765 43210", "09876543210". Returns "+919876543210" or null. */
export function normalizeIndianMobile(input: string): string | null;
```

### Application (ports and use case)
```ts
// application/ports.ts
export type OtpChannel = "sms" | "email";
export interface OtpSender { send(to: string, code: string): Promise<void> }
export interface RateLimiter {
  hit(key: string, limit: number, windowSec: number): Promise<{ allowed: boolean; retryAfterSec: number }>;
}

// application/check-otp-quota.ts
export function makeCheckOtpQuota(deps: {
  limiter: RateLimiter;
}): (channel: OtpChannel, to: string) => Promise<void>; // throws RateLimitedError
```

### Infrastructure (implementations)
| File | Implements |
|---|---|
| `msg91-sender.ts` | `OtpSender` (sms). Converts `+91…` to `91…` internally. |
| `resend-sender.ts` | `OtpSender` (email) |
| `console-sender.ts` | `OtpSender` (both channels, dev only). Logs the code and mirrors it to `dev:otp:<to>` with a 300 s expiry, for E2E tests. |
| `redis-rate-limiter.ts` | `RateLimiter` (MULTI: SET NX EX + INCR + TTL). Moved to `src/lib/` in phase 4 so deposit can share it; the port moved to `src/core/rate-limiter.ts`. |
| `better-auth.ts` | `betterAuth({...})`. A `hooks.before` middleware runs `checkOtpQuota` on the two OTP-send paths; the plugin callbacks call the senders. |
| `otp-senders.ts` | Picks a sender per channel: real provider when its keys are set, console otherwise. |
| `redis-secondary-storage.ts` | Better Auth `SecondaryStorage` (get, getAndDelete, increment, set, delete) on Redis |

### Composition (`index.ts`)
- Wires `makeOtpSenders(env, redis)` and `makeCheckOtpQuota({ limiter: RedisRateLimiter })` into `makeAuth`. Console senders are used when a provider key is missing; `ConsoleSender` throws in production and `env.ts` requires provider keys there.
- Exports: `auth` (for the route handler), `Role`, `ROLES`, `hasRole`, `isRole`, `normalizeIndianMobile`.

### Presentation
```ts
// presentation/guards.ts
getCurrentUser(): Promise<SessionUser | null>;      // React cache(): one session lookup per request
requireUser(): Promise<SessionUser>;                 // redirects to /sign-in or /onboarding
requireRole(min: Role): Promise<SessionUser>;        // requireUser + hasRole, otherwise ForbiddenError
// presentation/auth-client.ts: createAuthClient with emailOTPClient, phoneNumberClient (adminClient added in phase 6)
// presentation/schema.ts: Zod schemas for email, mobile (uses normalizeIndianMobile), otp, name
```

## 5. Business rules

| # | Rule | Enforced by |
|---|---|---|
| R1 | Account is active only when the email and phone are verified and a name is set | `requireUser` |
| R2 | Email and phone are unique across users | DB unique constraints |
| R3 | Mobile must be an Indian mobile: `+91[6-9]XXXXXXXXX` | `normalizeIndianMobile`, Zod |
| R4 | OTP is 6 digits, expires in 5 min, allows 5 attempts, and email OTPs are stored hashed | Better Auth plugin options |
| R5 | At most 3 OTP sends per 15 min per identifier | `checkOtpQuota` (Better Auth before-hook) + `RateLimiter` |
| R6 | OTP send and verify are also limited per IP | Better Auth `rateLimit` (secondary storage) |
| R7 | Responses never reveal whether an account exists | Same message for known and unknown identifiers |
| R8 | Mobile OTP cannot create accounts | `phoneNumber` plugin without sign-up on verification |
| R9 | Banned users get no access | `requireUser` |
| R10 | New users get role `USER`. Only the seed creates `SUPER_ADMIN`. | `admin({ defaultRole })`, seed |
| R11 | Console OTP senders never run in production | Composition + `env.ts` requires provider keys in production |
| R12 | OTP codes never appear in production logs | Logger `redact`, R11 |

## 6. Test cases

### Unit (`*.test.ts`, no network)
- `accountState`: active; onboarding for empty/blank name, unverified email, missing/unverified phone; banned with no expiry or a future expiry, active after it; ban checked before onboarding.
- `authErrorMessage`: 429 → wait text; wrong code = unregistered number (same text); known codes mapped; unknown codes (including `toString`) fall back.
- `proxy`: no cookie on a protected page → 307 /sign-in; cookie → through; `/` and `/sign-in` public; `/onboarding` protected.
- `hasRole`: every pair in the 5×5 matrix (an equal role passes, a higher role passes, a lower role fails).
- `normalizeIndianMobile`:
  - Accepts `9876543210`, `+919876543210`, `+91 98765 43210` and `09876543210`, all returning `+919876543210`.
  - Rejects `1234567890` (invalid first digit), 9 digits, 11 digits, `+1…`, letters and an empty string.
- `makeCheckOtpQuota` (with a fake limiter):
  - The 4th call for the same identifier throws `RateLimitedError` with `retryAfterSec`.
  - Different identifiers and different channels are counted separately; email is case-insensitive.

### Integration (`*.int.test.ts`, real Redis)
- `RedisRateLimiter`: 3 hits allowed and the 4th blocked. The key expires after the window (use a 1 s window).
- Console sender: writes `dev:otp:<to>`, and it expires.
- Redis secondary storage: get/set with TTL, getAndDelete, increment.

### E2E (`tests/e2e/auth.spec.ts`)
1. A new user goes email → OTP → onboarding (name + mobile → SMS OTP) → `/dashboard`.
2. Sign out, sign in by mobile → `/dashboard`.
3. Opening `/dashboard` while signed out redirects to `/sign-in`.
4. A signed-in user who hasn't finished onboarding is sent from `/dashboard` to `/onboarding`.
5. Requesting a 4th OTP within 15 min shows the "too many requests" message.
6. Mobile sign-in with an unregistered number creates no account and shows the generic message.

Implemented as 4 tests (cases 1, 2 and 4 are one journey), run on the mobile and desktop projects. Codes are read with `GETDEL dev:otp:<to>` (`tests/e2e/helpers.ts`); every test uses a unique email and mobile, so the projects run in parallel without sharing accounts or OTP quotas.

## 7. Implementation notes (Better Auth 1.7.31)

- `makeAuth({ senders, checkOtpQuota })` is a factory; the real instance is built in `index.ts`.
- Better Auth awaits `sendVerificationOTP`/`sendOTP` but **swallows their errors** (the client always gets 200). So the per-identifier quota runs in `hooks.before` on `/email-otp/send-verification-otp` and `/phone-number/send-otp`; `RateLimitedError` becomes `APIError("TOO_MANY_REQUESTS")` → 429. Provider delivery failures are logged, not shown to the client.
- With `secondaryStorage`, sessions and verification values live in Redis, so the schema has no Session/Verification tables.
- Dev email uses the console sender (Resend rejects `@example.com`); set `RESEND_API_KEY` to send real mail.
- The admin plugin requires every custom role in `roles`: ADMIN/SUPER_ADMIN map to `adminAc`, USER/SUPPORT/FINANCE to `userAc`. Staff permissions come from `requireRole()`, not Better Auth. Revisit in phase 6.
- `disabledPaths` switches off password sign-in/reset and email-change endpoints (email change is phase 7 with its own rules).
- No `server-only` in `guards.ts`: importing `next/headers` already fails the build in a client component, and `server-only` would break the schema CLI, which loads `index.ts`. Guards are built by `makeGuards(auth)` in `index.ts` (no import cycle).
- The account-state decision (banned / onboarding / active) is the pure domain function `accountState`; `requireUser` only maps it to redirects.
- The session in Redis holds a copy of the user. Change users only through Better Auth APIs (update-user, phone verify, admin ban), never by writing to the DB directly, or the guards see stale data. Phase 6 bans use the admin API, which also revokes sessions.
- `src/proxy.ts` only checks that a session cookie exists (fast redirect for signed-out visitors); `requireUser()` is the real check. Pages are protected by default; `/` and `/sign-in` are public.
- `(app)/layout.tsx` sets `export const instant = false` (Cache Components): auth gating needs the request before rendering, so there is no static shell.
- Forms live in `presentation/components` and are exported from `index.ts`; app routes only redirect and render them. Client components reach `auth-client.ts` by relative import inside the module.
- `presentation/messages.ts` maps Better Auth error codes to user text. A wrong code, a missing code and an unregistered number share one message (R7).
- After sign-in the form routes with `accountState(data.user)` straight to `/dashboard` or `/onboarding`, instead of relying on the layout redirect.
- Sign-out does a full page load (`window.location.assign`): with Cache Components, client navigation would restore the previous user's preserved page state.
- `ConsoleSender`'s production guard is skipped while `next build` collects pages (`NEXT_PHASE=phase-production-build`), matching `env.ts`.
- OTP callbacks are awaited by Better Auth (no background tasks configured), so send errors reach the client.

## 8. SOLID review

Reviewed 2026-12-22 against the CLAUDE.md checklist, file by file (17 source files, 15 test files).

| Check | Verdict | Evidence |
|---|---|---|
| **S** — one reason to change | Pass | Domain: one rule per file (`roles`, `phone`, `account`). Application: `check-otp-quota` only counts sends. Infrastructure: one vendor per file; `otp-senders` only picks senders; `better-auth.ts` only configures Better Auth. Presentation: guards map state → redirect, `messages` maps codes → text, each form owns one screen, `OtpStep` is shared. |
| **O** — new provider = new file + composition | Pass | A new SMS/email provider is a class implementing `OtpSender` plus one line in `otp-senders.ts`; nothing in application/domain/presentation changes. A new limiter backend is a `RateLimiter` class wired in `index.ts`. |
| **L** — implementations interchangeable | Pass | `OtpSender`: `Msg91Sender`, `ResendSender`, `ConsoleSender` and test fakes all resolve on success and throw on failure. `Msg91Sender` only accepts `+91…`; that is now the documented port contract (`ports.ts`), guaranteed by `phoneNumberValidator`. `RateLimiter`: `RedisRateLimiter` and the unit-test fake return the same shape. |
| **I** — small, client-specific ports | Pass | `OtpSender` and `RateLimiter` have one method each. `EmailClient` is only the slice of the Resend SDK we call. |
| **D** — use cases depend on ports | Pass | `makeCheckOtpQuota` depends on `RateLimiter` only. Guards take `auth` through `makeGuards(auth)`. Enforced by ESLint (step 14): domain/application/core cannot import Next, Prisma, ioredis, Better Auth, vendors or `src/lib`. |
| No cycles | Pass | `import/no-cycle` clean (and proven to catch relative and `@/` cycles). |
| No `any` | Pass | No `any` in `src`. One `as unknown as Auth` in `guards.test.ts` for the fake. |
| YAGNI | Pass after fixes | Every interface has 2+ implementations or a test seam (`OtpSender` 3, `RateLimiter` 1 + fake, `EmailClient` and `fetchFn` are test seams). |

### Findings fixed in this review
1. **Vendor errors were plain `Error`** (CLAUDE.md: translate to `AppError`). Added `UnavailableError` (`UNAVAILABLE`) to `src/core/errors.ts`; MSG91, Resend, the rate limiter and secondary storage now throw it. Sender tests assert the class.
2. **`RateLimitedError.retryAfterSec` was dropped.** The 429 now carries `Retry-After` (verified: 4th send → `429`, `Retry-After: 898`).
3. **Unused public exports.** `index.ts` exported `normalizeIndianMobile`, `hasRole`, `isRole`, `ROLES`, `Role` and `SessionUser`, used by nothing outside the module. Removed; re-export when a caller exists.
4. **`requireUser`/`requireRole` had no unit tests** (only E2E covered `requireUser`). Added `guards.test.ts` (9 tests): each redirect, role allowed/forbidden, missing role = USER, unknown role forbidden, account checked before role.
5. **E2E race after sign-out:** the full page load could leave the Mobile tab unhydrated when clicked. `chooseMobile()` retries until the field appears; 24/24 runs pass.

### Accepted trade-offs
- `better-auth.ts` imports `db`, `redis` and `env` directly instead of receiving them. It is infrastructure (allowed), and its behaviour is covered by integration scripts and E2E. Inject them if `makeAuth` ever needs a unit test.
- The send quota (3 per 15 min) lives as constants in `check-otp-quota.ts`, not config. It changes only with a spec change.
- `requireRole` has no caller until phase 4 (admin queues); kept because it is in the spec, small, and now tested.

### Verify (ROADMAP phase 2)
- Playwright: sign-up → verify email and mobile → sign out → sign in by mobile — passes on mobile and desktop.
- Unit: the 4th send is blocked — `check-otp-quota.test.ts`, plus the E2E "4th code" test.

**Module complete.**
