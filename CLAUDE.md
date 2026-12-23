# CLAUDE.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.

---

# Project: RPay

Read before working: `REQUIREMENTS.md` (rules + open questions), `ARCHITECTURE.md`, `DATABASE.md`, `ROADMAP.md`.
Work one roadmap phase at a time; a phase is done only when its **verify** column passes.

## Stack
Next.js App Router · TypeScript strict · Tailwind + shadcn/ui · Prisma + PostgreSQL · Better Auth (emailOTP, phoneNumber, admin plugins) · Redis · MSG91 · Resend · Zod + React Hook Form · TanStack Query · Vitest + Playwright. Package manager: pnpm.

## Commands
```
# DB = Neon, Redis = Upstash (URLs in .env); no Docker
pnpm dev                    # app
pnpm typecheck && pnpm lint && pnpm test   # must pass before calling work done
pnpm test:e2e               # Playwright
pnpm prisma migrate dev     # schema changes
```

## Non-negotiable money rules
- INR = integer paise, RP = integer units, rates = Decimal. **Never** use JS `number` floats for money math.
- Every wallet change goes through the wallet module's public API inside one `UnitOfWork.run` together with its ledger entry and the status transition that caused it.
- Status transitions are conditional updates (`WHERE status = :from`); 0 rows updated → abort.
- Never UPDATE/DELETE `LedgerEntry` or `AuditLog`. Corrections = new entries.
- Never trust client amounts, rates, or "paid" flags — recompute from DB records on the server.
- Every server action starts with `requireUser()` or `requireRole(...)`; every input parsed with its Zod schema.
- Every admin mutation writes an `AuditLog` row in the same transaction.
- `PAYMENT_MODE` must stay `simulated`. Do not add real gateway code.

## Code layout (Clean Architecture; details in ARCHITECTURE.md section 2)
- `src/modules/<name>/{domain,application,infrastructure,presentation}/` + `index.ts` (composition root and public API). Create a layer folder only when it has content.
- `domain` and `application` never import Next, React, Prisma, ioredis, better-auth, `src/lib` or any infrastructure.
- `src/core/` = pure shared kernel (errors, money, result, unit-of-work port). `src/lib/` = shared infrastructure (db, redis, logger, action wrapper).
- Modules import each other only via `index.ts`; follow the acyclic module graph in ARCHITECTURE.md.
- DI = factory functions (`makeX(deps)`), wired in `index.ts`. No DI container.
- No interface without two real implementations or a test seam. No new dependencies without saying why.
- No `any`. Vendor errors are translated to `AppError` subclasses in infrastructure. Server actions go through `runAction()`.

## Module workflow
1. **Before implementing a module**, write `docs/modules/<module>.md`: responsibilities (and non-responsibilities), dependencies, interfaces/ports, business rules, test cases. Get approval.
2. Implement, keeping each roadmap phase's verify check as the goal.
3. **SOLID review before marking a module complete**: add a "Review" section to the module doc covering
   - S: each file/use case has one reason to change
   - O: adding a provider/strategy needs a new file plus composition only
   - L: every implementation of a port is interchangeable (including fakes and console senders)
   - I: ports are small and client-specific
   - D: use cases depend on ports, never on Prisma/vendors
   - plus: no cycles, no `any`, no unused abstractions (YAGNI)
4. Update ARCHITECTURE.md after any significant change.

## Testing
- Unit: domain functions and use cases with in-memory fakes (`*.test.ts`).
- Integration: Prisma repos/unit of work and Redis against real services (Neon test branch, `*.int.test.ts`), including concurrency. Money guarantees are proven here, never with mocks.
- E2E: Playwright flows in `tests/e2e`.
- New money behavior ⇒ a failing test first.

## UI
- Use tokens from `globals.css`; no ad-hoc colors. No gradients; shadows only on overlays; motion ≤150ms.
- Money always rendered via `<Money>` / `<RpAmount>` (tabular numerals). Status always via `<StatusBadge>`.
- Mobile-first: check at 360px.
