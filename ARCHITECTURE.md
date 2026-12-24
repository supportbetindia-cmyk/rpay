# ARCHITECTURE.md

Status: **APPROVED 2026-12-22**, revised for Clean Architecture layering.

## 1. Shape

A feature-based modular monolith: one Next.js app, one Postgres database (Neon) and one Redis (Upstash). Each feature module is layered internally (see section 2). Modules talk to each other only through each other's public `index.ts`, never through internals or tables.

```
Browser ──► Next.js (App Router)            presentation
              ├─ Server Components / pages
              ├─ Server Actions (thin: parse → use case → map result)
              ├─ /api/auth/[...all]  (Better Auth handler)
              └─ proxy.ts  (cookie-presence redirect only; not security)
                    │
              src/modules/<feature>/index.ts  (composition root, public API)
                    │
        application (use cases + ports) ──► domain (pure rules)
                    ▲
        infrastructure (Prisma repos, UoW, OTP providers, Redis, Better Auth)
                    │
          PostgreSQL · Redis · MSG91 · Resend
```

## 2. Layers and the dependency rule

An arrow means "may import". Nothing imports upward or sideways into another module's internals.

```
presentation ──► module index.ts ──► application ──► domain ──► src/core
                       │                  ▲
                       └──► infrastructure┘ (implements application ports)
```

| Layer | Contains | May import | Must not import |
|---|---|---|---|
| **domain** | Types, pure rules (rate conversion, state transitions, UTR normalization, role rank), domain errors | `src/core` | `next`, `react`, Prisma, `ioredis`, `better-auth`, infrastructure, `src/lib` |
| **application** | Use cases (factory functions) and ports (interfaces for repos, providers, unit of work, clock) | domain, `src/core` | same list as domain |
| **infrastructure** | Prisma repositories and unit of work, OTP providers, Redis rate limiter, Better Auth config | application ports, domain, `src/core`, `src/lib` | presentation |
| **presentation** | Pages (`src/app`), server actions, feature components, guards | module `index.ts`, `src/core`, `src/components` | another module's internals; infrastructure directly |
| **composition** (`modules/<m>/index.ts`) | Wires infrastructure into use cases and exports the public API | everything inside its own module | — |

Enforced by ESLint (`eslint.config.mjs`): `import/no-cycle` across `src` (generated code is not parsed); `no-restricted-imports` blocks deep imports into another module (`@/modules/*/*`) everywhere, and blocks framework/vendor/`src/lib` imports plus outer layers from `src/core`, `application` and `domain` (domain also may not import `application`).

**Proportionality (KISS/YAGNI).** A layer is a folder only when it has content. Money modules (wallet, deposit, withdrawal) use all four layers. Thin modules (audit, notification, config) can be application + infrastructure only. No empty folders. No interface unless it has two real implementations or is a seam that tests need.

### Module dependency graph (acyclic)

```
deposit    ──► wallet, config, audit, notification
config     ──► audit
user       ──► auth, audit
withdrawal ──► wallet, payout-method, config, audit, notification
auth, wallet, payout-method, audit, notification ──► (no other modules)
src/app (pages, admin) ──► any module's index.ts
```

### Where abstractions exist, and where they don't

| Abstraction | Why |
|---|---|
| Repository ports per aggregate (`WalletRepo`, `DepositRepo`, …) | Use cases stay free of Prisma, and unit tests can use in-memory fakes |
| `UnitOfWork.run(fn)` in `src/core` | One atomic transaction across modules without leaking Prisma. The `Tx` handle is opaque. `src/lib/unit-of-work.ts` wraps `db.$transaction` (READ COMMITTED, 10 s to get a connection, 15 s per transaction, busy pool → `UnavailableError`); `prismaTx(tx)` is the only unwrap. The shared instance is `uow` in `src/lib/db.ts`. |
| `OtpSender` strategy | Two real implementations per channel today: MSG91 or console (SMS), Resend or console (email). Chosen in composition from env. |
| `RateLimiter` port | Redis implementation; an in-memory fake in unit tests |
| `Clock` port | Deterministic expiry tests |
| **Not abstracted: Better Auth** | It's a framework that owns its tables. Wrapping it adds code with no second implementation. The auth module exposes guards instead. |
| **Not abstracted yet: payment provider strategy** | Only one flow exists (manual admin verification). A real gateway works differently (webhooks, async callbacks), so an interface designed now would be guessed wrong. At go-live, add a `PaymentVerifier` port with `ManualVerifier` plus the gateway implementation. |

