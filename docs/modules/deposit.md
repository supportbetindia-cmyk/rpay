# Module spec: deposit (buy flow)

Status: **COMPLETE 2026-12-22** (approved the same day, with all six decisions in section 9). Roadmap phase 4. Review in section 12.

Phase 4 also brings three small modules that deposit depends on (config, audit, notification). They're specified in section 8 rather than in three separate docs, because each one is a single table plus one or two functions.

## 1. Responsibilities

**Does:**
- Creates a buy order: converts the amount at the current buy rate, stores a **rate snapshot**, assigns a receiving UPI ID, and sets an expiry time.
- Builds the `upi://pay` link for the QR code, with the amount and the order reference prefilled.
- Accepts the user's UTR (required) and app transaction ID (optional) against their own open order. Each UTR can be used once, ever.
- Lets the user cancel an order they haven't paid.
- Lets the admin approve an order (credits the wallet) or reject it (with a reason). Each review is one transaction: status change + wallet credit + audit row + notification.
- Expires orders whose time has run out.
- Pages: Buy, order status, dashboard balance and pending orders, admin deposit queue.

**Does not:**
- Verify payments automatically. An admin always checks the UTR and amount against the bank statement (A-5). There's no gateway code (`PAYMENT_MODE=simulated`).
- Edit rates or UPI IDs, or pause buying. That's admin work in phase 6; phase 4 uses seeded values.
- Re-open a rejected deposit (Q5). That's an admin tool in phase 6 (decision 4).
- Send email, or show a notifications page. Phase 4 writes in-app notification rows; the page and the email copy come in phase 7 (decision 4).
- Run a background job. Expiry is checked whenever an order is read or acted on; the sweep job comes in phase 8.

## 2. Status flow

```
AWAITING_PAYMENT ─submitUtr─► UNDER_REVIEW ─approve─► APPROVED   (wallet credited)
      │                              └─reject──► REJECTED   (UTR stays burned)
      ├─expire─► EXPIRED     (expiresAt passed, no UTR)
      └─cancel─► CANCELLED   (user, before submitting a UTR)
```

Every arrow is a conditional `UPDATE … WHERE id = ? AND status = :from`. If 0 rows change, the whole transaction aborts (`InvalidTransitionError`). That's how "a stale approve is a no-op" works.

## 3. Operations

| Operation | Who | Does | Fails when |
|---|---|---|---|
| `createDeposit` | user | Expires the user's own stale open order, reads the buy rate, computes RP ↔ paise, checks limits, picks a UPI ID, inserts the order | amount outside ₹100–₹50,000; daily ₹50,000 reached; the user already has an open order; no UPI ID has room left today; rate limit |
| `submitUtr` | user (owner) | Normalizes the UTR, then `AWAITING_PAYMENT → UNDER_REVIEW` with `utr`, `appTxnId`, `submittedAt` | not 12 digits; UTR already used; order not theirs or not open; order expired (marked `EXPIRED`); rate limit |
| `cancelDeposit` | user (owner) | `AWAITING_PAYMENT → CANCELLED` | order not open |
| `approveDeposit` | FINANCE+ | `UNDER_REVIEW → APPROVED` + `wallet.credit` + audit + notification, one transaction | already reviewed (no-op); rate limit |
| `rejectDeposit` | FINANCE+ | `UNDER_REVIEW → REJECTED` + reason + audit + notification, one transaction | already reviewed (no-op); reason missing (3–500 chars); rate limit |

Reads (no business logic, so no use case or port): the user's order, the user's order list, the admin queue filtered by status (oldest first, cursor pages of 50), and the admin detail view. SUPPORT+ can read the queue; only FINANCE+ sees the approve/reject buttons, and the server enforces the role on each action.

## 4. Dependencies

