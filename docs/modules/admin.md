# Phase 6 spec: admin tools

Status: **APPROVED 2026-12-23**, with all four decisions in section 9 as recommended.

**In plain words:** staff get a proper control room.
- **Admin home** shows the numbers at a glance: users, RP out there, what's waiting, money in and out.
- **Users**: find anyone, see their wallet and history, suspend them, change their staff role.
- **Settings**: set today's buy and sell rate, and pause buying or selling for everyone with one switch.
- **Audit log**: a read-only list of every admin action, who did it, and what changed.
- **Safety**: money and settings actions ask the admin to have signed in recently; a picked-up sell can be handed back; the server refuses every admin action from a role that's too low.

Requirements covered: A-1, A-2, A-7, A-8, A-9, Q15, plus the items earlier specs pushed to phase 6 (withdrawal decisions 4 and 6, config decision 3).

## 1. What's in, what's out

**In:**
1. Close Better Auth's own admin endpoints (security fix, section 2).
2. Rate editing and global pause switches (config module).
3. User management: search, detail, suspend/unsuspend, role change (new `user` module).
4. Release a picked-up sell (withdrawal module).
5. Audit log viewer (audit module gets reads).
6. Stats dashboard at `/admin`.
7. Recent sign-in for sensitive admin actions.
8. RBAC test over every admin action.

**Out:**
- Editing a user's name, email or mobile (phase 7, contact change).
- Wallet adjustments (`ADJUSTMENT` ledger kind). Not asked for yet; corrections need their own spec.
- Deleting users (Q13: soft delete only; suspend is the tool).
- Charts. The dashboard shows numbers only.
- Sending alerts for sells past 24 h (already flagged in the queue; push/email alerts are phase 7/8).

## 2. Security fix: Better Auth admin endpoints

The `admin` plugin exposes `/api/auth/admin/*` to ADMIN+: `set-role`, `ban-user`, `impersonate-user`, `remove-user`, `set-user-password`, `update-user`, `create-user`, and others. They skip our rules (an ADMIN could make anyone SUPER_ADMIN) and write no audit row.

**Fix:** add all 15 `/admin/*` paths to `disabledPaths`. The plugin stays, because it owns the `banned` columns and refuses sign-in for banned users. All admin changes go through our server actions instead.

Test: a POST to `/api/auth/admin/set-role` returns 404 (integration, against `auth.handler`).

## 3. Rates and pause switches (config module)

| Operation | Who | Does | Fails when |
|---|---|---|---|
| `setRate` | ADMIN+, recent sign-in | Inserts a new `rate` row (old rows stay = history); audit `rate.set` with before/after | rate ≤ 0 or more than 4 decimals; sell > buy (also the existing CHECK `rate_spread`); unchanged (no-op, no row) |
| `setPause` | ADMIN+, recent sign-in | Sets `buying_paused` or `selling_paused`; audit `setting.buying_paused` / `setting.selling_paused` | already in that state (no-op) |

- **Storage:** new table `app_setting (key text PK, value jsonb, updatedAt)` as drafted in DATABASE.md. Two keys, `buying_paused` and `selling_paused`, read as `false` when missing. One migration, no seed change.
- **Effect:** `createDeposit` refuses with "Buying is paused right now. Please try again later." and `createWithdrawal` with "Selling is paused right now. Please try again later." Both read the switch through their existing config port (new method `isPaused("buy" | "sell")`). Open orders and sells continue normally; admins can still approve and pay them.
- **Rates:** existing orders keep their snapshot (D-rule already). The form shows the current rates, the spread, and on confirm the % change ("Buy rate 1.0000 → 1.0500, +5.0%"). No hard limit on the change.
- The Buy and Sell pages show the paused message instead of the form.
- **Page:** `/admin/settings` with the rate form, the rate history (last 20, who set each one) and the two switches. SUPPORT/FINANCE see it read-only.

## 4. User management (new `user` module)

`auth` stays about signing in. Managing users is a separate reason to change, so it gets its own module; phase 7's contact change also lands here.

