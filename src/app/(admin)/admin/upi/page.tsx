import { Money } from "@/components/money";
import { hasRole, isRole, requireRole } from "@/modules/auth";
import {
  AddUpiForm,
  listRemovedUpiAccounts,
  listUpiAccounts,
  RestoreUpiButton,
  UpiAccountList,
} from "@/modules/config";
import { upiStats } from "@/modules/deposit";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function AdminUpiPage() {
  const admin = await requireRole("SUPPORT");
  const role = admin.role ?? "USER";
  const canManage = isRole(role) && hasRole(role, "ADMIN");
  // Config owns the UPI IDs; deposit owns the orders. The page joins them.
  const [accounts, removed, stats] = await Promise.all([
    listUpiAccounts(),
    listRemovedUpiAccounts(),
    upiStats(new Date()),
  ]);
  const items = accounts.map((a) => ({
    ...a,
    usedTodayPaise: stats.get(a.id)?.usedTodayPaise ?? 0n,
    openOrders: stats.get(a.id)?.openOrders ?? 0,
  }));
  const on = items.filter((a) => a.active);
  const off = items.filter((a) => !a.active);
  const roomPaise = on.reduce(
    (sum, a) =>
      sum +
      (a.dailyCapPaise > a.usedTodayPaise
        ? a.dailyCapPaise - a.usedTodayPaise
        : 0n),
    0n,
  );

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">UPI IDs</h1>
        <p className="text-muted-foreground text-sm">
          Where buyers send money. New orders go to the least-used ID
          that&apos;s on and has room today.
        </p>
        <p className="text-sm font-medium">
          <span className="tabular-nums">{on.length}</span> on ·{" "}
          <Money paise={roomPaise} /> room left today
        </p>
      </div>

      {/* Decision 1: real IDs are allowed, with this warning. */}
      <p role="note" className="bg-warning/20 rounded-lg p-3 text-sm">
        A real UPI ID can receive real money. Until compliance sign-off, use
        only your own account for testing small amounts.
      </p>

      {canManage ? (
        <details className="group">
          <summary className="bg-primary text-primary-foreground inline-flex h-10 cursor-pointer list-none items-center rounded-lg px-4 text-sm font-medium group-open:hidden">
            Add UPI ID
          </summary>
          <AddUpiForm />
        </details>
      ) : (
        <p className="bg-muted rounded-lg p-3 text-sm">
          You can view UPI IDs. Changing them needs the Admin role.
        </p>
      )}

      {items.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border p-6 text-center text-sm">
          No UPI IDs yet. Buyers can&apos;t place orders until one is added and
          on.
        </p>
      ) : (
        <>
          <Section title="On" count={on.length}>
            {on.length ? (
              <UpiAccountList items={on} canManage={canManage} />
            ) : (
              <p className="text-destructive rounded-lg border p-4 text-sm">
                No UPI ID is on, so buyers can&apos;t place orders.
              </p>
            )}
          </Section>
          {off.length > 0 && (
            <Section title="Off" count={off.length}>
              <UpiAccountList items={off} canManage={canManage} />
            </Section>
          )}
        </>
      )}

      {removed.length > 0 && (
        <Section title="Removed" count={removed.length}>
          <ul className="divide-y rounded-lg border">
            {removed.map((a) => (
              <li
                key={a.id}
                className="flex items-center justify-between gap-3 p-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium break-all">{a.upiId}</p>
                  <p className="text-muted-foreground text-xs">{a.payeeName}</p>
                </div>
                {canManage && <RestoreUpiButton id={a.id} />}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`upi-${title}`} className="flex flex-col gap-2">
      <h2
        id={`upi-${title}`}
        className="text-muted-foreground text-sm font-medium"
      >
        {title} <span className="tabular-nums">({count})</span>
      </h2>
      {children}
    </section>
  );
}
