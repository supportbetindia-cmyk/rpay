# Module spec: withdrawal (sell flow) + payout-method

Status: **COMPLETE 2026-12-23** (approved 2026-12-22, with all seven decisions in section 9 as recommended, threshold ₹10,000). Notes in section 12, review in section 13. Roadmap phase 5.

**In plain words:** a user saves a bank account or UPI ID (usable after 24 hours) and sells RP. The RP is held ("locked") right away so it can't be spent twice. An admin picks up the request, sends the rupees by hand from the bank app, and types in the bank's reference number. The held RP is then removed for good. If the user cancels, or the admin rejects, the held RP goes back to the user's balance.

Phase 5 has two modules. `payout-method` (where the money goes) is specified in section 8 rather than in a separate doc, because withdrawal is its only client.

## 1. Responsibilities

**Does:**
- Creates a sell request: converts the RP at the current sell rate, stores a **rate snapshot** and a **payout snapshot** (a copy of the bank or UPI details at that moment), and locks the RP. All of this happens in one transaction.
- Lets the user cancel while the request is `PENDING`, which unlocks the RP.
- Admin flow:
  - claim (`PENDING → PROCESSING`, so the user can no longer cancel)
  - a second admin approves large sells (maker-checker)
  - mark paid with the payout reference, which debits the locked RP
  - or reject with a reason, which unlocks the RP
- Each step is one transaction: status change + wallet move + audit row + notification.
- Payout methods: add a bank account (holder, account number, IFSC) or a UPI ID, list them masked, and remove one. Account numbers are encrypted at rest. A new method can be used only after 24 h.
- Pages: Sell, sell status, payout methods, dashboard (locked RP, open sells), admin withdrawal queue.

**Does not:**
- Send money. The admin pays by hand outside the app (`PAYMENT_MODE=simulated`, no payout API).
- Pause selling globally (Q15) or edit rates. That's phase 6.
- Freeze payout methods after a contact change. Contact change itself arrives in phase 7, so the freeze comes with it.
- Release a stuck claim to another admin. That's an ADMIN tool in phase 6 (decision 4).
- Send email, show a notifications page, or alert on the 24 h SLA (Q14). Email and the notifications page come in phase 7, alerts in phase 8. Phase 5 shows each request's age in the queue and flags it after 24 h.

## 2. Status flow

```
PENDING ─claim─► PROCESSING ─[approve, if ≥ threshold]─ markPaid─► PAID       (locked RP debited)
   │                  └─reject─► REJECTED   (locked RP unlocked)
   ├─reject─► REJECTED   (admin, locked RP unlocked)
   └─cancel─► CANCELLED  (user, locked RP unlocked)
```

As with deposits, every arrow is a conditional `UPDATE … WHERE id = ? AND status = :from …`. If 0 rows change, the transaction aborts and a "why not" read explains it. "Approve" isn't a status. It fills `approvedById`, and `markPaid` requires that field for large amounts. That keeps the enum exactly as DATABASE.md planned it.

## 3. Operations