| Depends on | Used for | Layer |
|---|---|---|
| `wallet` (index) | `credit(tx, …)` on approve; `getBalance` on the dashboard | application, presentation |
| `config` (new, section 8) | Current rate, active UPI IDs | application |
| `audit` (new, section 8) | `record(tx, …)` on approve and reject | application |
| `notification` (new, section 8) | `notify(tx, …)` on approve and reject | application |
| `auth` (index) | `requireUser`, `requireRole` in server actions and pages | presentation |
| `src/core/unit-of-work.ts` | `Tx`, `UnitOfWork` | application |
| `src/core/money.ts` | `Rp`, plus new `Paise` and `Rate` | all |
| `src/core/errors.ts` | new `InvalidTransitionError`; existing `ValidationError`, `ConflictError`, `NotFoundError`, `RateLimitedError`, `UnavailableError` | all |
| `src/core/rate-limiter.ts` (moved, see below) | `RateLimiter` port | application |
| `src/lib/action.ts` (new) | `runAction()` for every server action | presentation |
| `qrcode` (**new dependency**) | Renders the `upi://pay` link to an SVG on the server. Building a QR encoder by hand is a lot of fiddly code to get wrong. | presentation |

**One refactor in auth:** deposit needs the rate limiter, but modules can't import another module's internals. I'll move the `RateLimiter` interface to `src/core/rate-limiter.ts` and `RedisRateLimiter` to `src/lib/redis-rate-limiter.ts` (with its existing tests). Auth then imports it from there. There's no behaviour change.

The module graph matches ARCHITECTURE.md: `deposit → wallet, config, audit, notification`, with no cycles.

## 5. Interfaces

### Shared kernel (`src/core`)
```ts
// money.ts (added)
export type Paise = bigint & { readonly __brand: "Paise" };   // > 0
export type Rate  = bigint & { readonly __brand: "Rate" };    // INR per RP × 10_000, > 0 (Decimal(12,4) as an integer)
export function paise(v: bigint): Paise;  // throws ValidationError unless > 0
export function rate(v: bigint): Rate;    // throws ValidationError unless > 0

// errors.ts (added)
export class InvalidTransitionError extends AppError {}  // code "INVALID_TRANSITION"

// rate-limiter.ts (moved from auth, unchanged)
export interface RateLimiter { hit(key, limit, windowSec): Promise<{ allowed; retryAfterSec }> }
```
A rate never becomes a JS `number`. Infrastructure converts Prisma's `Decimal` to and from its string form (`"1.0500"` ↔ `10500n`).

### Domain (`modules/deposit/domain`), pure functions
| File | Function | Rule |
|---|---|---|
| `pricing.ts` | `priceForRp(rp, rate): Paise` | `ceil(rp × rate / 100)`. Any fractional paisa rounds up, in the platform's favour (Q3). |
| | `rpForPaise(paise, rate): Rp` | `floor(paise × 100 / rate)`. Used when the user types INR; the price is then recomputed from that RP, so the stored pair always agrees. |
| `limits.ts` | `checkAmount(paise)`, `checkDaily(todayPaise, paise)` | ₹100 ≤ amount ≤ ₹50,000; today's total plus this amount ≤ ₹50,000. "Today" means since midnight IST; it counts orders that are open, under review, or approved. |
| | `istDayStart(now): Date` | Midnight Asia/Kolkata (UTC+5:30, no DST) |
| `utr.ts` | `normalizeUtr(input): string` | Strips spaces and hyphens; must then be exactly 12 digits, otherwise `ValidationError` |
| `upi.ts` | `pickUpiAccount(accounts, usedToday, paise)` | The active account with the least use today that still has room under its daily cap. None left → `UnavailableError("Buying is unavailable right now")`. |
| | `upiPayUri({ upiId, payeeName, paise, reference })` | `upi://pay?pa=…&pn=…&am=123.45&tn=<reference>&cu=INR` (amount formatted from paise as a string, never through floats) |
| `expiry.ts` | `PAY_WINDOW`, `UTR_WINDOW`, `isExpired(d, now)` | See decision 2 |

The Buy form imports `priceForRp`/`rpForPaise` to show a live quote. That's safe because the server recomputes everything on create (N-6). The client's number is only a preview.

