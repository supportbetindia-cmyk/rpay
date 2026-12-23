const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000; // UTC+5:30, no daylight saving
const DAY_MS = 24 * 60 * 60 * 1000;

/** The most recent midnight in India (Asia/Kolkata), as a UTC instant. */
export function istDayStart(now: Date): Date {
  const ist = now.getTime() + IST_OFFSET_MS;
  return new Date(ist - (ist % DAY_MS) - IST_OFFSET_MS);
}
