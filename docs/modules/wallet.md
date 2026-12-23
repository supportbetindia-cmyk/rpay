# Module spec: wallet

Status: **COMPLETE 2026-12-22** (approved 2026-12-22), with lazy wallet creation (decision 1) and a Neon `test` branch (decision 2). Roadmap phase 3.

## 1. Responsibilities

**Does:**
- Holds each user's RP balance: `available` (spendable) and `locked` (held for a pending withdrawal).
- Changes balances only through four operations (credit, lock, unlock, debit). Each operation writes its ledger entry in the same transaction.
- Keeps the ledger append-only, so the balance can always be rebuilt from it.
- Reconciliation: lists every user whose wallet doesn't equal the sum of their ledger.

**Does not:**
- Decide *when* money moves. Deposit approval, withdrawal rules, limits, banned users and pause switches belong to the deposit and withdrawal modules (phases 4–5). They call the wallet inside their own transaction.
- Convert INR ↔ RP or handle rates (phase 4).
- Show anything. There's no UI in this phase; the dashboard gets its balance in phase 4.
- Admin adjustments. The `ADJUSTMENT` ledger kind exists in the schema, but its operation comes with the admin phase (6), together with its audit rules.
- Run a scheduled job. Reconciliation is a function here; the nightly job is phase 8.

## 2. Operations

| Operation | Ledger kind | available | locked | Fails when |
|---|---|---|---|---|
| `credit` | `DEPOSIT_CREDIT` | `+rp` | — | the deposit was already credited |
| `lock` | `WITHDRAWAL_LOCK` | `−rp` | `+rp` | `available < rp`, or the withdrawal was already locked |
| `unlock` | `WITHDRAWAL_UNLOCK` | `+rp` | `−rp` | `locked < rp`, or already unlocked |
| `debit` | `WITHDRAWAL_DEBIT` | — | `−rp` | `locked < rp`, or already debited |

Every failure aborts the caller's whole transaction, so a status change never commits without its money movement, and vice versa.

## 3. Dependencies

| Depends on | Used for | Layer |
|---|---|---|
| `src/core/unit-of-work.ts` (new) | The `Tx` handle and the `UnitOfWork` port | application |
| `src/core/money.ts` (new) | The `Rp` branded `bigint` type | domain, application |
| `src/core/errors.ts` | `InsufficientBalanceError` (new), `ConflictError`, `ValidationError` | all |
| Prisma via `src/lib/db.ts` | Wallet and ledger tables, raw SQL for the conditional updates | infrastructure |
| `src/lib/unit-of-work.ts` (new) | `makePrismaUnitOfWork(client)` and `prismaTx(tx)`, the only place a `Tx` becomes a Prisma client | infrastructure (shared) |

Other modules: **none**. Deposit and withdrawal will depend on wallet, never the reverse (ARCHITECTURE.md module graph).

## 4. Interfaces

### Shared kernel (`src/core`)
```ts
// money.ts
export type Rp = bigint & { readonly __brand: "Rp" };
export function rp(value: bigint): Rp;          // throws ValidationError unless a positive integer

// unit-of-work.ts
declare const TxBrand: unique symbol;
export type Tx = { readonly [TxBrand]: true };  // opaque: modules can pass it on, not use it
export interface UnitOfWork { run<T>(fn: (tx: Tx) => Promise<T>): Promise<T> }
```
`Paise` and rate conversion are added in phase 4, where they're first used.

### Domain (`modules/wallet/domain`)
```ts
// ledger.ts
export type LedgerKind = "DEPOSIT_CREDIT" | "WITHDRAWAL_LOCK" | "WITHDRAWAL_UNLOCK" | "WITHDRAWAL_DEBIT";
export function deltasFor(kind: LedgerKind, amount: Rp): { available: bigint; locked: bigint };
```