### Application (`modules/deposit/application`)
```ts
// ports.ts
export interface DepositRepo {
  insert(tx, d: NewDeposit): Promise<Deposit>;                         // generates the reference; open-order clash → ConflictError
  expireStaleOpen(tx, userId, now): Promise<void>;                     // AWAITING_PAYMENT with expiresAt <= now → EXPIRED
  sumToday(tx, userId, since): Promise<bigint>;                        // paise, open + review + approved
  upiUsageSince(tx, since): Promise<Map<string, bigint>>;              // upiAccountId → paise
  transition(tx, t: Transition): Promise<Deposit | null>;             // conditional; null = 0 rows
  // Transition = { id, from, to, set?, userId?, notOwnedBy?, notExpiredAt? }: each optional field adds a WHERE condition
  find(tx, id): Promise<Deposit | null>;                               // only to explain *why* a transition failed
}
```
Duplicate UTR → `ConflictError("This UTR has already been used")`, translated from the unique index in infrastructure.

Use cases, each `makeX(deps) → (input) => Promise<…>`, with deps `{ uow, repo, config, wallet, audit, notify, limiter, clock }` as each one needs:
`create-deposit.ts`, `submit-utr.ts`, `cancel-deposit.ts`, `approve-deposit.ts`, `reject-deposit.ts`.

Approve, in shape:
```ts
await uow.run(async (tx) => {
  const d = await repo.transition(tx, id, "UNDER_REVIEW", "APPROVED", { reviewedById: actorId, reviewedAt: now });
  if (!d) throw new InvalidTransitionError("This deposit was already reviewed");
  await wallet.credit(tx, { userId: d.userId, amount: rp(d.rpAmount), depositId: d.id, actorId });
  await audit.record(tx, { actorId, action: "deposit.approve", entityType: "deposit", entityId: d.id,
                           before: { status: "UNDER_REVIEW" }, after: { status: "APPROVED", rp, paise, utr }, ip, userAgent });
  await notify(tx, { userId: d.userId, title: "RP added", body: `${rp} RP credited for ${d.reference}`, href: `/buy/${d.id}` });
});
```

### Infrastructure
`prisma-deposit-repo.ts` (conditional updates via Prisma `updateMany` with the full WHERE, then a re-read) and `prisma-deposit-queries.ts` (reads for pages). References are `RP` plus 8 Crockford base-32 characters from `crypto.randomInt` (about 40 bits). A collision is not retried: the transaction is already aborted, so the user gets "Couldn't create the order. Please try again."

### Presentation
- `actions.ts`: `createDepositAction`, `submitUtrAction`, `cancelDepositAction`, `approveDepositAction`, `rejectDepositAction`. Each runs through `runAction(schema, …)`, starts with `requireUser()`/`requireRole("FINANCE")`, and passes `ip`/`userAgent` from `headers()` to the admin use cases.
- Components: `BuyForm` (RP ⇄ INR toggle, live quote, 360 px first), `DepositView` (status, QR, UPI ID, `UtrForm`, `CancelButton`), `DepositList`, `AdminDepositList`, `ReviewActions` (native `<dialog>` showing the exact amount, UTR and UPI ID before confirming; reject requires a reason).
- New shared UI in `src/components`: `<Money paise>`, `<RpAmount rp>` (tabular numerals) and `<StatusBadge status>`, as CLAUDE.md requires.

### Routes
`(app)/buy`, `(app)/buy/[id]`, `(app)/dashboard` (real balance, INR value at the sell rate, pending orders, a Buy button), `(admin)/admin/deposits` (gated with `requireRole("SUPPORT")`).

### Public API (`modules/deposit/index.ts`)
The five actions plus the read queries the pages use. Nothing else.

## 6. Business rules

