import { hasRole, isRole, requireRole } from "@/modules/auth";
import { AddUpiForm, listUpiAccounts, UpiAccountList } from "@/modules/config";
import { upiStats } from "@/modules/deposit";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function AdminUpiPage() {
  const admin = await requireRole("SUPPORT");
  const role = admin.role ?? "USER";
  const canManage = isRole(role) && hasRole(role, "ADMIN");
  // Config owns the UPI IDs; deposit owns the orders. The page joins them.
  const [accounts, stats] = await Promise.all([
    listUpiAccounts(),
    upiStats(new Date()),
  ]);
  const items = accounts.map((a) => ({
    ...a,
    usedTodayPaise: stats.get(a.id)?.usedTodayPaise ?? 0n,
    openOrders: stats.get(a.id)?.openOrders ?? 0,
  }));

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">UPI IDs</h1>
        <p className="text-muted-foreground text-sm">
          Where buyers send money. New orders go to the least-used ID
          that&apos;s on and has room today.
        </p>
      </div>

      {/* Decision 1: real IDs are allowed, with this warning. */}
      <p role="note" className="bg-warning/20 rounded-lg p-3 text-sm">
        A real UPI ID can receive real money. Until compliance sign-off, use
        only your own account for testing small amounts.
      </p>

      {canManage ? (
        <AddUpiForm />
      ) : (
        <p className="bg-muted rounded-lg p-3 text-sm">
          You can view UPI IDs. Changing them needs the Admin role.
        </p>
      )}

      <UpiAccountList items={items} canManage={canManage} />
    </div>
  );
}