### Cross-module transactions

```ts
// deposit/application/approve-deposit.ts (shape only)
uow.run(async (tx) => {
  await deposits.transition(tx, id, "UNDER_REVIEW", "APPROVED"); // 0 rows → InvalidTransitionError
  await wallet.credit(tx, { userId, rp, ref: { type: "deposit", id } }); // unique ledger key
  await audit.record(tx, { actorId, action: "deposit.approve", ... });
});
```
Each module's public API accepts the opaque `tx`, so deposit never touches wallet tables.

### Dependency injection

Factory functions, no DI container: `makeApproveDeposit(deps) → (input) => Promise<...>`. Real dependencies are wired once, in the module's `index.ts`. Tests call the factory with fakes.

### Errors and logging

- **`src/core/errors.ts`:** `AppError(code, message)` and its subclasses `NotFoundError`, `ConflictError`, `ValidationError`, `ForbiddenError`, `RateLimitedError`, `UnavailableError` (an external service failed), `InsufficientBalanceError`, `InvalidTransitionError` (a conditional status update matched 0 rows) and `ReauthRequiredError` (a sensitive admin action needs a sign-in younger than 30 minutes).
- **Vendor errors** are translated in infrastructure (Prisma `P2002` becomes `ConflictError`). Vendor error types never cross a layer.
- **`src/lib/action.ts`:** one `runAction(schema, handler)` wrapper used by every server action. It parses input with Zod, calls the use case, and maps an `AppError` to `{ ok: false, code, message }`. Unknown errors are logged with a request ID and returned as a generic message.
- **Logging:** `pino` in `src/lib/logger.ts`, JSON output, with `redact` covering `otp`, `code`, `accountNumber`, `authorization` and `cookie`. Each money state change logs one line `{ action, entityId, actorId, requestId }`. The DB `AuditLog` stays the source of truth for admin actions; logs are for operations.

### Testing pyramid

| Level | Covers | Location | Tool |
|---|---|---|---|
| Unit | Domain functions; use cases with in-memory fakes | next to code, `*.test.ts` | Vitest |
| Integration | Prisma repos + unit of work on real Postgres (Neon `test` branch): constraints, triggers, concurrency; Redis limiter. `src/test/test-db.ts` builds its own client and refuses to run against the dev database; files run one at a time (they TRUNCATE). | `*.int.test.ts` | Vitest, `DATABASE_URL_TEST` |
| E2E | User flows in a browser | `tests/e2e` | Playwright |

Money guarantees (atomicity, idempotency, no overdraw) are proven at the **integration** level. Fakes only test orchestration.