| # | Rule | Enforced by |
|---|---|---|
| D1 | The server computes every amount from the DB rate. The client sends only `{ rp }` or `{ inrPaise }`. | use case + Zod schema |
| D2 | The rate, price and UPI ID are snapshotted on the order and never change after creation. | no update path for those columns |
| D3 | ₹100–₹50,000 per order; ₹50,000 per user per IST day. | domain `limits.ts` |
| D4 | At most one `AWAITING_PAYMENT` order per user. | partial unique index (decision 1) |
| D5 | A UTR is 12 digits after normalization and is unique across all deposits forever, including rejected ones (Q5). | domain + unique index + CHECK |
| D6 | Only the owner can submit a UTR or cancel, and only while the order is open and not expired. | conditional `WHERE userId AND status AND expiresAt > now` |
| D7 | Approve and reject work only from `UNDER_REVIEW`. A second attempt changes nothing and returns "already reviewed". | conditional update |
| D8 | Approve = status + credit + audit + notification in **one** transaction. If any part fails, nothing is applied. | `uow.run` |
| D9 | Each deposit is credited at most once, even if the status check were bypassed. | wallet's unique ledger key |
| D10 | Every admin mutation writes an `audit_log` row in its transaction. | use case |
| D11 | Rate limits (Redis): create 10/h per user, UTR submit 5 per 15 min per user, admin review 60/min per admin. | `RateLimiter` |
| D12 | The seeded UPI ID uses a handle that doesn't exist (`rpay.simulated@nopsp`), so scanning the QR in simulated mode can never pay a real person. | seed |
| D13 | An admin can't approve or reject their own deposit (added during the review). The UI hides the buttons; the server refuses with `ForbiddenError`. | conditional `WHERE userId <> actorId` + UI |

## 7. Schema (migration `deposit`)

Tables as in DATABASE.md, named `deposit`, `upi_account`, `rate`, `notification` and `audit_log` with `@@map` (the same convention as the wallet). Foreign keys to `user` and `upi_account` use `onDelete: Restrict`. One change from DATABASE.md: `rate.createdById` becomes nullable, so seeded rows don't need an admin user (decision 5).

Raw SQL:
```sql
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_amounts_pos" CHECK ("rpAmount" > 0 AND "inrPaise" > 0);
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_utr_format"  CHECK ("utr" IS NULL OR "utr" ~ '^[0-9]{12}$');
CREATE UNIQUE INDEX "deposit_one_open_per_user" ON "deposit" ("userId") WHERE "status" = 'AWAITING_PAYMENT';
ALTER TABLE "rate" ADD CONSTRAINT "rate_spread" CHECK ("sellRate" > 0 AND "sellRate" <= "buyRate");
ALTER TABLE "upi_account" ADD CONSTRAINT "upi_cap_pos" CHECK ("dailyCapPaise" > 0);
CREATE TRIGGER "audit_log_immutable" BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();   -- function exists from the wallet migration
```
`prisma/seed.ts` (`pnpm db:seed`, idempotent): one rate row (buy ₹1.0000/RP, sell ₹0.9500/RP, placeholders until phase 6) and one UPI account (cap ₹5,00,000/day).

## 8. Supporting modules (application + infrastructure only)

| Module | Public API (`index.ts`) | Notes |
|---|---|---|
| `config` | `getCurrentRate(tx): { id, buy: Rate, sell: Rate }`; `listActiveUpiAccounts(tx)` | Latest `rate` row = current. No rate → `UnavailableError`. Editing comes in phase 6. |
| `audit` | `record(tx, entry)` | Insert only; the table is append-only through the trigger. The viewer comes in phase 6. |
| `notification` | `notify(tx, { userId, title, body, href? })` | Insert only in phase 4; listing, read state and email come in phase 7. |

Each one is a single Prisma file plus `index.ts`. They have no port, because no use case of theirs needs a fake: deposit's unit tests fake them by passing plain functions.

## 9. Decisions (approved 2026-12-22)

1. **One open order per user** (D4, recommended). It stops order spam, makes the daily limit race-free, and keeps "which QR do I pay?" unambiguous. The user can cancel and start again. The alternative is any number of open orders, which needs a per-user lock to keep the daily cap correct.
2. **Expiry (Q4: 30 min to pay, 24 h to submit the UTR).** `expiresAt` is set to 24 h after creation and is the hard cut-off for submitting a UTR. The page shows "Pay within 30 minutes" as guidance, but nothing expires at 30 min, because a user who paid at minute 29 must still be able to submit the next morning. The admin still matches the exact amount against the statement.
3. **Specify config, audit and notification inside this doc** (section 8) instead of three separate docs.
4. **Defer within the roadmap:** re-opening a rejected deposit and admin re-auth (fresh OTP) before money actions go to phase 6 (admin); email notifications and the notifications page go to phase 7, which already lists that page. Phase 4 still records every notification, so nothing is lost.
5. **`rate.createdById` nullable** (null = seeded).
6. **New dependency `qrcode`** (with `@types/qrcode`) for server-rendered SVG QR codes.

