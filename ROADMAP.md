# ROADMAP.md

Each phase ends with its **verify** check passing. Phases are sequential. The wallet core comes before any money UI.

| # | Phase | Delivers | Verify |
|---|---|---|---|
| 0 | **Decisions** | Answers to REQUIREMENTS §5 (Q1 is blocking), sign-off on these docs | Docs updated, no open blockers |
| 1 | **Foundation** | Next.js + TS strict, Tailwind + shadcn, ESLint/Prettier, `env.ts`, Prisma, docker-compose (pg + redis), Vitest + Playwright wired up, CI (typecheck, lint, test), design tokens and the app shell (bottom tabs / rail) | `pnpm typecheck && pnpm lint && pnpm test` green in CI. Shell renders at 360 px. |
| 2 | **Auth** | Better Auth: sign-up, email + mobile OTP verification, OTP sign-in, sessions, `requireUser`/`requireRole`, Redis rate limits, dev console OTP | Playwright: sign-up → verify both → sign out → sign in. Unit: rate limit blocks the 4th send. |
| 3 | **Wallet core** | Schema + triggers + CHECKs, `wallet` service (credit/lock/unlock/debit), ledger, reconciliation function | Vitest on real Postgres: invariants §4. 20 parallel approvals → 1 credit. Parallel withdrawals can't overdraw. UPDATE on the ledger throws. |
| 4 | **Buy flow** | Rates + UPI config (seeded), create deposit, QR, UTR submit, user status page, admin deposit queue approve/reject, notifications, audit | E2E: buy → submit UTR → admin approves → balance updates. Duplicate UTR rejected. A stale approve is a no-op. |
| 5 | **Sell flow** | Payout methods (encrypted, 24 h cooling), create/cancel withdrawal, admin claim/pay/reject, maker-checker | E2E: sell → locked → admin pays → debited. Cancel unlocks. Can't sell locked RP. |
| 6 | **Admin** | Stats dashboard, user mgmt (suspend, roles), rate editing, audit log viewer, global pause switches. (UPI ID editing done early, 2026-12-23: `docs/modules/config.md`.) | RBAC tests: every admin action rejects a lower role on the server. **Done 2026-12-24:** `src/test/rbac.int.test.ts` (64 checks over all 22 server actions) plus E2E; spec and review in `docs/modules/admin.md`. |
| 7 | **User polish** | Notifications page, contact change (history with type tabs and a read-only profile were done with phase 5), empty/error/loading states | Playwright mobile viewport pass over all user screens |
| 8 | **Hardening** | Security review (OWASP pass), security headers/CSP, structured logging, error tracking, DB backups, nightly reconciliation job | Reconciliation clean on seeded data. Security checklist closed. |
| 9 | **Go-live gate** | Legal/compliance sign-off, real payment account, `PAYMENT_MODE` allowlist extended | **Not started without written compliance approval** |

Out of scope until asked: payment gateway integration, KYC, referral programmes, a mobile app, multi-currency.