### Application (`modules/wallet/application`)
```ts
// ports.ts
export interface WalletRepo {
  // Applies the deltas in ONE conditional statement, creating the wallet on first use;
  // returns the balances after it, or null if either would go negative.
  apply(tx: Tx, userId: string, d: Deltas): Promise<Balance | null>;
  appendLedger(tx: Tx, entry: NewLedgerEntry): Promise<void>; // duplicate key → ConflictError
  getBalance(userId: string): Promise<Balance>;               // zeros if the user has no wallet yet
  findMismatches(): Promise<Mismatch[]>;
}

// wallet-service.ts
export function makeWalletService(deps: { repo: WalletRepo }): {
  credit(tx: Tx, input: { userId: string; amount: Rp; depositId: string; actorId?: string }): Promise<Balance>;
  lock(tx: Tx, input: { userId: string; amount: Rp; withdrawalId: string }): Promise<Balance>;
  unlock(tx: Tx, input: { userId: string; amount: Rp; withdrawalId: string; actorId?: string }): Promise<Balance>;
  debit(tx: Tx, input: { userId: string; amount: Rp; withdrawalId: string; actorId?: string }): Promise<Balance>;
  getBalance(userId: string): Promise<Balance>;
  reconcile(): Promise<Mismatch[]>;   // empty = healthy
};
```
- **Every mutation needs a `tx`.** There is no way to move RP outside `UnitOfWork.run` (money rule N-1).
- **Parameters name the reference** (`depositId`, `withdrawalId`) instead of a generic `{ type, id }`. A credit can't be pointed at a withdrawal by mistake.

### Infrastructure
| File | Implements |
|---|---|
| `modules/wallet/infrastructure/prisma-wallet-repo.ts` | `WalletRepo` with `$queryRaw` (see section 7) |
| `src/lib/unit-of-work.ts` | `UnitOfWork` on `db.$transaction` (READ COMMITTED) |

### Public API (`modules/wallet/index.ts`)
`credit`, `lock`, `unlock`, `debit`, `getBalance`, `reconcile`, and the types `Balance` and `Mismatch`. The shared `uow` instance is exported from `src/lib/db.ts` (so `unit-of-work.ts` never imports the dev client, and tests can build their own).

## 5. Business rules

| # | Rule | Enforced by |
|---|---|---|
| W1 | Balances are whole RP (`bigint`). No floats anywhere. | `Rp` type, `BigInt` columns |
| W2 | An amount must be a positive integer | `rp()` → `ValidationError` |
| W3 | `available` and `locked` never go below 0 | Conditional `UPDATE … WHERE available + Δ >= 0 AND locked + Δ >= 0` (app), `CHECK >= 0` (DB backstop) |
| W4 | Every balance change has exactly one ledger entry, in the same transaction | `WalletService`: apply then append, inside the caller's `tx` |
| W5 | One credit per deposit, one lock/unlock/debit per withdrawal | `UNIQUE (referenceType, referenceId, kind)` → `ConflictError` |
| W6 | The ledger is never updated or deleted | Postgres trigger raises on `UPDATE`/`DELETE` |
| W7 | Each entry stores the balance after it (`availableAfter`, `lockedAfter`) | Values come from the `RETURNING` of the same statement, so they're correct under concurrency |
| W8 | `wallet == SUM(ledger)` per user (DATABASE.md §4 invariant 1) | `reconcile()` |
| W9 | A user's wallet row is created by their first credit | `INSERT … ON CONFLICT DO UPDATE`; reads return zeros before that |

## 6. Test cases

### Unit (`*.test.ts`, fake repo)
- `deltasFor`: the four rows of the table in section 2.
- `rp()`: accepts `1n` and large values; rejects `0n` and negatives.
- Each service operation passes the right deltas to `apply` and appends a ledger entry with the right kind, reference, actor and after-balances.
- `lock`/`unlock`/`debit`: when `apply` returns null, throws `InsufficientBalanceError` **and appends no ledger entry**.