## 10. Test cases

### Unit (`*.test.ts`, fakes)
- `pricing`: 100 RP at ₹1.0000 = 10,000 paise; a fractional paisa rounds up; INR → RP floors, and the recomputed price ≤ the INR typed; there's no `number` anywhere (type tests).
- `limits`: ₹99.99 and ₹50,000.01 rejected, the edges accepted; daily total over the limit rejected; `istDayStart` at 18:29 UTC vs 18:31 UTC.
- `utr`: `"1234 5678 9012"` and `"1234-5678-9012"` normalize; 11 or 13 digits, or letters, are rejected.
- `upi`: picks the least used; skips inactive or full accounts; none left → `UnavailableError`. The URI encodes the payee name and formats paise as `"123.45"` and `"100.00"`.
- Use cases with a fake repo, config, wallet, audit and notify: create stores the snapshot; submit on an expired order → `EXPIRED` plus an error; submit on someone else's order → `NotFoundError`; approve calls credit, audit and notify with the right values; approve with `null` from `transition` → `InvalidTransitionError` and no credit; reject without a reason → `ValidationError`; rate limit → `RateLimitedError` before any DB work.
- `runAction`: Zod failure → `VALIDATION`; `AppError` → its code; an unknown error → generic message, logged.

### Integration (`*.int.test.ts`, Neon test branch)
- **20 parallel approves → 1 credit**, 19 `InvalidTransitionError`; the balance increases once.
- **Approve vs reject race** → exactly one wins; with reject, no ledger entry.
- **Parallel duplicate UTR** on 20 different orders → exactly 1 accepted.
- **UTR after rejection** → still rejected as used (burned).
- **Parallel create by one user** → exactly one open order.
- Daily limit across several orders; an expired order frees the open slot on the next create.
- **Atomicity:** if the notification insert fails during approve → no status change, no credit, no audit row.
- `audit_log` UPDATE/DELETE throws `/append-only/`; the CHECKs reject a bad UTR, zero amounts, and sell > buy.
- **Invariants 2 and 4** after a batch of random create/submit/approve/reject/cancel operations: each APPROVED deposit has exactly one `DEPOSIT_CREDIT` and no other status has any; UTRs are unique; `wallet.reconcile()` is `[]`.
- The moved `RedisRateLimiter` tests still pass.

### E2E (`tests/e2e/buy.spec.ts`, mobile + desktop)
- **Buy → submit UTR → admin approves → balance updates** (the dashboard shows the new RP, and the order shows APPROVED).
- **Duplicate UTR rejected:** a second user submits the same UTR and sees "already used".
- **Stale approve is a no-op:** two admin pages open, approve in both; the second shows "already reviewed" and the balance increases once.
- A USER visiting `/admin/deposits` is redirected; a SUPPORT user sees the queue without approve buttons.
- The admin account for E2E is a signed-up test user promoted to FINANCE by a test helper (dev DB, rows only, never a TRUNCATE).

## 11. Implementation steps (after approval)
1. Core: `Paise`, `Rate`, `InvalidTransitionError`; move `RateLimiter`; `runAction`.
2. Schema + migration + seed (dev and test branch).
3. config, audit, notification modules.
4. Deposit domain (pricing, limits, UTR, UPI, expiry) + unit tests.
5. Use cases + unit tests.
6. Prisma repo + queries + integration tests (concurrency, atomicity, invariants).
7. UI: `<Money>`, `<RpAmount>`, `<StatusBadge>`; Buy, order status and dashboard.
8. Admin queue + review dialog.
9. E2E + docs (ARCHITECTURE, DATABASE) + SOLID review.

## 12. Review (SOLID, 2026-12-22)