| Operation | Who | Does | Fails when |
|---|---|---|---|
| `createWithdrawal` | user | Reads the sell rate and computes paise. Checks limits, loads a usable payout method of the user's, inserts the request with both snapshots, then `wallet.lock`. | below 100 RP or above ₹25,000; daily ₹25,000 reached; the user already has an open sell (decision 1); not enough **available** RP (locked RP doesn't count); payout method not theirs, removed, or still cooling; rate limit |
| `cancelWithdrawal` | user (owner) | `PENDING → CANCELLED` + `wallet.unlock` | not `PENDING` (already claimed) |
| `claimWithdrawal` | FINANCE+ | `PENDING → PROCESSING`, sets `claimedById`, `claimedAt`, + audit + notification | already claimed or closed; it's the admin's own sell (W12) |
| `approveWithdrawal` | FINANCE+ | Sets `approvedById`, `approvedAt` on a `PROCESSING` sell at or above the threshold, + audit | not `PROCESSING`; below the threshold; the approver is the claimer or the owner; already approved |
| `markWithdrawalPaid` | the claimer | `PROCESSING → PAID` with `payoutRef`, `paidAt` + `wallet.debit` + audit + notification | not the claimer; not `PROCESSING`; at or above the threshold and not approved yet; bad or already-used payout reference |
| `rejectWithdrawal` | FINANCE+ (only the claimer once it's `PROCESSING`) | `PENDING`/`PROCESSING → REJECTED` + reason + `wallet.unlock` + audit + notification | already closed; reason missing (3–500 chars); `PROCESSING` and not the claimer |
| `addPayoutMethod` | user | Validates, encrypts the account number, stores the last 4 digits, sets `usableAfter = now + 24 h` | invalid IFSC, account number or UPI ID; same account already saved; rate limit |
| `removePayoutMethod` | user (owner) | Sets `disabledAt`. Open sells are unaffected, because they use their snapshot. | not theirs, or already removed |

**Why only the claimer can finish or reject a claimed sell:** only that admin knows whether money already left the bank. If a different admin rejected it after the claimer had paid, the user would get both the rupees and their RP back.

**Reads** (no use case): the user's sell, their sell list, their payout methods (masked), and the admin queue by status, oldest first, 50 per page. In the queue, each row shows the payout details masked. **The full account number is decrypted only for the claimer while the sell is `PROCESSING`** (decision 5).

**Payout QR (added 2026-12-22).** When the payout method is a UPI ID, the claimer also sees a QR built from it: `upi://pay?pa=<user's UPI ID>&pn=<holder name>&am=<exact payout>&tn=<WD reference>&cu=INR`. The admin scans it from their phone's UPI app, and the amount and reference are already filled in, so they can't mistype either. It's shown under the same condition as the full account number (claimer, `PROCESSING`). Bank payouts have no QR; the admin types the account number and IFSC into their bank app.

## 4. Dependencies

| Depends on | Used for | Layer |
|---|---|---|
| `wallet` (index) | `lock` on create; `unlock` on cancel and reject; `debit` on paid; `getBalance` on the Sell page | application, presentation |
| `payout-method` (new, section 8) | `getUsable(tx, userId, id, now)` → payout snapshot | application |
| `config` | `getCurrentRate(tx).sell` | application |
| `audit`, `notification` | `record(tx, …)`, `notify(tx, …)` | application |
| `auth` (index) | `requireUser`, `requireRole("FINANCE")`, `hasRole` | presentation |
| `src/core` | `Rp`, `Paise`, `Rate`, `formatInr`; errors; `UnitOfWork`; `RateLimiter` | all |
| `src/lib/action.ts` | `runAction()` | presentation |

No new npm dependency. Encryption uses `node:crypto` (AES-256-GCM) with the existing `FIELD_ENCRYPTION_KEY`.

**Three small moves**, so that withdrawal doesn't copy deposit's internals (none of them changes behaviour; deposit's tests stay green):
- `istDayStart` is in `src/core/time.ts` (moved while building the admin UPI screen).
- The order reference generator moves from deposit's repo to `src/lib/reference.ts`, with a prefix parameter (`RP…` for buys, `WD…` for sells).
- The UPI ID check (`isUpiId`), `normalizeUpiId` and `upiPayUri` are in `src/core/upi.ts`, and `<UpiQr>` in `src/components/upi-qr.tsx` (moved with the admin UPI screen). `throttle`, `uniqueIndex` and `requestMeta` are shared too.

Module graph, as ARCHITECTURE.md already plans: `withdrawal → wallet, payout-method, config, audit, notification`. `payout-method` imports no other module. No cycles.

## 5. Interfaces

### Domain (`modules/withdrawal/domain`), pure functions
| File | Function | Rule |
|---|---|---|
| `pricing.ts` | `payoutFor(rp, sellRate): Paise` | `floor(rp × rate / 100)`. The user never receives a fractional paisa (Q3, platform's favour). The quote is shown before they confirm. |
| `limits.ts` | `checkAmount(rp, paise)`, `checkDaily(todayPaise, paise)` | 100 RP ≤ rp; paise ≤ ₹25,000; today's total plus this ≤ ₹25,000. Today = since midnight IST and counts `PENDING`, `PROCESSING` and `PAID`. |
| `maker-checker.ts` | `needsSecondAdmin(paise): boolean` | `paise ≥ ₹10,000` (decision 3) |
| `payout-ref.ts` | `normalizePayoutRef(input)` | trims and upper-cases; must then match `^[A-Z0-9]{6,35}$`. That covers 12-digit IMPS/UPI references and 16–22 character NEFT UTRs. |

### Application (`modules/withdrawal/application`)
```ts
// ports.ts
export interface WithdrawalRepo {
  insert(tx, w: NewWithdrawal): Promise<Withdrawal>;          // open-sell clash → ConflictError
  sumToday(tx, userId, since): Promise<bigint>;                // paise
  transition(tx, t: Transition): Promise<Withdrawal | null>;   // conditional; null = 0 rows
  approve(tx, a: { id, actorId, now }): Promise<Withdrawal | null>; // WHERE PROCESSING, approvedById IS NULL,
                                                               // claimedById <> actor, userId <> actor
  find(tx, id): Promise<Withdrawal | null>;                    // only to explain a failure
}
// Transition = { id, from: Status[], to, set?, userId?, notOwnedBy?, claimedBy?, approvedIfAtLeast? }
// approvedIfAtLeast: paise → adds `AND ("inrPaise" < :t OR "approvedById" IS NOT NULL)`
export type PayoutPort = { getUsable(tx, userId, id, now): Promise<PayoutSnapshot> };
export type WalletPort = { lock; unlock; debit };              // the wallet index functions
```
`ConfigPort`, `RecordAudit`, `Notify`, `Clock` and `RequestMeta` have the same shape as in deposit. They are declared again here (types only), because modules don't share application files.

Use cases, each `makeX(deps)`: `create-withdrawal.ts`, `cancel-withdrawal.ts`, `claim-withdrawal.ts`, `approve-withdrawal.ts`, `mark-paid.ts`, `reject-withdrawal.ts`, plus `shared.ts` (`throttle`, `whyNot`) and `fake-world.ts`.

Mark paid, in shape:
```ts
return uow.run(async (tx) => {
  const w = await repo.transition(tx, { id, from: ["PROCESSING"], to: "PAID", claimedBy: actorId,
    approvedIfAtLeast: THRESHOLD, set: { payoutRef, paidAt: now } });
  if (!w) return whyNot(repo, tx, id, { actorId });        // "claimed by another admin", "needs a second admin", …
  await wallet.debit(tx, { userId: w.userId, amount: rp(w.rpAmount), withdrawalId: w.id, actorId });
  await audit(tx, { actorId, action: "withdrawal.paid", entityType: "withdrawal", entityId: w.id, before, after, ...meta });
  await notify(tx, { userId: w.userId, title: "Payout sent", body: `${formatInr(w.inrPaise)} sent for ${w.reference}`, href: `/sell/${w.id}` });
});
```
Create does the insert **before** `wallet.lock`, because the lock's ledger entry references the new withdrawal ID. If the lock fails (not enough RP), the whole transaction, insert included, rolls back.

### Presentation
- `actions.ts`: one action per operation. Payout-method actions live in that module's own `actions.ts`.
- The payout QR uses the shared `upiPayUri` (`src/core/upi.ts`) and `<UpiQr>` (`src/components/upi-qr.tsx`), which the config spec moves out of deposit.
- Components: `SellForm` (RP input, live INR quote, payout method picker, confirm step showing the exact amount and the masked destination), `WithdrawalView`, `WithdrawalList`, `AdminWithdrawalList`, `WithdrawalReviewActions` (claim / approve / mark paid with a reference field / reject with a reason). Payout-method components: `PayoutMethodList`, `AddPayoutMethodForm` (bank / UPI tabs).
- The rules from phase 4 still apply: `<Money>` / `<RpAmount>` / `<StatusBadge>`; `StatusBadge` gains the 5 withdrawal statuses.

### Routes
`(app)/sell`, `(app)/sell/[id]`, `(app)/payout-methods`, `(admin)/admin/withdrawals`. The dashboard adds the locked RP and open sells to the existing cards. The Sell tab in the bottom bar already exists.

## 6. Business rules

| # | Rule | Enforced by |
|---|---|---|
| W1 | The client sends only `{ rp, payoutMethodId }`. The server computes the INR from the DB rate. | use case + Zod |
| W2 | The rate and payout details are snapshotted on the request and never change after creation. Removing or changing a payout method doesn't affect open sells. | no update path for those columns |
| W3 | At least 100 RP and at most ₹25,000 per sell; at most ₹25,000 per user per IST day (Q2, Q8). | domain `limits.ts` |
| W4 | At most one open (`PENDING` or `PROCESSING`) sell per user (decision 1). | partial unique index |
| W5 | Only available RP can be sold. The lock is a single conditional `available -= x WHERE available >= x`, so parallel sells can't overdraw. | `wallet.lock` + CHECK ≥ 0 |
| W6 | Create = insert + lock in **one** transaction. Paid = status + debit. Cancel and reject = status + unlock. The audit row and notification sit inside the same transaction. | `uow.run` |
| W7 | Each sell has at most one LOCK, one UNLOCK and one DEBIT; never both UNLOCK and DEBIT. | unique ledger key + the conditional status update |
| W8 | The user can cancel only while the sell is `PENDING`. | conditional `WHERE status='PENDING' AND userId` |
| W9 | Once claimed, only the claimer can mark it paid or reject it. | conditional `WHERE claimedById = actor` |
| W10 | Sells at or above the threshold need a second FINANCE admin's approval before `markPaid`. The approver must be neither the claimer nor the owner (Q7). | conditional `approvedIfAtLeast` + `approve` WHERE |
| W11 | A payout reference is required, normalized, and unique across all sells, so the same bank transfer can't be recorded twice. | domain + unique index + CHECK |
| W12 | An admin can't claim, approve or reject their own sell (same as deposit D13). | `notOwnedBy` WHERE + UI |
| W13 | Payout methods: the holder name is the user's account name and can't be typed (Q10, decision 2). Usable 24 h after being added. No editing: remove and add again, which restarts the 24 h. | use case + `usableAfter` check in `getUsable` |
| W14 | Account numbers are stored only as AES-256-GCM ciphertext plus the last 4 digits. They're never logged, and the full number is shown only to the claiming admin. | `src/lib/field-crypto.ts`, logger redaction (`accountNumber` is already redacted) |
| W15 | Rate limits: create sell 10/h, add payout method 5/day per user; admin actions 60/min per admin. | `RateLimiter` |
| W16 | The payout QR is built on the server from the payout snapshot, with the exact `inrPaise` and the sell's reference. It's shown only to the claimer while `PROCESSING`. | page query + `upiPayUri` |

## 7. Schema (migration `withdrawal`)

Tables `withdrawal` and `payout_method`, enums `WithdrawalStatus` and `PayoutType`, as in DATABASE.md with these changes:
- `withdrawal`: `paidById` is dropped (the payer is always the claimer, W9). Added `claimedAt`, `approvedAt`, `paidAt`, `rejectedById`, `closedAt`, and `payoutMethodId` (kept for reporting; the snapshot is what's used).
- `payoutRef` is `@unique`.
- `payout_method`: `holderName` is copied from the user at creation. Unique `(userId, type, ifsc, accountLast4)` isn't enough to detect duplicates (the account number is encrypted with a random nonce), so a keyed hash column `accountHash` (HMAC-SHA256 with the same key) carries the unique index `(userId, accountHash) WHERE disabledAt IS NULL`. For UPI the hash is taken over the UPI ID.

Raw SQL:
```sql
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_amounts_pos"  CHECK ("rpAmount" > 0 AND "inrPaise" > 0);
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_paid_has_ref" CHECK ("status" <> 'PAID' OR "payoutRef" IS NOT NULL);
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_reject_reason" CHECK ("status" <> 'REJECTED' OR "rejectReason" IS NOT NULL);
ALTER TABLE "withdrawal" ADD CONSTRAINT "withdrawal_claimed"      CHECK ("status" NOT IN ('PROCESSING','PAID') OR "claimedById" IS NOT NULL);
CREATE UNIQUE INDEX "withdrawal_one_open_per_user" ON "withdrawal" ("userId") WHERE "status" IN ('PENDING','PROCESSING');
ALTER TABLE "payout_method" ADD CONSTRAINT "payout_method_shape" CHECK (
  ("type" = 'BANK' AND "accountNumberEnc" IS NOT NULL AND "accountLast4" IS NOT NULL
                   AND "ifsc" IS NOT NULL AND "upiId" IS NULL) OR   -- plus format patterns; see the migrations
  ("type" = 'UPI'  AND "upiId" IS NOT NULL AND "accountNumberEnc" IS NULL));
CREATE UNIQUE INDEX "payout_method_active_unique" ON "payout_method" ("userId", "accountHash") WHERE "disabledAt" IS NULL;
```

## 8. payout-method module

| Layer | Content |
|---|---|
| domain | `validate.ts`: IFSC `^[A-Z]{4}0[A-Z0-9]{6}$`, account number 9–18 digits, the UPI ID pattern from core; `mask.ts`: `•••• 1234` |
| application | `ports.ts` (`PayoutMethodRepo`, `Cipher { encrypt, hash }`), `add-payout-method.ts`, `remove-payout-method.ts`, `get-usable.ts` (not theirs / removed → `NotFoundError`; cooling → `ValidationError("You can use this account after <time>")`) |
| infrastructure | `prisma-payout-method-repo.ts`, `prisma-payout-queries.ts` (masked list; `revealAccountNumber` for the admin view) |
| presentation | `actions.ts`, `PayoutMethodList`, `AddPayoutMethodForm` |
| shared infra | `src/lib/field-crypto.ts`: `encrypt`, `decrypt`, `hash` with `FIELD_ENCRYPTION_KEY`; ciphertext is `v1:<iv>:<tag>:<data>` in base64, so the key can be rotated later |

`Cipher` is a port because the use case's unit tests need a fake. The real one is the lib file.

## 9. Decisions (approved 2026-12-22)

1. **One open sell per user** (W4, recommended). It makes the daily limit race-free (same reason as deposits) and keeps the queue simple. The alternative, several open sells at once, needs a per-user lock to keep the ₹25,000 cap exact.
2. **The holder name is the user's account name and can't be typed** (recommended). This enforces Q10 ("only to accounts in the user's own name") without fuzzy name matching. The catch: a real bank's spelling may differ ("ASHA K" vs "Asha Kumar"). That only matters at go-live, where real KYC replaces this rule anyway.
3. **Maker-checker threshold.** The approved defaults say a second admin is needed from ₹25,000, but the sell cap is also ₹25,000, so it would only ever trigger on sells of exactly ₹25,000. **Recommended: lower the threshold to ₹10,000**, so it actually guards the larger payouts. Alternatives: keep ₹25,000 as written, or require two admins on every sell.
4. **Only the claimer can finish a claimed sell**, with no "unclaim" until phase 6 (recommended, reason in section 3). Until then, an admin who claims and then disappears leaves that user's sell stuck in `PROCESSING`. The fix in phase 6 is an ADMIN-only release, written to the audit log.
5. **The full account number is shown only to the claimer while the sell is `PROCESSING`** (recommended). Everyone else sees `•••• 1234`. No separate audit row per view in phase 5 (the claim is already audited).
6. **No admin fresh OTP before money actions yet.** It stays deferred to phase 6, as decided for deposits.
7. **E2E can't wait 24 h** for a new payout method, so the E2E helper sets `usableAfter` in the past directly in the dev database. This works like `setRole`: rows only, never in production. A unit test covers the 24 h rule itself.

## 10. Test cases

### Unit (fakes)
- `payoutFor`: 100 RP at ₹0.9500 = 9,500 paise; a fractional paisa floors.
- Limits: 99 RP rejected; ₹25,000.01 rejected; daily total over the cap rejected.
- `needsSecondAdmin` at the threshold edges.
- `normalizePayoutRef`: lower-case and spaces normalized; 5 or 36 characters rejected.
- Payout validation (IFSC, account number, UPI ID), `mask`.
- Use cases:
  - create stores both snapshots and calls lock, and no lock happens when a check fails
  - create with a cooling or foreign payout method fails
  - cancel after a claim → `InvalidTransitionError`
  - a claim on one's own sell → `ForbiddenError`
  - markPaid by a non-claimer → `ForbiddenError`
  - markPaid at or above the threshold without approval → `ForbiddenError("A second admin must approve…")`
  - approve by the claimer → refused
  - reject from `PROCESSING` by a non-claimer → refused
  - reject without a reason → `ValidationError`
  - rate limit first
- `addPayoutMethod` sets `usableAfter = now + 24 h` and stores only the ciphertext and last 4 digits; `removePayoutMethod` doesn't touch open sells.

### Integration (Neon test branch)
- **Parallel sells can't overdraw:** a user with 1,000 RP, 10 parallel creates of 300 RP, one open sell allowed → at most one succeeds; the balance never goes negative.
- **Can't sell locked RP:** the test locks 500 of a user's 600 RP directly with `wallet.lock` (bypassing the one-open-sell rule), then a sell of 200 RP → `InsufficientBalanceError`, and a sell of 100 RP succeeds.
- **Cancel vs claim race** → exactly one wins. Cancel wins → unlocked. Claim wins → still locked.
- **Paid vs reject race** (by the claimer from two tabs) → exactly one wins, never both DEBIT and UNLOCK.
- **20 parallel markPaid** → 1 debit.
- **Duplicate payout reference** on two sells → the second is refused.
- **Maker-checker in Postgres:** markPaid at or above the threshold fails until a different admin approves.
- **Atomicity:** a failing notification insert during markPaid → no status change, no debit, no audit row.
- Encryption round trip; the DB column never contains the plain account number.
- Duplicate active payout method refused; allowed again after removal.
- CHECKs (paid without a reference, reject without a reason, bad payout method shape).
- **Invariant 3** after random create/cancel/claim/pay/reject operations, plus `wallet.reconcile()` = `[]`.

### E2E (`tests/e2e/sell.spec.ts`, mobile + desktop)
- **Sell → locked → admin pays → debited:**
  - a user (credited through the buy flow) adds a bank account, and the helper ends its cooling
  - the user sells 300 RP: the dashboard shows 300 locked and the rest available
  - an admin claims it and sees the full account number, then marks it paid with a reference
  - the user sees PAID, locked returns to 0, and the total has dropped by 300
- **Payout QR:** a second user with a UPI payout method sells; the claiming admin sees a QR whose label names that UPI ID, and another admin's view of the same row shows no QR.
- **Cancel unlocks:** sell, then cancel → available back to the earlier amount.
- **Can't sell locked RP:** while a sell is open, the Sell page shows the locked RP apart from the available RP and refuses a second sell ("You already have an open sell"). Selling more than the available RP shows "Not enough available RP". The lock arithmetic itself is proven in the integration test above.

## 11. Implementation steps (after approval)
1. Move the reference generator to `src/lib/reference.ts` + `src/lib/field-crypto.ts`, with tests. (The other shared helpers already moved with the admin UPI screen.)
2. Schema + migration (dev and test branch).
3. payout-method module (domain, use cases, repo, page) + tests.
4. Withdrawal domain + use cases + unit tests.
5. Prisma repo + queries + integration tests (races, atomicity, invariant 3).
6. UI: Sell, sell status, dashboard update.
7. Admin queue + review actions.
8. E2E + docs (ARCHITECTURE, DATABASE) + SOLID review.

## 12. Implementation notes (2026-12-23)

- **Files.** `domain/` pricing, limits, payout-ref. `application/` ports, shared (`whyNot`), create-withdrawal, cancel-withdrawal, review (claim / approve / markPaid / reject), fake-world. `infrastructure/` prisma-withdrawal-repo, prisma-withdrawal-queries (+ `withdrawal.int.test.ts`). `presentation/` schema, actions, components (sell form, sell view, cancel button, admin list, review actions, destination label). `composition.ts` wires the use cases; `index.ts` exports queries, types, `payoutFor` and the components.
- **One UPDATE per change.** `transition()` puts every guard in one `updateMany` WHERE (status, owner, not-owner, claimer, second-admin approval). Under READ COMMITTED a racing writer waits on the row lock and re-checks the WHERE, so exactly one wins. 0 rows → `whyNot()` reads the row to say why.
- **Errors.** The claimer approving their own big sell gets a ValidationError ("a different admin must approve"); an outsider or the seller gets Forbidden. Both refuse; only the class differs.
- **Admin screen.** The full account number is decrypted on the server only when the viewer is the claimer and the sell is PROCESSING (decision 5). The UPI payout QR shows only then, and stays hidden while a ₹10,000+ sell still waits for its second admin, so nobody pays before approval.
- **Pages.** `/sell`, `/sell/[id]`, `/admin/withdrawals` (tabs Waiting / Processing / Paid / Rejected / Cancelled, open tabs oldest first, >24 h flagged). Home gained Sell, the held RP and the open sell. `/history` merges buys and sells (latest 50, tabs All / Buys / Sells). `/profile` is read-only details plus links (contact change stays in phase 7).
- **Shared.** `src/components/activity-list.tsx` replaced the deposit-only list on Home; `StatusBadge` gained PENDING "Waiting", PROCESSING "Processing", PAID "Paid".
- **Tests.** 12 domain + 23 use-case unit tests; 16 integration tests on the Neon test branch (parallel sells, locked RP, cooling, cancel vs claim, paid vs reject, 20 parallel mark-paids → 1 debit, duplicate payout ref, maker-checker, atomicity, DB CHECKs, invariant 3 + reconcile, queries); E2E `sell.spec.ts` (sell, cancel, admin pays by QR, profile links) on mobile and desktop.

## 13. Review (SOLID, 2026-12-23)

- **S.** Each use case file has one reason to change: create (selling rules), cancel (the seller's undo), review (the admin payout process, four steps sharing the same guards and audit shape). Pricing, limits and payout-ref parsing are separate pure files. Pages only read and render.
- **O.** A new payout type (e.g. wallet) means a new `PayoutType` value, its snapshot fields and a label in `destinationLabel`; the use cases don't branch on the type.
- **L.** `FakeWorld` and the Prisma repo pass the same use-case behaviour: unit tests run on the fake, integration tests run the same use cases on Postgres.
- **I.** Ports are what withdrawal needs, nothing more: `ConfigPort` is just the sell rate, `PayoutPort` just `getUsable`, `WalletPort` just lock / unlock / debit.
- **D.** Use cases depend on ports only; Prisma, Redis, the cipher and other modules are wired in `composition.ts`.
- **Cycles / any / YAGNI.** Graph `withdrawal → wallet, payout-method, config, audit, notification`; nothing imports withdrawal except pages. No `any`. No unused exports (the per-module deposit and withdrawal lists were removed when the shared activity list replaced them).
- **Known ceilings.** History merges the newest 50 of each kind in memory (`ponytail:` note in `src/app/(app)/activity.ts`); add a cursor when needed. No admin "unclaim" until phase 6 (decision 4).

