/**
 * Only plain paths on this site: "/admin/x?status=PAID" yes; "//evil.com", "/\evil.com",
 * "https://…" no. Whitespace and backslashes are refused outright, because browsers strip
 * tabs/newlines and treat "\" as "/", which could turn "/\t/evil.com" into "//evil.com".
 */
export function safeNextPath(value: unknown): string | null {
  return typeof value === "string" && /^\/(?!\/)[\w\-./?=&%]*$/.test(value)
    ? value
    : null;
}
