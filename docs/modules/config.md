# Module spec: config — admin UPI screen

Status: **COMPLETE 2026-12-23** (approved 2026-12-22, with all three decisions in section 7 as recommended). Review in section 9. Pulled forward from roadmap phase 6 (requirement A-6 only; rate editing stays in phase 6). Built before the sell flow continues.

**In plain words:** an admin opens **Admin → UPI IDs**, types in a UPI ID (for example `myshop@okaxis`), a payee name and a daily limit. A preview QR appears straight away, so the admin can scan it with their own UPI app and check that the name shown is right. From then on, new buy orders can be assigned that UPI ID, and the buyer's QR is generated from it. The admin can switch a UPI ID off (no new orders go to it) or change its daily limit. Every change is written to the audit log.

## 1. Responsibilities

**Does:**
- Lists all receiving UPI IDs: ID, payee name, daily limit, used today, on/off, open orders pointing at it. SUPPORT+ can view; only ADMIN+ can change anything (section 2 of REQUIREMENTS).
- Adds a UPI ID: validates it, refuses duplicates, starts it **on**.
- Turns a UPI ID on or off.
- Changes a UPI ID's daily limit.
- Removes a UPI ID that's off, and restores a removed one (added 2026-12-24 / 2026-12-26, rule C8).
- Changes a UPI ID's payee name (added 2026-12-26, rule C9).
- Shows a preview QR for each UPI ID (no amount prefilled).
- Writes one `audit_log` row per change, in the same transaction.

**Does not:**
- Edit a UPI ID or payee name after creation. Old orders point at the account row, so editing it would rewrite which UPI ID those buyers were told to pay (deposit rule D2). To change it, add the new ID and switch the old one off.
- Delete UPI rows. Orders reference them forever, so "remove" only marks the row (`removedAt`) and hides it; "restore" clears the mark (C8).
- Upload QR images (Q9: QR codes are always generated from the ID).
- Edit rates, or pause buying with a switch. Phase 6. (Switching every UPI ID off already stops new buy orders: "Buying is unavailable right now".)

## 2. Operations

| Operation | Who | Does | Fails when |
|---|---|---|---|
| `addUpiAccount` | ADMIN+ | Validates the ID, name and limit; inserts with `active = true`; audit `upi.add` | not a valid UPI ID; name not 2–50 characters; limit outside ₹100–₹1,00,00,000; ID already exists (even if off) → "This UPI ID is already added. Switch it on instead."; rate limit |
| `setUpiAccountActive` | ADMIN+ | Sets `active`; audit `upi.enable` / `upi.disable` with before/after | not found; already in that state (no-op, no audit row) |
| `setUpiAccountCap` | ADMIN+ | Sets `dailyCapPaise`; audit `upi.cap` with before/after | limit out of range; not found |
| `renameUpiAccount` | ADMIN+ | Sets `payeeName` (trimmed); audit `upi.rename` with before/after; same name is a no-op | name not 2–50 characters; removed; not found |

**Switching off doesn't touch open orders.** A buyer who was already shown that UPI ID can still pay and submit the UTR, so the admin must keep checking that account's statement until those orders close. The list shows the count of open orders per UPI ID, and the "Switch off" confirm dialog says how many there are.

**Lowering the limit below today's use** is allowed. It only stops new orders going to that ID today.

Reads (no use case): the list with today's use (deposits since IST midnight that count toward the cap, as in the deposit repo) and open-order counts.

## 3. Dependencies and layout

| Depends on | Used for |
|---|---|
| `audit` (index) | `record(tx, …)` on every change. **New edge `config → audit`**; audit imports nothing, so there's still no cycle. ARCHITECTURE.md's graph gets updated. |
| `auth` (index) | `requireRole("ADMIN")` in actions; `requireRole("SUPPORT")` already gates the admin layout; `hasRole` to hide the buttons |
| `src/core` | `Paise`, `parseRupees`, `formatInr`, errors, `UnitOfWork`, `RateLimiter`, `isUpiId` / `upiPayUri` (moved, below) |

config gains the layers it now needs:
```
config/
  application/   ports.ts (UpiAccountRepo), upi-admin.ts (3 use cases), fake-upi.ts (test fake)
  infrastructure/ prisma-config.ts (all reads, incl. the admin list), prisma-upi-repo.ts
  presentation/  actions.ts, schema.ts, components/ (UpiAccountList, AddUpiForm, UpiRowActions)
  composition.ts, index.ts
```
Page: `src/app/(admin)/admin/upi/page.tsx`, plus a "UPI IDs" link in the admin nav.

