# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Opened in the phone's browser (Chrome/Safari) and expected to feel like a mobile app. Not installable (no PWA) and no native app planned at this point. Mobile-first; checked at 360 px. Desktop works but is secondary for users; the admin area is desktop-first.

## Users

**Primary:** gamers and members of apps or communities who use RP as credit inside that game, app or community. They buy RP with UPI to spend it, and sell back what they don't use. They are on their phone, usually in the middle of something else, and want the top-up done quickly and to trust that their money arrived.

**Staff** (Support, Finance, Admin, Super admin) use the admin area to check payments, pay out sells and manage settings.

## Product Purpose

RPay lets a user buy RP (the platform's own credit) with INR over UPI, hold it in a wallet, and sell it back for INR. Success: a buy goes from "enter amount" to "RP in wallet" with no confusion, and a sell's payout arrives in the user's own bank or UPI account.

## Positioning

Payments are verified by a person, not a gateway: the user pays by UPI QR or app link, enters the UTR, and an admin checks it against the bank statement before RP is added. Sells are paid out manually to an account in the user's own name. Every RP movement is recorded in an append-only ledger.

## Operating Context

- **Buy:** choose an amount (RP or ₹) → get a UPI QR with the exact amount and order reference → scan it (or copy the UPI ID) in a UPI app (PhonePe, Google Pay, Paytm…). No "open in app" buttons: apps refuse link-started payments to offline merchant IDs → enter the 12-digit UTR → wait for review → notified when RP is added.
- **Sell:** add a payout account (bank or UPI, in their own name; usable after 24 h) → choose RP → RP is locked → admin pays out → notified with the bank reference.
- Passwordless sign-in by a 6-digit code to email or mobile.
- In-app notifications with an unread bell.

## Capabilities and Constraints

- RP is whole units; ₹ is shown to the paisa. Buy ₹100–₹50,000 per order, ₹50k/day; sell from 100 RP, ₹25k/day. No fees: the buy/sell spread is the margin.
- Order statuses: buy AWAITING_PAYMENT → UNDER_REVIEW → APPROVED / REJECTED, or EXPIRED / CANCELLED; sell PENDING → PROCESSING → PAID / REJECTED, or CANCELLED.
- Payment mode is simulated only until compliance sign-off; no real gateway.
- Stack: Next.js App Router, Tailwind v4, shadcn/ui. Project UI rules (CLAUDE.md): colours only from tokens in `globals.css`; no gradients; shadows only on overlays; motion ≤150 ms; money always through `<Money>` / `<RpAmount>` with tabular numerals; status always through `<StatusBadge>`.
- Undecided: name changes (support task), KYC (none), SMS notifications (none).

## Brand Commitments

The name **RPay** stays. Colour, typography and visual identity are open (confirmed 2026-12-25). No logo exists yet.

## Evidence on Hand

No logo, testimonials, user numbers or press. Do not invent any.

## Product Principles

1. Money is never ambiguous: amounts, rates and status are exact and always visible where a decision is made.
2. Trust comes from showing the process: what happens next, and who checks it.
3. Fast for repeat use: a returning user tops up in a few taps.
4. Never ask for secrets: no UPI PIN, no bank password, no codes sent elsewhere.

## Accessibility & Inclusion

Must work at 360 px wide, with touch targets of at least 44 px and readable contrast in sunlight. No product-specific standard has been set beyond that.
