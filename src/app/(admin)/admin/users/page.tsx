import Link from "next/link";
import { DateTime } from "@/components/date-time";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isRole, requireRole, roleLabel, ROLES } from "@/modules/auth";
import { listUsers } from "@/modules/user";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("SUPPORT");
  const sp = await searchParams;
  const q = one(sp.q)?.slice(0, 100) ?? "";
  const roleParam = one(sp.role) ?? "";
  const role = isRole(roleParam) ? roleParam : undefined;
  const suspended = one(sp.suspended) === "1";
  const cursor = one(sp.cursor);
  const { items, nextCursor } = await listUsers({
    q,
    role,
    suspended,
    cursor,
  });
  const next = new URLSearchParams({
    ...(q && { q }),
    ...(role && { role }),
    ...(suspended && { suspended: "1" }),
    ...(nextCursor && { cursor: nextCursor }),
  });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
        <p className="text-muted-foreground text-sm">
          Search by name, email or mobile.
        </p>
      </div>

      {/* A plain GET form: the search lives in the address, so Back and refresh keep it. */}
      <form
        role="search"
        className="flex flex-wrap items-end gap-2 rounded-lg border p-3"
      >
        <Input
          name="q"
          type="search"
          aria-label="Search users"
          placeholder="Name, email or mobile"
          defaultValue={q}
          className="h-10 min-w-48 flex-1"
        />
        <select
          name="role"
          aria-label="Role"
          defaultValue={role ?? ""}
          className="border-input bg-background h-10 rounded-lg border px-3 text-sm"
        >
          <option value="">All roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {roleLabel(r)}
            </option>
          ))}
        </select>
        <label className="flex h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="suspended"
            value="1"
            defaultChecked={suspended}
          />
          Suspended only
        </label>
        <Button type="submit" className="h-10">
          Search
        </Button>
      </form>

      {items.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border p-6 text-center text-sm">
          No users match.
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {items.map((u) => (
            <li key={u.id}>
              <Link
                href={`/admin/users/${u.id}`}
                className="hover:bg-muted/50 flex items-start justify-between gap-3 px-4 py-3 transition-colors"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {u.name || "(no name yet)"}
                  </p>
                  <p className="text-muted-foreground text-xs break-all">
                    {u.email}
                    {u.phoneNumber && ` · ${u.phoneNumber}`}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    Joined <DateTime value={u.createdAt} />
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-xs font-medium">
                    {roleLabel(u.role)}
                  </span>
                  {u.banned && <StatusBadge status="SUSPENDED" />}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {nextCursor && (
        <Link
          href={`/admin/users?${next.toString()}`}
          className="text-primary self-center text-sm font-medium hover:underline"
        >
          Next page
        </Link>
      )}
    </div>
  );
}