### Integration (`*.int.test.ts`, real Postgres on a Neon test branch)
- **First credit** creates the wallet; a second credit adds to it.
- **20 parallel credits for the same deposit** → exactly 1 succeeds, 19 get `ConflictError`; balance = one credit, 1 ledger row. *(Roadmap: "20 parallel approvals → 1 credit".)*
- **20 parallel locks of 60 RP on a 100 RP balance** → exactly 1 succeeds: available 40, locked 60. *(Roadmap: "parallel withdrawals can't overdraw".)*
- Lock → unlock and lock → debit give the expected end state; unlocking or debiting more than is locked throws.
- **Atomicity:** an error thrown after `credit` inside `uow.run` leaves wallet and ledger unchanged.
- **Immutability:** `UPDATE` and `DELETE` on `ledger_entry` throw. *(Roadmap: "UPDATE on the ledger throws".)*
- **CHECK backstop:** setting a negative balance with raw SQL fails.
- **Reconcile:** clean after a mixed run of 200 random concurrent operations; reports a wallet tampered with by raw SQL.

DATABASE.md §4 invariants 1 and 5 are proven here. Invariants 2–4 involve the deposit and withdrawal tables and are proven in phases 4 and 5.

## 7. Implementation notes

- **Schema (this phase only):** `Wallet` and `LedgerEntry` from DATABASE.md, plus enum `LedgerKind`. Tables are mapped to `wallet` and `ledger_entry`, matching Better Auth's `user`/`account`; columns stay camelCase like theirs. Deposit, withdrawal, audit and the other tables arrive with the phase that uses them.
- **Foreign keys:** `wallet.userId` and `ledger_entry.userId`/`actorId` → `user.id`, `ON DELETE RESTRICT` (users are soft-deleted, Q13). They must be Prisma relations, or the next `prisma migrate dev` drops them, so the generated `User` model gains back-relation fields. If the Better Auth CLI regenerates the schema, check that diff.
- **Raw SQL migration:** `CHECK (availableRp >= 0)`, `CHECK (lockedRp >= 0)`, `forbid_mutation()` and the `ledger_immutable` trigger. Prisma ignores CHECKs and triggers, so they survive later migrations. The `audit_log` trigger comes with the audit module.
- **Conditional update (lock/unlock/debit):**
  `UPDATE wallet SET "availableRp" = "availableRp" + $a, "lockedRp" = "lockedRp" + $l WHERE "userId" = $u AND "availableRp" + $a >= 0 AND "lockedRp" + $l >= 0 RETURNING "availableRp", "lockedRp"`. 0 rows means insufficient balance (or no wallet).
