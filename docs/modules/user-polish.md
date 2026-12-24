# Phase 7: User polish (notifications page, contact change, empty/error/loading)

Status: **APPROVED 2026-12-24**, with all four decisions in section 6 as recommended.

**In plain words:** users can see their notifications in one place, change their email or mobile safely, and every screen has a sensible empty, loading and error look.

## 1. What's in, what's out

**In**
1. **Notifications page** `/notifications`: newest first, unread ones marked, a bell with the unread count in the app header.
2. **Email copy** of each notification (Q11: in-app plus email).
3. **Contact change** on the profile: email and mobile, each confirmed by a code to the **current** contact and a code to the **new** one (U-12).
4. **24-hour payout freeze** after a contact change (REQUIREMENTS risk table: account takeover).
5. **Close the existing gap:** today a signed-in user can change their mobile through Better Auth's `/phone-number/verify` with `updatePhoneNumber: true` and only a code to the new number. After onboarding, that path is refused.
6. **Empty, loading and error states** for every user screen.

**Out**
- Changing your name (the payout name match, Q10, depends on it; that stays a support task).
- SMS notifications (Q11: SMS only for codes).
- Notification settings (which emails you get). Add when someone asks.
- Changing a contact when you've lost the old one: that's a support task, done by an admin (not built here either; it needs its own rules).
- Deleting notifications.

## 2. Notifications (notification module)

Today the module only writes rows (`notify(tx, …)`). It gains:

| Piece | What it does |
|---|---|
| `listNotifications(userId, cursor?)` | 30 per page, newest first |
| `unreadCount(userId)` | for the bell; uses the existing `(userId, readAt, createdAt)` index |
| `markAllReadAction` | sets `readAt` on the user's unread rows; runs when the page opens |
| `/notifications` page | title, body, time, and a link to the order (`href`) |
| Bell in the app header | icon with a count badge (shows "9+" above 9); links to the page. Not in the bottom tab bar (it has 5 tabs already) |

**Email copy:** after the transaction commits, the same title and body go to the user's email with a link to the order. It's best effort: if sending fails, it's logged and the in-app row still exists. In development without a Resend key, it prints to the console like codes do. The email sender port is the one the auth module already uses for codes, plus a second method for plain messages.

How the use cases send it: the 5 places that call `notify` today (approve/reject buy; pick up/pay/reject sell) pass the notification to an `afterCommit` email step in the same use case. `notify` itself stays inside the transaction.

## 3. Contact change (user module)

Both flows run through our own server actions in the user module, which call Better Auth's server API. The browser can't reach the change endpoints directly: `/email-otp/request-email-change` and `/email-otp/change-email` stay in `disabledPaths` (that blocks HTTP only; server calls still work).

**Change email (3 steps, one screen):**
1. "Send a code to your current email" → code to the current email.
2. Enter that code and the new email → Better Auth checks the old code (`changeEmail.verifyCurrentEmail: true`) and sends a code to the new email.
3. Enter the new code → email changed.

**Change mobile (same 3 steps):**
1. Code to the current mobile.
2. Enter it and the new number → our action checks it (`verifyPhoneNumber` with `disableSession`, so no new session), then sends a code to the new number.
3. Enter the new code → `verifyPhoneNumber` with `updatePhoneNumber: true` → mobile changed.

**After a change, in one transaction:**
- every active payout method gets `usableAfter = later of (its own value, now + 24 h)`. The sell screen already explains this with the existing "usable from …" message, so no new check is needed;
- an audit row `user.email_change` / `user.mobile_change` (actor = the user, before → after);
- an in-app notification "Your email was changed" / "Your mobile was changed", and an email to the **old** address too, so the real owner hears about it.

**Refused:**
- the new contact equals the current one;
- the new contact belongs to someone else. For email, Better Auth quietly sends nothing, so we don't reveal who has an account. For mobile, it says "That number is already in use";
- a wrong or expired code (5 tries, 5 minutes, same as sign-in);
- too many codes (same per-contact limits as sign-in).

