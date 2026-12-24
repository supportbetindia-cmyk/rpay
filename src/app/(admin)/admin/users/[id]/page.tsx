import Link from "next/link";
import { notFound } from "next/navigation";
import { recentActivity } from "@/app/(app)/activity";
import { ActivityList } from "@/components/activity-list";
import { DateTime } from "@/components/date-time";
import { RpAmount } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";
import { hasRole, isRole, requireRole, roleLabel } from "@/modules/auth";
import {
  assignableRoles,
  canManage,
  getUser,
  UserActions,
} from "@/modules/user";
import { getBalance, listLedger } from "@/modules/wallet";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

const KIND: Record<string, string> = {
  DEPOSIT_CREDIT: "Bought",
  WITHDRAWAL_LOCK: "Held for sell",
  WITHDRAWAL_UNLOCK: "Released",
  WITHDRAWAL_DEBIT: "Paid out",
  ADJUSTMENT: "Adjustment",
};
const OPEN = ["AWAITING_PAYMENT", "UNDER_REVIEW", "PENDING", "PROCESSING"];

function Delta({ label, rp }: { label: string; rp: bigint }) {
  if (rp === 0n) return null;
  return (
    <span>
      {label} {rp > 0n ? "+" : "−"}
      <RpAmount rp={rp > 0n ? rp : -rp} />
    </span>
  );
}

export default async function AdminUserPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ before?: string | string[] }>;
}) {
  const viewer = await requireRole("SUPPORT");
  const { id } = await params;
  const { before } = await searchParams;
  const user = await getUser(id);
  if (!user) notFound();

  const [balance, ledger, activity] = await Promise.all([
    getBalance(id),
    listLedger(id, { before: typeof before === "string" ? before : undefined }),
    recentActivity(id, 20),
  ]);
  const open = activity.filter((a) => OPEN.includes(a.status));

  const viewerRole = viewer.role ?? "USER";
  const manageable =
    isRole(viewerRole) &&
    isRole(user.role) &&
    hasRole(viewerRole, "ADMIN") &&
    viewer.id !== user.id &&
    canManage(viewerRole, user.role);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <Link
        href="/admin/users"
        className="text-muted-foreground text-sm hover:underline"
      >
        ← Users
      </Link>

      <section className="flex flex-col gap-4 rounded-lg border p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight">
              {user.name || "(no name yet)"}
            </h1>
            <p className="text-muted-foreground text-sm">
              {roleLabel(user.role)}
            </p>
          </div>
          {user.banned && <StatusBadge status="SUSPENDED" />}
        </div>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-muted-foreground">Email</dt>
            <dd className="break-all">{user.email}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Mobile</dt>
            <dd>{user.phoneNumber ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Member since</dt>
            <dd>
              <DateTime value={user.createdAt} />
            </dd>
          </div>
          {user.banned && (
            <div className="min-w-0">
              <dt className="text-muted-foreground">Suspended because</dt>
              <dd className="break-words">{user.banReason ?? "—"}</dd>
            </div>
          )}
        </dl>
        <p className="flex flex-wrap gap-x-4 text-sm">
          <Link
            href={`/admin/audit?entityType=user&entityId=${user.id}`}
            className="text-primary hover:underline"
          >
            Audit history
          </Link>
          {isRole(user.role) && hasRole(user.role, "SUPPORT") && (
            <Link
              href={`/admin/audit?actorId=${user.id}`}
              className="text-primary hover:underline"
            >
              Actions by this person
            </Link>
          )}
        </p>
        {open.length > 0 && (
          <p role="note" className="bg-warning/20 rounded-lg p-3 text-sm">
            Has an open {open.map((a) => a.kind).join(" and ")}. Admins can
            still finish it, even if this user is suspended.
          </p>
        )}
        {manageable && isRole(user.role) ? (
          <UserActions
            userId={user.id}
            name={user.name || user.email}
            role={user.role}
            banned={user.banned}
            roles={assignableRoles(viewerRole)}
          />
        ) : (
          <p className="text-muted-foreground text-sm">
            {viewer.id === user.id
              ? "This is you. Another admin has to change your account."
              : "You can view this user. Changes need a higher role."}
          </p>
        )}
      </section>

      <section aria-labelledby="wallet" className="flex flex-col gap-2">
        <h2 id="wallet" className="font-semibold">
          Wallet
        </h2>
        <dl className="grid grid-cols-2 gap-2 rounded-lg border p-4 text-sm">
          <div>
            <dt className="text-muted-foreground">Available</dt>
            <dd className="text-lg font-semibold">
              <RpAmount rp={balance.availableRp} />
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Held for a sell</dt>
            <dd className="text-lg font-semibold">
              <RpAmount rp={balance.lockedRp} />
            </dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="ledger" className="flex flex-col gap-2">
        <h2 id="ledger" className="font-semibold">
          Wallet history
        </h2>
        {ledger.items.length === 0 ? (
          <p className="text-muted-foreground rounded-lg border p-4 text-sm">
            No wallet entries yet.
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {ledger.items.map((e) => (
              <li
                key={e.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm"
              >
                <div className="flex flex-col">
                  <span className="font-medium">{KIND[e.kind] ?? e.kind}</span>
                  <span className="text-muted-foreground text-xs">
                    <DateTime value={e.createdAt} />
                  </span>
                </div>
                <div className="flex flex-col items-end text-xs">
                  <span className="flex gap-3">
                    <Delta label="Available" rp={e.availableDelta} />
                    <Delta label="Held" rp={e.lockedDelta} />
                  </span>
                  <span className="text-muted-foreground">
                    After: <RpAmount rp={e.availableAfter} /> ·{" "}
                    <RpAmount rp={e.lockedAfter} /> held
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-between text-sm">
          {before ? (
            <Link
              href={`/admin/users/${id}`}
              className="text-primary hover:underline"
            >
              Newest
            </Link>
          ) : (
            <span />
          )}
          {ledger.nextCursor && (
            <Link
              href={`/admin/users/${id}?before=${ledger.nextCursor}`}
              className="text-primary hover:underline"
            >
              Older
            </Link>
          )}
        </div>
      </section>

      <section aria-labelledby="activity" className="flex flex-col gap-2">
        <h2 id="activity" className="font-semibold">
          Recent buys and sells
        </h2>
        {activity.length === 0 ? (
          <p className="text-muted-foreground rounded-lg border p-4 text-sm">
            None yet.
          </p>
        ) : (
          // No links: the buy and sell pages open only for their owner.
          <ActivityList
            items={activity.map((a) => ({ ...a, href: undefined }))}
          />
        )}
      </section>
    </div>
  );
}