| Operation | Who | Does | Fails when |
|---|---|---|---|
| list/search | SUPPORT+ | Search name, email or mobile (case-insensitive contains); 50 per page, newest first; filters: role, suspended | — |
| detail | SUPPORT+ | Profile, wallet (available/locked), ledger (latest 50, paged), buys and sells (latest 20 each, linked to the queues) | not found → 404 |
| `suspend` | ADMIN+, recent sign-in | Sets `banned = true`, `banReason`; signs the user out everywhere; audit `user.suspend` | reason not 3–500 chars; self; target's role ≥ actor's role; already suspended (no-op) |
| `unsuspend` | ADMIN+, recent sign-in | Clears `banned`, `banReason`, `banExpires`; audit `user.unsuspend` | not suspended (no-op) |
| `setRole` | ADMIN+, recent sign-in | Changes `role`; signs the user out everywhere; audit `user.role` | self; target's current role ≥ actor's; new role ≥ actor's (SUPER_ADMIN can set ADMIN, nobody sets SUPER_ADMIN in the app); same role (no-op) |

**Rank rule (one function, `canManage(actor, target, newRole?)`):** you can only touch people strictly below you and only give roles strictly below yours. So ADMIN manages USER/SUPPORT/FINANCE; SUPER_ADMIN also manages ADMIN. SUPER_ADMIN itself only comes from `SUPER_ADMIN_EMAIL` in the seed.

**Why sign out everywhere:** sessions live in Redis with a copy of the user, so a role change or suspension wouldn't apply until the session ends. After the transaction commits we call Better Auth's `internalAdapter.deleteUserSessions(userId)`. If that call fails, the change is already saved; the action reports "Saved, but signing them out failed. Press again." Pressing again is safe (no-op change, revoke retried).

**Suspended users with open orders:** a suspended user can't sign in, but their open buy or sell stays in the queues and admins finish it normally. The user detail page warns "Has an open sell / buy".

`scripts/set-role.ts` stays for dev bootstrapping; its comment changes to point at the new screen.

**Layout:**
```
user/
  domain/       rank.ts (canManage) + test
  application/  ports.ts (UserRepo, SessionRevoker), manage-user.ts (suspend, unsuspend, setRole) + fakes + tests
  infrastructure/ prisma-user-repo.ts, prisma-user-queries.ts (list, detail)
  presentation/ actions.ts, schema.ts, components/ (UserList, UserDetail, UserActions)
  composition.ts, index.ts
```
Edges: `user → audit`, `user → auth` (roles, `deleteUserSessions` adapter). The detail page composes wallet, deposit and withdrawal reads at the page level, so `user` doesn't import them.

## 5. Release a picked-up sell (withdrawal module)

`release(withdrawalId)`: PROCESSING → PENDING, clears `claimedById`, `claimedAt`, `approvedById`, `approvedAt`. RP stays locked. Audit `withdrawal.release`.
- **Who:** the claimer, or any ADMIN+ (for a claimer who went offline).
- **Refused** once any payout step happened: never on PAID/REJECTED (status guard). Guard via the existing conditional `transition`.
- Clearing the second-admin approval is deliberate: a new claimer gets a fresh maker-checker.

Button "Hand back" on the Processing tab.

## 6. Audit log viewer (audit module)

