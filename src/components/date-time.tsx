const IST = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  dateStyle: "medium",
  timeStyle: "short",
});

/** Dates are stored in UTC and always shown in Indian time. */
export function DateTime({ value }: { value: Date }) {
  return <time dateTime={value.toISOString()}>{IST.format(value)}</time>;
}