Integration tests may import infrastructure files directly (ESLint's `no-restricted-imports` is off for `src/**/*.int.test.ts`).

## 3. Key decisions

| Decision | Choice | Why |
|---|---|---|
| Mutations | Server Actions, plus Route Handlers only where an external caller needs one (Better Auth) | Fewer files, typed end to end, CSRF protected by Next |
| Layering | Clean Architecture layers per module (section 2) | Business logic is independent of Next, Prisma and vendors, and testable with fakes |
| Auth | Better Auth with the `emailOTP`, `phoneNumber` and `admin` plugins. Redis as secondary storage. | Passwordless out of the box |
| Authorization | `requireUser()` / `requireRole(min)` / `requireRecentRole(min)` called at the top of every action and protected page. `src/test/rbac.int.test.ts` calls every exported action with a too-low role, an old session and no session, and fails if an action is missing from its table. | `proxy.ts` alone is not enough (actions can be called directly) |
| Money | `bigint` paise / `bigint` RP (branded types in `src/core/money.ts`), `Decimal` rates. Rate snapshot stored on each order. | No float drift. Rate changes don't rewrite history. |
| Wallet concurrency | Single-statement conditional updates (`UPDATE … WHERE available >= x`) plus `CHECK >= 0` | No explicit locks needed. Correct under READ COMMITTED. |
| Idempotency | Conditional status transition plus unique ledger key, inside one `UnitOfWork.run` | A retry or double-click becomes a no-op, not a double credit |
| Ledger immutability | Postgres trigger rejecting UPDATE/DELETE on `LedgerEntry` and `AuditLog` | Enforced below the app |
| QR codes | Generated from `upi://pay?pa=…&pn=…&am=…&tn=<orderRef>&cu=INR` by one `upiPayUri` (`src/core/upi.ts`) and drawn by `<UpiQr>`. Used for the buyer QR, the admin preview (no amount) and, from phase 5, the seller payout QR. | No file storage. Amount and reference are prefilled. |
| Client data | TanStack Query for polling status pages. Server Components for everything else. | Zustand gets added only if real cross-component client state shows up |
| Payments | `PAYMENT_MODE=simulated` only. Manual verification. | No gateway code until a provider is approved |
| Env | `src/env.ts` parses `process.env` with Zod at boot | Fail fast |

## 4. Money flows

### Deposit (buy)
1. `createDeposit(userId, rpAmount)` reads the active buy rate, computes `inrPaise`, picks an active UPI ID under its daily cap, and inserts `deposit(status=AWAITING_PAYMENT, rate snapshot, expiresAt)`.
2. The user pays outside the app and calls `submitUtr(depositId, utr)`. The UTR is normalized and inserted (unique). Status becomes `UNDER_REVIEW`.
3. Admin `approveDeposit(id)` runs **one transaction**:
   - `UPDATE deposit SET status='APPROVED' WHERE id=? AND status='UNDER_REVIEW' AND user_id <> :admin`. If 0 rows changed, abort (an admin never reviews their own deposit).
   - `UPDATE wallet SET available = available + rp`
   - `INSERT ledger_entry(kind=DEPOSIT_CREDIT, ref=deposit:id, …)` (unique)
   - `INSERT audit_log`, `INSERT notification`
4. Reject: a conditional status update plus audit and notification. The ledger is untouched.
5. Expiry is lazy: an open order past `expiresAt` is marked `EXPIRED` the next time the user acts on it.

Full rules (D1–D13) and the review: `docs/modules/deposit.md`.

### Withdrawal (sell)
1. `createWithdrawal(userId, rp, payoutMethodId)` runs one transaction:
   - `UPDATE wallet SET available = available - rp, locked = locked + rp WHERE user_id=? AND available >= rp`. If 0 rows changed, return "insufficient balance".
   - insert `withdrawal(PENDING, sell-rate snapshot, payout snapshot)` and `ledger_entry(WITHDRAWAL_LOCK)`
2. User cancel or admin reject: conditional status update, `locked -= rp, available += rp`, `ledger_entry(WITHDRAWAL_UNLOCK)`.
3. Admin claim moves it to `PROCESSING` (the user can no longer cancel). The admin pays out manually, then `markPaid(id, payoutRef)`: conditional status update, `locked -= rp`, `ledger_entry(WITHDRAWAL_DEBIT)`.

A nightly reconciliation job asserts `wallet.available/locked == SUM(ledger)` per user and alerts on any mismatch.

## 5. Folder structure

```
rpay/
├─ prisma/  schema.prisma · migrations/ (incl. raw-SQL triggers/CHECKs) · seed.ts
├─ prisma.config.ts
├─ src/
│  ├─ app/                         # presentation: routes only (Next requires them here)
│  │  ├─ (auth)/sign-in/  onboarding/
│  │  ├─ (app)/                    # layout calls requireUser()
│  │  │  ├─ dashboard/  buy/  buy/[id]/  sell/  sell/[id]/  history/  profile/  payout-methods/
│  │  │  ├─ activity.ts             # merges a user's buys and sells for Home and History
│  │  ├─ (admin)/admin/             # layout calls requireRole("SUPPORT")
│  │  │  ├─ page.tsx                # home: stats from each module's queries
│  │  │  ├─ deposits/  withdrawals/  upi/  settings/  users/  users/[id]/  audit/
│  │  ├─ api/auth/[...all]/route.ts
│  │  └─ layout.tsx  page.tsx  globals.css
│  ├─ core/                        # shared kernel: pure TS, no dependencies
│  │  ├─ errors.ts                 # AppError + subclasses
│  │  ├─ money.ts                  # Rp, Paise, Rate branded bigints
│  │  ├─ rate-limiter.ts           # RateLimiter port + throttle() (shared by auth, deposit, config, …)
│  │  ├─ result.ts                 # ActionResult<T>
│  │  ├─ roles.ts                  # ROLES (rank order), hasRole, isRole, roleLabel
│  │  ├─ time.ts                   # istDayStart (midnight in India), statWindows (today / 7 / 30 days)
│  │  ├─ upi.ts                    # isUpiId, normalizeUpiId, upiPayUri
│  │  └─ unit-of-work.ts           # UnitOfWork port, opaque Tx type
│  ├─ lib/                         # shared infrastructure
│  │  ├─ db.ts  redis.ts  logger.ts  utils.ts
│  │  ├─ unit-of-work.ts           # Prisma UnitOfWork, prismaTx(); `uow` instance in db.ts
│  │  ├─ redis-rate-limiter.ts     # RateLimiter on Redis (MULTI: SET NX EX + INCR + TTL)
│  │  ├─ prisma-errors.ts          # uniqueIndex(): which unique index a P2002 hit
│  │  ├─ request-meta.ts           # IP + user agent for audit rows
│  │  ├─ reference.ts              # RP… / WD… order references
│  │  ├─ field-crypto.ts           # AES-256-GCM field encryption + HMAC hash (account numbers)
│  │  └─ action.ts                 # runAction(): Zod parse → use case → ActionResult
│  ├─ modules/
│  │  ├─ auth/
│  │  │  ├─ domain/                # account.ts (banned/onboarding/active), phone.ts (normalize/validate)
│  │  │  ├─ application/           # ports.ts (OtpSender), check-otp-quota.ts
│  │  │  ├─ infrastructure/        # better-auth.ts, msg91-sender.ts, resend-sender.ts,
│  │  │  │                         # console-sender.ts, otp-senders.ts, redis-secondary-storage.ts
│  │  │  ├─ presentation/          # guards.ts, auth-client.ts, schema.ts, components/
│  │  │  └─ index.ts               # composition root + public API
│  │  ├─ wallet/
│  │  │  ├─ domain/                # ledger.ts (LedgerKind, deltasFor)
│  │  │  ├─ application/           # ports.ts (WalletRepo), wallet-service.ts
│  │  │  ├─ infrastructure/        # prisma-wallet-repo.ts (+ .int.test.ts)
│  │  │  └─ index.ts               # credit, lock, unlock, debit, getBalance, reconcile
│  │  ├─ deposit/
│  │  │  ├─ domain/                # pricing, limits, utr, upi, expiry
│  │  │  ├─ application/           # ports.ts, 5 use cases, shared.ts, fake-world.ts (test fake)
│  │  │  ├─ infrastructure/        # prisma-deposit-repo.ts, prisma-deposit-queries.ts (+ .int.test.ts)
│  │  │  ├─ presentation/          # actions.ts, schema.ts, components/
│  │  │  ├─ composition.ts         # wires the use cases (only actions.ts imports it, avoids a cycle)
│  │  │  └─ index.ts               # public API: queries, types, components
│  │  ├─ config/
│  │  │  ├─ application/           # ports.ts (UpiAccountRepo, SettingsRepo), upi-admin.ts, settings-admin.ts (rates, pause), fakes
│  │  │  ├─ infrastructure/        # prisma-config.ts (rate, pause, UPI reads), prisma-upi-repo.ts, prisma-settings-repo.ts (+ .int.test.ts)
│  │  │  ├─ presentation/          # actions.ts, schema.ts, components/ (UPI screen, rate form, pause switches)
│  │  │  ├─ composition.ts         # wires the UPI and settings admin use cases
│  │  │  └─ index.ts               # reads + components
│  │  ├─ payout-method/
│  │  │  ├─ domain/                # payout.ts (account/IFSC normalize, mask, 24 h cooling)
│  │  │  ├─ application/           # ports.ts, payout-methods.ts (add/remove/getUsable), fake-payout.ts
│  │  │  ├─ infrastructure/        # prisma-payout-method-repo.ts (+ .int.test.ts)
│  │  │  ├─ presentation/          # actions.ts, schema.ts, components/
│  │  │  ├─ composition.ts  index.ts
│  │  ├─ withdrawal/
│  │  │  ├─ domain/                # pricing (floor), limits, payout-ref
│  │  │  ├─ application/           # ports.ts, create/cancel, review.ts (claim/approve/paid/reject/release), fake-world.ts
│  │  │  ├─ infrastructure/        # prisma-withdrawal-repo.ts, prisma-withdrawal-queries.ts (+ .int.test.ts)
│  │  │  ├─ presentation/          # actions.ts, schema.ts, components/ (sell form, admin queue)
│  │  │  ├─ composition.ts  index.ts
│  │  ├─ audit/
│  │  │  ├─ infrastructure/        # prisma-audit.ts (record), prisma-audit-queries.ts (listAuditLog)
│  │  │  ├─ presentation/          # change-lines.ts (action labels, before → after in words)
│  │  │  └─ index.ts
│  │  ├─ notification/             # infrastructure/prisma-notification.ts + index.ts only
│  │  └─ user/
│  │     ├─ domain/                # rank.ts (who may change whom)
│  │     ├─ application/           # ports.ts (UserRepo, RevokeSessions), manage-user.ts (suspend/unsuspend/setRole), fake-users.ts
│  │     ├─ infrastructure/        # prisma-user-repo.ts, prisma-user-queries.ts (list, detail, count) (+ .int.test.ts)
│  │     ├─ presentation/          # actions.ts, schema.ts, components/
│  │     ├─ composition.ts  index.ts
│  ├─ components/                  # shared UI: ui/ (shadcn), AppShell, Money, RpAmount, StatusBadge, UpiQr, ActivityList
│  ├─ test/                        # test-db.ts: Neon test-branch client + reset helpers; rbac.int.test.ts
│  ├─ env.ts
│  └─ proxy.ts
├─ scripts/set-role.ts             # pnpm user:role <email> <ROLE> (dev only)
├─ tests/e2e/                      # Playwright
├─ docs/modules/<module>.md        # module spec, written before implementation
└─ ARCHITECTURE.md  REQUIREMENTS.md  DATABASE.md  ROADMAP.md  CLAUDE.md
```

## 6. Design system (UI)

- **Tokens** live in `globals.css` as CSS variables that shadcn consumes: one neutral scale, one accent, and semantic success/warning/danger. Light mode first, with dark mode via the same tokens.
- **Type:** one sans (Inter or Geist). Money uses `tabular-nums` and a larger weight. RP and ₹ are always formatted by a single `<Money>` / `<RpAmount>` component.
- **Surfaces:** flat cards with 1 px borders. No gradients. Shadows only on overlays. Motion is limited to 150 ms opacity/transform for state changes.
- **Mobile:** bottom tab bar (Home, Buy, Sell, History, Profile). On desktop it becomes a left rail. The admin area is desktop-first with dense tables.
- **Status:** a single `<StatusBadge status>` mapping, so every screen shows the same colour and label for the same state.

## 7. Environment variables

See `.env.example`. All of them are validated in `src/env.ts`.

| Var | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection used by the app (Neon pooled URL) |
| `DIRECT_URL` | yes | Direct Postgres URL used by the Prisma CLI for migrations |
| `DATABASE_URL_TEST` | integration tests | Neon `test` branch; tables there get truncated. Read by `src/test/test-db.ts`, not `env.ts` |
| `REDIS_URL` | yes | Redis connection |
| `BETTER_AUTH_SECRET` | yes | Session signing, ≥ 32 random bytes |
| `BETTER_AUTH_URL` | yes | Public base URL of the app |
| `MSG91_AUTH_KEY` | prod | MSG91 API key |
| `MSG91_OTP_TEMPLATE_ID` | prod | DLT-approved OTP template |
| `RESEND_API_KEY` | prod | Resend API key |
| `EMAIL_FROM` | yes | e.g. `RPay <no-reply@yourdomain>` (verified domain) |
| `FIELD_ENCRYPTION_KEY` | yes | 32-byte base64 key for AES-256-GCM (bank account numbers) |
| `PAYMENT_MODE` | yes | `simulated` (only value allowed until compliance sign-off) |
| `SUPER_ADMIN_EMAIL` | seed | Email promoted to SUPER_ADMIN by the seed |
| `NODE_ENV` | yes | Standard |
| `E2E_BASE_URL` | no | Playwright base URL, default `http://localhost:3000`. Read by `playwright.config.ts` only |

In development, if the MSG91 or Resend keys are absent, OTPs are printed to the server console. In production, missing keys fail the boot.
