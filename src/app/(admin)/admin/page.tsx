import Link from "next/link";
import { Money, RpAmount } from "@/components/money";
import { requireRole } from "@/modules/auth";
import { depositStats } from "@/modules/deposit";
import { countUsers } from "@/modules/user";
import { walletTotals } from "@/modules/wallet";
import { withdrawalStats } from "@/modules/withdrawal";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

function Waiting({
  href,
  label,
  count,
  late,
}: {
  href: string;
  label: string;
  count: number;
  late?: number;
}) {
  return (
    <Link
      href={href}
      className="hover:bg-muted/50 flex flex-col gap-1 rounded-lg border p-3 transition-colors sm:p-4"
    >
      <span className="text-muted-foreground text-sm">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{count}</span>
      {late ? (
        <span className="bg-warning/20 self-start rounded-full px-2 text-xs font-medium">
          {late} over 24 h
        </span>
      ) : null}
    </Link>
  );
}

export default async function AdminHomePage() {
  await requireRole("SUPPORT");
  const now = new Date();
  const [deposits, sells, users, wallets] = await Promise.all([
    depositStats(now),
    withdrawalStats(now),
    countUsers(),
    walletTotals(),
  ]);
  const windows = [
    ["Today", "today"],
    ["7 days", "week"],
    ["30 days", "month"],
  ] as const;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Admin home</h1>
        <p className="text-muted-foreground text-sm">
          &quot;Today&quot; starts at midnight in India.
        </p>
      </div>

      <section aria-labelledby="waiting" className="flex flex-col gap-2">
        <h2 id="waiting" className="font-semibold">
          Waiting
        </h2>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <Waiting
            href="/admin/deposits?status=UNDER_REVIEW"
            label="Buys to check"
            count={deposits.underReview}
          />
          <Waiting
            href="/admin/withdrawals?status=PENDING"
            label="Sells waiting"
            count={sells.pending}
          />
          <Waiting
            href="/admin/withdrawals?status=PROCESSING"
            label="Sells being paid"
            count={sells.processing}
          />
        </div>
        {sells.overdue > 0 && (
          <p role="note" className="bg-warning/20 rounded-lg p-3 text-sm">
            {sells.overdue} open {sells.overdue === 1 ? "sell is" : "sells are"}{" "}
            over 24 h old.
          </p>
        )}
      </section>

      <section aria-labelledby="money" className="flex flex-col gap-2">
        <h2 id="money" className="font-semibold">
          Money
        </h2>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-2 text-left font-medium">
                  <span className="sr-only">Direction</span>
                </th>
                {windows.map(([label]) => (
                  <th key={label} className="px-3 py-2 text-right font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["In (buys)", deposits.inPaise],
                  ["Out (sells)", sells.outPaise],
                ] as const
              ).map(([label, sums]) => (
                <tr key={label} className="border-b last:border-0">
                  <th scope="row" className="px-3 py-2 text-left font-medium">
                    {label}
                  </th>
                  {windows.map(([w, key]) => (
                    <td key={w} className="px-3 py-2 text-right">
                      <Money paise={sums[key]} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <section
          aria-labelledby="users"
          className="flex flex-col gap-1 rounded-lg border p-4"
        >
          <h2 id="users" className="text-muted-foreground text-sm">
            Users
          </h2>
          <p className="text-2xl font-semibold tabular-nums">{users.total}</p>
          {users.suspended > 0 && (
            <Link
              href="/admin/users?suspended=1"
              className="text-primary text-sm hover:underline"
            >
              {users.suspended} suspended
            </Link>
          )}
        </section>
        <section
          aria-labelledby="rp"
          className="flex flex-col gap-1 rounded-lg border p-4"
        >
          <h2 id="rp" className="text-muted-foreground text-sm">
            RP out there
          </h2>
          <p className="text-2xl font-semibold">
            <RpAmount rp={wallets.availableRp + wallets.lockedRp} />
          </p>
          <p className="text-muted-foreground text-sm">
            of which held for sells: <RpAmount rp={wallets.lockedRp} />
          </p>
        </section>
      </div>
    </div>
  );
}
