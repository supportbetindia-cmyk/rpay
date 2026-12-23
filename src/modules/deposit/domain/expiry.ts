// Decision 2 (Q4): 24 h to submit the UTR is the hard cut-off; "pay within 30 minutes"
// is guidance shown on the page, because someone who paid at minute 29 must still be
// able to submit the UTR later.
const PAY_WINDOW_MS = 30 * 60 * 1000;
const UTR_WINDOW_MS = 24 * 60 * 60 * 1000;

export function expiresAtFor(createdAt: Date): Date {
  return new Date(createdAt.getTime() + UTR_WINDOW_MS);
}

export function payByFor(createdAt: Date): Date {
  return new Date(createdAt.getTime() + PAY_WINDOW_MS);
}

/** Expired from the exact expiry instant onward. */
export function isExpired(expiresAt: Date, now: Date): boolean {
  return now.getTime() >= expiresAt.getTime();
}
