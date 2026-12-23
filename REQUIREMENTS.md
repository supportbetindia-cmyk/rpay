# REQUIREMENTS.md

Status: **APPROVED 2026-12-22.** Defaults in section 5 accepted. Q1a is still open.

## 1. Glossary

| Term | Meaning |
|---|---|
| RP | The platform's own credit, held in a user's wallet and bought or sold for INR at admin-set rates. |
| Deposit / Buy | User pays INR via UPI, admin verifies, wallet is credited with RP. |
| Withdrawal / Sell | User sells RP, RP is locked, admin pays INR out, locked RP is debited. |
| UTR | 12-digit UPI Unique Transaction Reference (RRN), as shown on bank statements. |
| Ledger | Append-only record of every RP movement. The wallet balance is derived from it. |
| Simulated mode | `PAYMENT_MODE=simulated`. No real money is involved. (The on-page banner was removed on 2026-12-22 by decision.) |

## 2. Roles

| Role | Can |
|---|---|
| USER | Everything in section 3.1, on their own data only |
| SUPPORT | Read users, deposits, withdrawals and audit log. No money actions. |
| FINANCE | SUPPORT, plus approve/reject deposits and withdrawals |
| ADMIN | FINANCE, plus manage rates, UPI IDs, users (suspend), and roles below ADMIN |
| SUPER_ADMIN | ADMIN, plus grant/revoke ADMIN. Bootstrapped from env, never self-registered. |

The role split is a proposal (Q7).

## 3. Functional requirements

### 3.1 User

| ID | Requirement |
|---|---|
| U-1 | Register with full name, email and Indian mobile number (+91, 10 digits). |
| U-2 | Verify email (6-digit OTP via Resend) and mobile (6-digit OTP via MSG91). The account stays inactive until both are verified. |
| U-3 | Passwordless sign-in: OTP to email or mobile (user picks). No passwords anywhere. |
| U-4 | Dashboard: available RP, locked RP, the INR value at the current sell rate, recent activity, and pending requests. |
| U-5 | Buy RP: enter an amount (RP or INR). The server creates a deposit order with a **rate snapshot**, an assigned UPI ID, a `upi://pay` QR (amount and order reference prefilled) and an expiry time. |
| U-6 | Submit a UTR (required) and an optional app transaction ID against an open deposit order. |
| U-7 | Track deposit status: `AWAITING_PAYMENT → UNDER_REVIEW → APPROVED / REJECTED`, or `EXPIRED / CANCELLED`. |
| U-8 | Sell RP: enter an amount, choose a verified payout method, and confirm. RP is locked immediately. |
| U-9 | Cancel a withdrawal while it is still `PENDING` (this unlocks the RP). |
| U-10 | Transaction history: filter by type, status and date, with pagination. |
| U-11 | In-app notifications when a deposit or withdrawal changes status. Email copy is optional (Q11). |
| U-12 | Profile: view details. Changing email or mobile needs an OTP to the new **and** the old contact. |
| U-13 | Payout methods: bank account (holder name, account number, IFSC) and/or UPI ID. Account numbers are stored encrypted and shown masked. |

### 3.2 Admin

| ID | Requirement |
|---|---|
| A-1 | Dashboard: totals (users, RP in circulation, pending deposits and withdrawals, INR in/out today and over 7 and 30 days). |
| A-2 | Users: search, view a wallet and its ledger, suspend/unsuspend, change role (RBAC-limited). |
| A-3 | Deposit queue: filter by status, see the order, rate snapshot, UTR and assigned UPI ID, then approve or reject with a reason. |
| A-4 | Withdrawal queue: claim (moves to `PROCESSING`), pay out manually, record the payout reference, mark `PAID`. Or reject with a reason, which unlocks the RP. |
| A-5 | Manual verification: the admin checks the UTR and amount against the receiving bank or UPI statement. The system never auto-approves. |
| A-6 | UPI IDs: add, enable or disable, and set a daily cap. The QR is generated from the UPI ID, so no image upload is needed (Q9). |
| A-7 | Rates: set the buy rate and the sell rate (INR per RP). Changes are versioned and audited. Existing orders keep their snapshot. |
| A-8 | Audit log: every admin action and every money state change, with actor, before/after, IP and user agent. Read-only. |
| A-9 | RBAC is enforced on the server for every admin action, not just hidden in the UI. |

## 4. Non-functional requirements

| ID | Requirement |
|---|---|
| N-1 | Every wallet mutation happens in one DB transaction, together with its ledger entry and the status change that caused it. |
| N-2 | The ledger is immutable (DB trigger blocks UPDATE/DELETE). Corrections are new reversing entries. |
| N-3 | No duplicate credits: unique ledger key `(reference_type, reference_id, kind)` plus a conditional status transition. |
| N-4 | No duplicate UTRs: globally unique normalized UTR. |
| N-5 | Balances can never go negative (DB `CHECK` constraints as a backstop to the app logic). |
| N-6 | The client never decides money state. Amounts and rates are recomputed on the server from the order record. |
| N-7 | Rate limits (Redis): OTP send/verify per identifier and per IP, UTR submission, withdrawal creation, admin actions. |
| N-8 | Validation: one Zod schema per input, shared by the form (RHF) and the server action. |
| N-9 | Secrets only in env, validated at boot. The app refuses to start if any are missing. |
| N-10 | Mobile-first: works at 360 px width. WCAG AA contrast. Fully keyboard-navigable. |
| N-11 | Money: INR stored as integer **paise**, RP as integer units, rates as `Decimal(12,4)`. No floats anywhere. |
| N-12 | Automated tests: wallet service, including concurrency (parallel approve, parallel withdraw, double UTR). |