**Shared QR pieces** (both the buyer and the seller payout QR need them, so they leave the deposit module):
- `src/core/upi.ts`: `isUpiId(value)` and `upiPayUri({ upiId, payeeName, amount?, reference? })`, moved from `deposit/domain/upi.ts`. `amount` and `reference` become optional, so the admin preview QR carries no amount. `pickUpiAccount` stays in deposit.
- `src/components/upi-qr.tsx`: `<UpiQr uri label />`, the server-rendered SVG from `deposit-view.tsx`, moved. It uses the existing `qrcode` package.

This replaces the "UPI ID pattern" move planned in withdrawal step 1.

## 4. Interfaces

```ts
// application/ports.ts
export interface UpiAccountRepo {
  insert(tx, a: { upiId; payeeName; dailyCapPaise }): Promise<UpiAccount>; // duplicate → ConflictError
  find(tx, id): Promise<UpiAccount | null>;
  update(tx, id, set: { active?: boolean; dailyCapPaise?: bigint }): Promise<UpiAccount>;
}
// upi-admin.ts
makeUpiAdmin({ uow, repo, audit, limiter }) → { add, setActive, setCap, rename, remove, restore }   // each (input, actorId, meta)
```
Each change reads the row, writes the new value and the audit row (before → after) in one `uow.run`. Two admins editing the same row at once is last-write-wins, and both changes appear in the audit log. That's fine for settings (there's no money in the row).

The UPI ID is stored trimmed and **lowercase** (`normalizeUpiId` in `src/core/upi.ts`). UPI IDs are case-insensitive, so the existing unique index on `upiId` catches `MyShop@okaxis` vs `myshop@okaxis` with **no migration**. (Changed at step 2 from the approved plan, which replaced the index with one on `lower("upiId")`.)

## 5. Rules