### Implementation notes (where the code differs from the plan above)
- **Wiring lives in `composition.ts`, not `index.ts`.** `presentation/actions.ts` needs the use cases, and `index.ts` exports presentation components, so wiring in `index.ts` would make an import cycle. `index.ts` stays the public API (queries, types, components); only `actions.ts` imports `composition.ts`.
- **Page reads have no port.** `prisma-deposit-queries.ts` is used directly by pages: reads have no business rules and nothing to fake.
- **`application/fake-world.ts`** is one in-memory fake (repo, config, wallet, audit, notify, clock, limiter) with a rolling-back unit of work, so a failed use case leaves no partial writes, as in Postgres.
- **Lazy expiry:** the use cases *return* the error from `uow.run` instead of throwing it, so the `EXPIRED` mark commits before the error reaches the user.
- **Pages that read data** export `instant = false` (Next 16 cacheComponents).
- **Dev and E2E helpers:** `pnpm user:role <email> <ROLE>` (`scripts/set-role.ts`, refuses in production); Playwright reads `E2E_BASE_URL` (default `http://localhost:3000`).

### Checklist
| Check | Result |
|---|---|
| **S** | Each use case file has one reason to change (its own operation). Domain files split by rule: pricing, limits, UTR, UPI, expiry. `shared.ts` holds only `throttle` and `whyNot`, which all four state-changing use cases share. |
| **O** | A new review action (for example "re-open", phase 6) = one use case file + one line in `composition.ts` + one action. A new UPI selection strategy = replace `pickUpiAccount`, nothing else. |
| **L** | `fake-world` and the Prisma repo pass the same behaviour checks: 0 matched rows → `null`, the same WHERE fields (`userId`, `notOwnedBy`, `notExpiredAt`). The D13 test runs against both. |
| **I** | Use cases depend on small function ports: `WalletPort` is only `credit`, `RecordAudit` and `Notify` are single functions, `ConfigPort` is two reads. `DepositRepo` has 6 methods used by two client groups (user flow, admin review); not split, because there is one implementation and splitting adds names without removing coupling. |
| **D** | `application/` imports only `@/core` and its own domain; ESLint enforces it. Prisma, Redis and Next stay in infrastructure, presentation and `composition.ts`. |
| Cycles | None (`import/no-cycle` clean). Module graph: deposit → wallet, config, audit, notification; none of those import deposit. |
| `any` | None. |
| YAGNI | No `PaymentVerifier` port (one flow, see ARCHITECTURE). No ports for config/audit/notification (section 8). |

### Fixed during the review
1. **Self-review (new rule D13).** A FINANCE admin could approve their own deposit. Now the conditional update adds `userId <> actorId`, `whyNot` explains it with `ForbiddenError`, and the admin list shows "Another admin must review it" instead of buttons. Tested in unit (approve and reject), integration (Postgres) and in the browser.
2. **Audit JSON type:** the cast is now `Prisma.InputJsonObject`, not a loose type.
3. **Admin list:** an expired `AWAITING_PAYMENT` order now shows as EXPIRED (the DB row only changes when the user next acts — lazy expiry).
4. **Unused exports removed:** `CreateDepositInput`, `SubmitUtrInput`, `PAY_WINDOW_MS`, `UTR_WINDOW_MS`, `DAILY_DEPOSIT_PAISE`.
5. Earlier, while building: E2E locators (hidden previous page, the "Amount" label clash, Next's route-announcer alert) and `instant = false` on data pages.

### Accepted trade-offs (known, with where they get fixed)
- `x-forwarded-for` is trusted for the audit IP; it can be spoofed until the deployment proxy is fixed (phase 8).
- No fresh OTP before an admin money action (decision 4 → phase 6).
- The UPI daily cap is soft: two orders at the same moment can both pick an account near its cap. Fine for one simulated account; a per-account lock if real caps matter.
- E2E doesn't cover "SUPPORT sees the queue without buttons"; it's a single `hasRole(role, "FINANCE")` check in the page, and the server action requires FINANCE anyway.

### Verify (ROADMAP phase 4)
- Buy → submit UTR → admin approves → balance updates: ✓ (`tests/e2e/buy.spec.ts`)
- Duplicate UTR rejected: ✓ (E2E + 20-way parallel integration test)
- A stale approve is a no-op: ✓ (E2E two tabs + 20 parallel approves → 1 credit)