## 5. Unresolved business rules (need answers)

| # | Question | Default if unanswered |
|---|---|---|
| Q1 | What is RP? | **Resolved 2026-12-22:** the platform's own credit. |
| **Q1a** | **What can RP be spent on inside the platform, other than selling it back for INR?** This decides the regulatory category (see 6.1). | Open. Doesn't block phases 1–3. |
| Q2 | Is RP whole numbers only? What are the min/max per deposit and per withdrawal? | Integers. Deposit ₹100–₹50,000, withdrawal 100 RP min. |
| Q3 | Rounding when converting at the rate? | Floor in the platform's favour, shown to the user before they confirm. |
| Q4 | Deposit order expiry? | 30 min to pay, 24 h to submit the UTR. |
| Q5 | Can a rejected UTR ever be resubmitted (for example, admin rejected it by mistake)? | No. The UTR is burned. An admin can re-open the *same* deposit instead. |
| Q6 | Accept app transaction IDs instead of a UTR? | UTR required (it's what appears on the bank statement). App ID optional. |
| Q7 | Is the role split in section 2 right? Maker-checker (2 admins) above a threshold? | As proposed. Maker-checker for withdrawals ≥ ₹10,000 (lowered 2026-12-22, withdrawal decision 3: the ₹25k sell cap made ₹25k pointless). |
| Q8 | Daily/monthly limits per user? KYC tiers? | ₹50k/day deposit, ₹25k/day withdrawal. No KYC (see 6.1). |
| Q9 | Admin-uploaded QR images, or generated from the UPI ID? Uploads need object storage, which isn't in the stack. | Generate. |
| Q10 | Payout to third-party accounts? | Only to accounts whose holder name matches the user's verified name. |
| Q11 | Email/SMS notifications, or in-app only? | In-app plus email. SMS only for OTP (cost). |
| Q12 | Fees on buy or sell? | No separate fee. The buy/sell spread is the margin. |
| Q13 | Can a user delete their account? What is the data retention period? | Soft-delete. Financial records kept 8 years. |
| Q14 | Withdrawal SLA, and what happens when it is missed? | 24 h target, alert admins after that. No auto-action. |
| Q15 | Is there a cap on RP the platform will buy back (liquidity)? | Admin can pause selling globally. |

## 6. Security and compliance concerns

### 6.1 Legal (decide before any real money; I'm not a lawyer)

- **RP is the platform's own credit, and users can cash it out.** Stored value that can be redeemed for cash generally falls outside RBI's *closed-system* PPI exemption. The exemption covers only credit spent on the issuer's own goods or services, with no cash-out. So RPay most likely needs PPI authorization under the PSS Act 2007, or a partnership with a licensed issuer.
- **Options to take to a lawyer:** (a) remove sell-back, which makes RP a closed-system PPI (no RBI licence, but limited usefulness); (b) partner with an authorized PPI issuer or bank; (c) apply for PPI authorization (net-worth, KYC and escrow requirements).
- **KYC/AML (PMLA):** expect full KYC once cash-out exists, plus reporting obligations and limits on minimum-KYC wallets.
- **GST and accounting:** sales of RP and the buy/sell spread need a tax opinion. Unredeemed RP is a liability to users, so keep INR backing equal to the RP in circulation.
- **Real-money gaming:** if RP is ever used in games of chance or skill, India's 2025 online gaming law applies. Keep RP out of any game mechanics unless counsel clears it.
- **Collecting into personal UPI IDs:** banks freeze such accounts on fraud complaints, which is common in this exact pattern. Use a current account and a licensed payment aggregator once approved.

The plan therefore stays in **simulated mode** until compliance sign-off, as you specified.

### 6.2 Fraud and abuse

| Threat | Mitigation |
|---|---|
| Fake or borrowed UTR (someone else's payment) | Manual statement match on amount, UTR and receiving UPI ID. Unique UTR. Order reference in the UPI note. |
| Amount mismatch (paid ₹99 on a ₹100 order) | Admin must match the exact amount. Partial payment means reject (or adjust, Q-future). |
| Mule accounts / stolen funds in, clean funds out | Name-matched payout accounts, a cooling period for new payout methods (24 h), velocity limits. |
| Double credit on a race or retry | Conditional status update plus unique ledger key, in one transaction. |
| Double spend on withdrawal | Atomic `available -= x WHERE available >= x`, locked in the same statement. |
| Admin abuse | RBAC, maker-checker above a threshold, immutable audit log, no hard deletes. |
| OTP brute force / SMS pumping | 5 attempts per code, 3 sends per 15 min per number and per IP, India-only numbers, OTP hashed at rest. |
| Account takeover via contact change | Contact change needs OTP on both old and new. Payout methods frozen for 24 h after a change. |
| Session theft | httpOnly, Secure, SameSite=Lax cookies. Short admin sessions. Admin re-auth (fresh OTP) for money actions. |
| Bank details leak | AES-256-GCM field encryption, masked in the UI and logs. |
