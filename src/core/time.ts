const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000; // UTC+5:30, no daylight saving
const DAY_MS = 24 * 60 * 60 * 1000;

/** The most recent midnight in India (Asia/Kolkata), as a UTC instant. */
export function istDayStart(now: Date): Date {
  const ist = now.getTime() + IST_OFFSET_MS;
  return new Date(ist - (ist % DAY_MS) - IST_OFFSET_MS);
}

/** Today (from IST midnight), the last 7 and the last 30 days, each counting today. */
export function statWindows(now: Date) {
  const today = istDayStart(now);
  return {
    today,
    week: new Date(today.getTime() - 6 * DAY_MS),
    month: new Date(today.getTime() - 29 * DAY_MS),
  };
}