`listAuditLog({ action?, entityType?, entityId?, actorId?, cursor? })`: 50 per page, newest first. Page `/admin/audit` (SUPPORT+): time, actor name, action, entity (linked to the user/deposit/sell when it's one of those), IP, and before → after as a compact key list. Read-only; there is no write path besides `record`.

Entity pages link to a filtered view ("History of this sell").

## 7. Admin home: stats (`/admin`)

| Number | Source |
|---|---|
| Users | count of users (and suspended) |
| RP out there | sum of `availableRp + lockedRp` over wallets |
| Waiting | deposits UNDER_REVIEW; sells PENDING and PROCESSING (and how many are past 24 h) |
| INR in | approved deposits' `inrPaise` by `reviewedAt`: today (IST), 7 days, 30 days |
| INR out | paid sells' `inrPaise` by `paidAt`: same windows |

Each module adds one read to its queries (wallet `totals`, deposit `stats`, withdrawal `stats`, user `count`); the page combines them. No stats module. The waiting numbers link to the queues. `/admin` becomes the admin landing page and the first nav item, "Home".

## 8. Recent sign-in for sensitive actions

Admin "re-auth" from REQUIREMENTS 6.2, done the simple way: these actions require that the admin's **session was created in the last 30 minutes**. Otherwise they get `REAUTH_REQUIRED`, and the screen shows "For safety, sign in again to do this" with a button that signs out and returns them to the same page after the OTP sign-in.

It reuses the existing, tested OTP sign-in, so there's no second code system to build.

**Needs it:** approve deposit; approve sell as second admin; mark sell paid; set rate; pause switches; add/enable/disable UPI ID and change its limit; suspend/unsuspend; change role.
**Doesn't:** viewing, claiming, rejecting, releasing (they don't move money or change who can).

**Pieces:**
- `requireRecentRole(min)` in auth guards (requireRole + session age).
- `ReauthRequiredError` (new `AppError`, code `REAUTH_REQUIRED`).
- A shared `<ReauthNotice>` that admin action components show for that code.
- Sign-in accepts `?next=/admin/...` (same-site paths only).

## 9. Decisions to approve

1. **Recent sign-in, 30 minutes** (recommended). The alternative is a separate "send me a code" step that keeps the session. That's more code (a second OTP flow) for slightly less friction. Admins working a queue would sign in again about every 30 minutes.
2. **Role change and suspension sign the person out everywhere** (recommended). Without it a demoted admin keeps their powers until their session ends.
3. **Who can hand back a picked-up sell:** the claimer or any ADMIN+ (recommended).
4. **Pausing only stops new orders**; open buys and sells continue (recommended, matches how switching UPI IDs off works).

## 10. Rules

| # | Rule | Enforced by |
|---|---|---|
| P1 | Better Auth `/admin/*` endpoints are off. | `disabledPaths` + integration test |
| P2 | Every admin action checks its minimum role on the server. | `requireRole` / `requireRecentRole` + RBAC table test |
| P3 | You manage only people below you and grant only roles below yours; never yourself. | `canManage` + use case |
| P4 | Role change and suspension end all the target's sessions. | use case, after commit |
| P5 | Rates are append-only rows; orders keep their snapshot. | insert-only repo + existing snapshot columns |
| P6 | sell rate ≤ buy rate, both > 0, 4 decimals. | Zod + domain + CHECK `rate_spread` |
| P7 | Pause refuses new buys/sells only. | `createDeposit` / `createWithdrawal` check |
| P8 | Every change writes one audit row in the same transaction; no-ops write nothing. | use cases |
| P9 | Sensitive actions need a session younger than 30 minutes. | `requireRecentRole` |
| P10 | A released sell keeps its RP locked and loses its second-admin approval. | repo `transition` guard |
| P11 | Rate limit: 30 admin changes per minute per admin (shared key with UPI). | `RateLimiter` |

## 11. Test cases

- **Unit:**
  - `canManage` full matrix: 5 actor roles × 5 target roles × 5 new roles, plus self.
  - suspend/unsuspend/setRole with fakes: audit row written, no-op writes nothing, revoke called after commit, revoke failure → the right message.
  - setRate validation and no-op.
  - setPause no-op.
  - `requireRecentRole`: 29 min ok, 31 min → `ReauthRequiredError`.
  - `next` param: only `/`-paths, never `//evil.com`.
- **RBAC table test (the phase verify):** one table lists every exported admin server action with its minimum role and whether it needs recent sign-in. The test:
  - mocks the session and calls each action as the role just below the minimum, expecting `FORBIDDEN`;
  - calls each recent-sign-in action with a 31-minute-old session, expecting `REAUTH_REQUIRED`;
  - fails if an action file exports an action missing from the table, so a new action can't skip it.