**The gap fix:** a `before` hook on `/phone-number/verify` refuses `updatePhoneNumber` over HTTP when the signed-in user already has a verified mobile. Onboarding (first number) still works. Our server action isn't affected, because server calls have no HTTP request.

## 4. Empty, loading and error states

- **Empty:** every list says what to do next ("No buys or sells yet. Buy RP to get started." with a button). Lists that already have one keep it.
- **Loading:** one `loading.tsx` for the `(app)` group and one for `(admin)`, with a simple skeleton (grey blocks, no spinner animation over 150 ms).
- **Error:** `error.tsx` for `(app)` and `(admin)`: "Something went wrong" plus a "Try again" button and the error reference. `not-found.tsx` at the root: "Page not found" with a link home. An order ID that isn't yours already shows not found.

## 5. Rules

| # | Rule | Enforced by |
|---|---|---|
| N1 | A user sees and marks only their own notifications. | queries filter by the session user's ID |
| N2 | The email copy never blocks or undoes the change. | sent after commit, failure only logged |
| C1 | A contact change needs a code to the current and the new contact. | Better Auth `verifyCurrentEmail`; our action checks the old mobile code first |
| C2 | After onboarding, the mobile can't change through Better Auth's HTTP endpoint. | `before` hook |
| C3 | After a change, payouts wait 24 h. | payout methods' `usableAfter` pushed forward in the same transaction |
| C4 | Every change writes an audit row and tells the old contact. | user module use case |
| C5 | Session data stays fresh after a change. | Better Auth updates the session copy; we only change users through its API |

## 6. Decisions to approve

1. **Lost the old contact → support, not self-service** (recommended). Letting someone change their mobile with only email (or vice versa) is exactly the takeover path the rule guards against.
2. **Email copy of every notification: yes, best effort** (recommended, matches Q11). The alternative is in-app only until phase 8.
3. **Freeze by pushing payout methods' `usableAfter`** (recommended). No new column; the sell screen already explains it. The alternative is a `contactChangedAt` column on the user plus a new check in the sell flow.
4. **Opening the page marks everything read** (recommended). Simpler than marking one by one.

## 7. Test cases

- **Unit:**
  - contact change use case with fakes: the payout freeze only ever moves `usableAfter` later; audit and notifications written; same-contact refused.
  - unread badge text: 0 → none, 3 → "3", 12 → "9+".
- **Integration (Neon test branch):**
  - `/phone-number/verify` with `updatePhoneNumber` over HTTP for an onboarded user → refused; for a user without a mobile → allowed.
  - email change: wrong old code → refused, nothing sent to the new address; full flow → email changed, session shows the new email.
  - mobile change: wrong old code → refused; new number in use → refused; full flow → changed, payout methods frozen, audit row.
  - list and unread count only return the user's own rows; mark all read.
  - email copy failure → the order change and in-app row still committed.
- **E2E (mobile viewport):**
  - admin approves a buy → user sees the bell count, opens Notifications, the count clears, the link opens the order.
  - user changes email (codes read with the existing `readOtp` helper, which reads the dev code copy in Redis), then signs in with the new email.
  - user changes mobile; Sell shows "usable from …" for their payout account.
  - **phase verify:** a pass over every user screen at 360 px: Home, Buy, buy detail, Sell, sell detail, History, Profile, Payout accounts, Notifications, plus the empty, error and not-found states.

## 8. Implementation steps (after approval)

1. Gap fix: the `before` hook + test.
2. Notifications: queries, mark-read action, page, header bell.
3. Email copy after commit for the 5 notifications.
4. Contact change: email flow, then mobile flow, payout freeze, audit, alerts.
5. Empty, loading, error and not-found states.
6. E2E, the 360 px pass, docs (ARCHITECTURE, ROADMAP), and the SOLID review here.