| # | Rule | Enforced by |
|---|---|---|
| C1 | Only ADMIN+ can add, switch on/off or change the limit; the server checks on every action. | `requireRole("ADMIN")` |
| C2 | A UPI ID and payee name never change after creation. | no update path for those columns |
| C3 | The same UPI ID can't be added twice, whatever the case. | stored lowercase + existing unique index |
| C4 | Limit ₹100–₹1,00,00,000; name 2–50 characters; ID matches `isUpiId`. | Zod + use case + existing CHECK `> 0` |
| C5 | Each change writes one audit row with actor, before, after, IP and user agent, in the same transaction. | use case |
| C6 | Switching off affects only new orders; open orders keep their UPI ID. | createDeposit already picks only active accounts; nothing touches existing orders |
| C7 | Rate limit: 30 changes per minute per admin. | `RateLimiter` |
| C8 | Remove (added 2026-12-24): only an ID that's off; hidden from the list and never picked; can't be switched on, re-limited, renamed or added again while removed; open orders on it carry on. Restore (changed 2026-12-26, owner's decision): brings it back switched off, audit `upi.restore`. Both ADMIN+, recent sign-in, audit `upi.remove` / `upi.restore`. | use case + CHECK `upi_account_removed_is_off` + `listUpiAccounts` filter |
| C9 | Rename payee (added 2026-12-26): ADMIN+, recent sign-in, 2–50 characters, audit `upi.rename`; refused once removed. Only a label in the payment link: UPI apps show the bank-registered name. | use case `rename` |

## 6. Test cases

- **Unit (fakes):** add validates and audits; duplicate → `ConflictError`; switch off then on writes two audit rows; switching off an already-off ID writes nothing; a limit out of range → `ValidationError`; rate limit first. `upiPayUri` without an amount has no `am=`; the existing deposit URI tests still pass from the new location.
- **Integration:** `MYSHOP@okaxis` after `myshop@okaxis` → refused; an audit row is committed with each change and rolled back with a failed one; after switching every ID off, `createDeposit` → "Buying is unavailable right now"; an open order still shows its old UPI ID after that ID is switched off.
- **E2E (`tests/e2e/upi-admin.spec.ts`):**
  - an ADMIN adds `e2e<random>@okaxis` and sees its preview QR
  - after switching the seeded ID off, a buyer's new order shows the new ID in the QR
  - a FINANCE user sees the list without the buttons
  - the test switches the seeded ID back on at the end, because these rows live in the dev database

## 7. Decisions (approved 2026-12-22)

1. **Real UPI IDs while the app says "simulated".** Recommended: allow them, with a permanent warning at the top of the UPI page: "A real UPI ID can receive real money. Until compliance sign-off, use only your own account for testing small amounts." Today's seeded ID (`rpay.simulated@nopsp`) can't receive money; a real one can. REQUIREMENTS 6.1 also warns that banks freeze personal UPI accounts used for this kind of collection. The alternative is to block real IDs, which would mean only made-up handles until go-live.
2. **ADMIN+ only for changes** (recommended, as REQUIREMENTS section 2 says). FINANCE reviews deposits but can't change where money goes. Your dev account would need the ADMIN role (`pnpm user:role <email> ADMIN`).
3. **No fresh OTP before these changes yet.** That stays in phase 6 with the other admin re-auth, even though "where buyers send money" is a sensitive setting. Phase 6 adds it to this screen first.

## 8. Implementation steps (after approval)
1. Move `isUpiId`/`upiPayUri` to `src/core/upi.ts` (amount optional) and the QR SVG to `src/components/upi-qr.tsx`; deposit uses both; tests green.
2. `normalizeUpiId` (lowercase on save), no migration.
3. Use cases + fake + unit tests.
4. Prisma repo + queries + integration tests.
5. Page, nav link, components, actions + E2E.
6. Docs (ARCHITECTURE graph and tree, DATABASE row) + SOLID review section here.

## 9. Review (SOLID, 2026-12-23)

### Where the build differs from the plan above
- **Lowercase on save, no migration** (step 2). `normalizeUpiId` stores every ID lowercase, so the existing unique index on `upiId` catches `MyShop@okaxis` vs `myshop@okaxis`.
- **Order counts live in deposit.** `upiStats(now)` (used today, open orders per UPI ID) is a deposit query, because the numbers come from deposit's table and deposit already depends on config. The admin page joins it with config's `listUpiAccounts`.
- **E2E doesn't switch the seeded ID off.** E2E files run in parallel against the dev database, so that would break the buy test. The test adds its ID with the minimum ₹100 limit (₹200 after the edit), so the buy test's ₹500 order never lands on it, and it switches the ID off at the end (since 2026-12-24 it also removes it). "Buyers get the new ID" is covered by the integration tests (only active IDs are picked; all off → refused) and the `pickUpiAccount` unit tests. Runs before 2026-12-24 left switched-off `e2e…@okaxis` rows; those were removed once C8 existed.
- **Shared helpers moved out of deposit** (no behaviour change, deposit's tests stayed green): `isUpiId`, `normalizeUpiId`, `upiPayUri` → `src/core/upi.ts`; `istDayStart` → `src/core/time.ts`; `throttle` → `src/core/rate-limiter.ts`; `uniqueIndex` → `src/lib/prisma-errors.ts`; `requestMeta` → `src/lib/request-meta.ts`; the QR SVG → `src/components/upi-qr.tsx`.
- **Two E2E fixes found along the way:** spec files no longer close the shared Redis/DB connections in `afterAll` (Playwright reuses worker processes, so the next file found them closed); `signUp`/`signInAgain` retry "Continue" until the code field appears (a click before hydration reloads the page empty under parallel load).

### Checklist
| Check | Result |
|---|---|
| **S** | `upi-admin.ts` holds only the UPI admin rules; the repo only writes; reads sit in `prisma-config.ts`; each component has one job (form, list, row buttons). |
| **O** | A new setting (rate editing, phase 6) = its own use case file + one line in `composition.ts` + an action. Nothing existing changes. |
| **L** | `FakeUpi` and the Prisma repo behave the same: a duplicate (after lowercasing) → `ConflictError`; unknown ID → `null` from `find`. The duplicate test runs against both. |
| **I** | `UpiAccountRepo` has 3 methods, all used by its one client. `RecordAudit` is one function. |
| **D** | `application/` imports only `@/core`; ESLint enforces it. Prisma, Redis and Next stay in infrastructure, presentation and `composition.ts`. |
| Cycles | New edge `config → audit`; audit imports nothing. `import/no-cycle` clean. |
| `any` | None. |
| YAGNI | Fixed in this review: `prisma-upi-queries.ts` held a single 10-line read of the same table `prisma-config.ts` already reads; `listUpiAccounts` moved there and the file was deleted. |

### Accepted trade-offs
- Two admins changing the same UPI ID at the same moment: last write wins, both changes are in the audit log. Fine for a settings row with no money in it.
- `RecordAudit` is declared in both config and deposit: modules don't share application files.
- No fresh OTP before these changes until phase 6 (decision 3). `x-forwarded-for` (audit IP) can be spoofed until phase 8, as for deposits.

### Verify
- Admin adds a UPI ID, sees its test QR, changes the limit, switches it off: ✓ (`tests/e2e/upi-admin.spec.ts`, mobile + desktop)
- FINANCE sees the list without buttons; USER is redirected: ✓ (same test)
- Duplicate in different case refused, audit row atomic with the change: ✓ (unit + `upi.int.test.ts`)
- All IDs off → buying refused; open orders keep their ID: ✓ (`deposit.int.test.ts`)
- Checked by hand at 360 px: no horizontal scroll, QR renders, switch-off dialog shows the open-order count.