- **Integration (Neon test branch):**
  - `/api/auth/admin/set-role` → 404.
  - suspend → the user's Redis sessions are gone and sign-in is refused.
  - setRole + audit committed together; a failure rolls both back.
  - two parallel setRate → two rows, both audited.
  - paused buying → `createDeposit` refused; an open deposit can still be approved.
  - paused selling → `createWithdrawal` refused.
  - release: claim → release → another admin claims; release after paid → refused; release clears approval.
  - stats sums on known data (IST day boundary).
  - audit list filters and paging.
- **E2E:**
  - ADMIN changes the sell rate; a new sell quote uses it; restore it at the end.
  - ADMIN pauses selling; the Sell page shows paused; unpause.
  - ADMIN suspends an E2E user; that user's next page load lands on sign-in with the suspended message.
  - FINANCE sees Users and Settings read-only; USER is redirected from `/admin`.
  - The audit page shows the rate change.
  - Pause and rate tests run serially in one file (shared dev DB, decision from the config spec).

## 12. Implementation steps (after approval)

1. Disable Better Auth admin endpoints + test.
2. Recent sign-in: guard, error, `<ReauthNotice>`, sign-in `?next=`; apply to the existing deposit, withdrawal and UPI actions.
3. `app_setting` migration; rates + pause use cases; deposit/withdrawal pause checks; `/admin/settings`.
4. `user` module: rank, use cases, repo, queries; `/admin/users` and `/admin/users/[id]`.
5. Withdrawal release.
6. Audit viewer `/admin/audit`.
7. Stats `/admin`, nav update.
8. RBAC table test, E2E, 360px check, docs (ARCHITECTURE graph/tree, DATABASE row, ROADMAP), SOLID review here.

## 13. Review (2026-12-24)

Phase 6 verify passes: `src/test/rbac.int.test.ts` calls all 22 exported server actions (15 admin, 7 user) with the real guards and only the session faked. 64 checks: one role too low → `FORBIDDEN`, a plain USER → `FORBIDDEN`, a 31-minute-old session on the 11 recent-sign-in actions → `REAUTH_REQUIRED`, signed out → redirect to `/sign-in`. It fails if an action file exports an action missing from its tables. Weakening one guard was checked to turn it red.

**SOLID**
- **S:** each use case file has one reason to change: `manage-user.ts` holds the user rules, `settings-admin.ts` rates and pause, `review.ts` the sell review steps (now with release). Each stats read lives in the module that owns its table; the page only combines them. `change-lines.ts` is wording only, separate from the query.
- **O:** a new pause switch is one key in the `app_setting_known_key` CHECK plus one `PauseKey` entry; a new audited action shows up in the viewer with no change (an unknown action shows its raw name until a label is added).
- **L:** `fake-users.ts`, `fake-settings.ts` and the Prisma repos satisfy the same ports; the use-case tests run on the fakes, the `.int.test.ts` files on the Prisma ones.
- **I:** ports are small and per client: `UserRepo` has 2 methods (`find`, conditional `update`), `SettingsRepo` 4, `RevokeSessions` and `RecordAudit` are single functions.
- **D:** use cases import only their ports, `src/core` and their domain; ESLint `no-restricted-imports` blocks Prisma, Next, Redis and Better Auth there.

**Plus**
- No cycles (`import/no-cycle` passes). New edge `user ──► auth, audit` added to ARCHITECTURE.md.
- No `any`.
- No unused abstractions: no stats module, no audit port for reads (the page calls the query directly), guards are plain functions.

**Different from the spec**
- `listAuditLog` filters by area (`entityType`), item (`entityId`) and person (`actorId`); there is no `action` filter. The area dropdown covers the need; add it if admins ask.
- E2E changes and pauses the **buy** side, not the sell side. Both sides share the same use case and repo; the sell pause and sell rate are covered by unit and integration tests.

**Left simple on purpose**
- The unfiltered audit list has no `createdAt` index (`ponytail:` comment in `prisma-audit-queries.ts`; note in DATABASE.md).
- The admin home runs its reads on every load, no cache. Fine at this size.
- On phones the admin nav scrolls sideways instead of collapsing into a menu.