- **Credit:** `INSERT … ON CONFLICT ("userId") DO UPDATE SET "availableRp" = wallet."availableRp" + $a RETURNING …`.
- **Why no explicit locks:** the row lock taken by the single `UPDATE` serialises concurrent changes to one wallet under READ COMMITTED. A second duplicate credit waits for the first to commit, then fails on the unique ledger key and rolls back its own update.
- **Errors:** Prisma `P2002` → `ConflictError("Already applied")`. Other database errors propagate and abort the transaction.
- **Test database:** `DATABASE_URL_TEST` pointing at a Neon branch named `test`. Integration tests refuse to run if it equals `DATABASE_URL`. They `TRUNCATE` between files; that bypasses the row-level trigger and is only possible on the test branch (in production the app role lacks `TRUNCATE`, DATABASE.md §3).
- **Transactions:** READ COMMITTED, `maxWait` 10 s, `timeout` 15 s. Prisma's defaults (2 s / 5 s) failed 5 of 20 parallel credits with `P2028` while they queued on one wallet's row lock; `P2028` is now translated to `UnavailableError`.
- **Test helpers:** `src/test/test-db.ts` (own client for `DATABASE_URL_TEST`, refuses the dev endpoint, `createTestUser`, `resetWalletTables`). `pnpm test:int` runs files one at a time with a 30 s test timeout.
- **Docs updated in step 7:** DATABASE.md (table mapping, FKs, phase-by-phase table list, Better Auth's Session/Verification living in Redis), ARCHITECTURE.md (wallet folder list).

## 8. Decisions (approved 2026-12-22)

1. **Wallet creation:** lazily, by the first credit. No link between auth and wallet; a Better Auth sign-up hook would have made auth depend on wallet.
2. **Test database:** a Neon branch `test` of `rpay-dev`, with `DATABASE_URL_TEST` in `.env`.

## 9. SOLID review

Reviewed 2026-12-22 against the CLAUDE.md checklist: `src/core/{money,unit-of-work,errors}.ts`, `src/lib/unit-of-work.ts`, `src/test/test-db.ts` and every file in `modules/wallet`.

| Check | Verdict | Evidence |
|---|---|---|
| **S** — one reason to change | Pass | `ledger.ts` = which way each kind moves the balances. `wallet-service.ts` = the order of steps (deltas → apply → ledger). `prisma-wallet-repo.ts` = how that's stored in Postgres. `unit-of-work.ts` = transactions. `index.ts` = wiring only. |
| **O** — extend by adding | Pass | A new storage backend is a new `WalletRepo`. A new ledger kind (`ADJUSTMENT`, phase 6) is one `deltasFor` case plus one service method; the exhaustive `switch` refuses to compile until the case exists. |
| **L** — implementations interchangeable | Pass | The unit-test `FakeRepo` and the Prisma repo agree on every contract the service relies on: `apply` returns the new balance or `null` (including for a user with no wallet), and a duplicate `(reference, kind)` throws `ConflictError`. |
| **I** — small, client-specific ports | Pass | `WalletRepo` has 4 methods and its only client (the service) uses all 4. `UnitOfWork` has 1. |
| **D** — depend on ports | Pass | The service depends on `WalletRepo` and `Tx`, never on Prisma. Only `prismaTx()` unwraps a `Tx`. Enforced by the step-14 lint rules. |
| No cycles | Pass | `import/no-cycle` clean. |
| No `any` | Pass | None. The `as unknown as` casts are exactly the two `Tx` ↔ Prisma conversions in `src/lib/unit-of-work.ts`, plus the opaque fake `tx` in a unit test. |
| YAGNI | Pass after fix | `WalletRepo` has two implementations (Prisma, fake). No config, no unused abstraction. |

### Findings fixed in this review
1. **Unused export:** `WalletService` type had no users. Removed.
2. **Rule W7 was only tested sequentially.** The 200-operation concurrent test now also checks that every entry's stored balance-after chains from the previous one (order-free multiset check per user). Passes repeatedly.

Fixed earlier in the build (step 6), recorded here: Prisma's default transaction waits failed 5 of 20 parallel credits with `P2028`; limits raised and `P2028` translated to `UnavailableError`.

### Accepted trade-offs
- **Unexpected database errors propagate untranslated** (connection loss, a foreign-key violation from a non-existent user, `bigint` overflow). They mean a bug or an outage, not a business outcome; `runAction` (phase 4) will log them and show a generic message. Expected outcomes are translated: duplicate → `ConflictError`, too little RP → `InsufficientBalanceError`, busy pool → `UnavailableError`.
- **The wallet doesn't check that an unlock/debit matches the amount locked for that withdrawal.** It only guarantees `locked` never goes negative. Matching amounts is the withdrawal module's job (it passes its own stored `rpAmount`), proven by DATABASE.md invariant 3 in phase 5.
- **`ADJUSTMENT`** exists in the database enum with no operation, as the spec says, reserved for phase 6.
- **`getBalance`, `unlock` and `debit` have no app callers yet.** They're the spec's public API for phases 4–5 and are covered by unit and integration tests.

### Verify (ROADMAP phase 3)
- **Invariants §4 on real Postgres:** 1 (wallet = sum of ledger) and 5 (no negative balance) pass after 200 random concurrent operations; 2–4 need the deposit and withdrawal tables and are proven in phases 4–5, as this spec states.
- **20 parallel approvals → 1 credit:** passes.
- **Parallel withdrawals can't overdraw:** 20 × 60 RP from 100 RP → exactly one lock.
- **UPDATE on the ledger throws:** passes (DELETE too).

**Module complete.**
