import { headers } from "next/headers";

/** Who made an admin request, for the audit row. */
export async function requestMeta() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip"),
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
  };
}
