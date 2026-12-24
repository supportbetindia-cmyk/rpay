import Link from "next/link";
import { DateTime } from "@/components/date-time";
import { Button } from "@/components/ui/button";
import {
  actionLabel,
  AUDIT_AREAS,
  type AuditArea,
  changeLines,
  isAuditArea,
  listAuditLog,
} from "@/modules/audit";
import { requireRole } from "@/modules/auth";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

const AREA: Record<AuditArea, string> = {
  deposit: "Buys",
  withdrawal: "Sells",
  user: "Users",
  upi_account: "UPI IDs",
  rate: "Rates",
  app_setting: "Switches",
};
const ONE: Record<AuditArea, string> = {
  deposit: "one buy",
  withdrawal: "one sell",
  user: "one user",
  upi_account: "one UPI ID",
  rate: "one rate change",
  app_setting: "one switch",
};

/** Where the item itself can be seen, if it has an admin page. */
function itemHref(entityType: string, entityId: string): string | null {
  if (entityType === "user") return `/admin/users/${entityId}`;
  if (entityType === "upi_account") return "/admin/upi";
  if (entityType === "rate" || entityType === "app_setting")
    return "/admin/settings";
  return null;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
// IDs are cuids or setting keys; anything else is ignored rather than sent to the DB.
const id = (v: string | undefined) =>
  v && /^[\w-]{1,64}$/.test(v) ? v : undefined;

const href = (p: Record<string, string | undefined>) => {
  const q = new URLSearchParams(
    Object.entries(p).filter((e): e is [string, string] => !!e[1]),
  ).toString();
  return q ? `/admin/audit?${q}` : "/admin/audit";
};

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("SUPPORT");
  const sp = await searchParams;
  const areaParam = one(sp.entityType) ?? "";
  const entityType = isAuditArea(areaParam) ? areaParam : undefined;
  const entityId = entityType ? id(one(sp.entityId)) : undefined;
  const actorId = id(one(sp.actorId));
  const cursor = id(one(sp.cursor));

  const { items, nextCursor } = await listAuditLog({
    entityType,
    entityId,
    actorId,
    cursor,
  });
  const actorName = actorId
    ? (items.find((r) => r.actorId === actorId)?.actor?.name ?? "one person")
    : null;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Audit log</h1>
        <p className="text-muted-foreground text-sm">
          Every admin action, newest first. Nothing here can be edited.
        </p>
      </div>

      {/* A plain GET form: the filter lives in the address. Changing the area drops the item filter. */}
      <form className="flex flex-wrap items-end gap-2 rounded-lg border p-3">
        <select
          name="entityType"
          aria-label="Area"
          defaultValue={entityType ?? ""}
          className="border-input bg-background h-10 min-w-40 flex-1 rounded-lg border px-3 text-sm"
        >
          <option value="">All areas</option>
          {AUDIT_AREAS.map((a) => (
            <option key={a} value={a}>
              {AREA[a]}
            </option>
          ))}
        </select>
        {actorId && <input type="hidden" name="actorId" value={actorId} />}
        <Button type="submit" className="h-10">
          Show
        </Button>
      </form>

      {(entityId || actorId) && (
        <p className="bg-muted flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-sm">
          <span>
            Showing{" "}
            {[
              entityType && entityId && ONE[entityType],
              actorName && `actions by ${actorName}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <Link href="/admin/audit" className="text-primary hover:underline">
            Clear
          </Link>
        </p>
      )}

      {items.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border p-6 text-center text-sm">
          Nothing recorded yet.
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {items.map((r) => {
            const item = itemHref(r.entityType, r.entityId);
            const lines = changeLines(r.before, r.after);
            return (
              <li key={r.id} className="flex flex-col gap-2 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="font-medium">{actionLabel(r.action)}</p>
                  <span className="text-muted-foreground text-xs">
                    <DateTime value={r.createdAt} />
                  </span>
                </div>
                <p className="text-muted-foreground">
                  by {r.actor?.name || (r.actorId ? "(no name)" : "System")}
                </p>
                {lines.length > 0 && (
                  <ul className="flex flex-col gap-0.5">
                    {lines.map((l, i) => (
                      <li key={i} className="break-words">
                        <span className="text-muted-foreground">
                          {l.label}:
                        </span>{" "}
                        {l.from !== undefined && <>{l.from} → </>}
                        {l.to}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  {isAuditArea(r.entityType) && (
                    <Link
                      href={href({
                        entityType: r.entityType,
                        entityId: r.entityId,
                      })}
                      className="text-primary hover:underline"
                    >
                      This item&apos;s history
                    </Link>
                  )}
                  {r.actorId && (
                    <Link
                      href={href({ actorId: r.actorId })}
                      className="text-primary hover:underline"
                    >
                      By this person
                    </Link>
                  )}
                  {item && (
                    <Link href={item} className="text-primary hover:underline">
                      Open
                    </Link>
                  )}
                </div>
                {(r.ip || r.userAgent) && (
                  <p className="text-muted-foreground text-xs break-all">
                    {[r.ip, r.userAgent].filter(Boolean).join(" · ")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {nextCursor && (
        <Link
          href={href({
            entityType,
            entityId,
            actorId,
            cursor: nextCursor,
          })}
          className="text-primary self-center text-sm font-medium hover:underline"
        >
          Next page
        </Link>
      )}
    </div>
  );
}
