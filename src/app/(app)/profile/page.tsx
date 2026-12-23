import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { DateTime } from "@/components/date-time";
import {
  hasRole,
  isRole,
  requireUser,
  roleLabel,
  SignOutButton,
} from "@/modules/auth";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function ProfilePage() {
  const user = await requireUser();
  const role = user.role ?? "USER";
  const staff = isRole(role) && hasRole(role, "SUPPORT");

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6">
      <div className="flex items-center gap-4">
        <div
          aria-hidden
          className="bg-primary/10 text-primary flex size-14 shrink-0 items-center justify-center rounded-full text-xl font-semibold"
        >
          {user.name.trim().charAt(0).toUpperCase() || "?"}
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight">
            {user.name}
          </h1>
          <p className="text-muted-foreground text-sm">
            {roleLabel(role)}
          </p>
        </div>
      </div>

      <section aria-labelledby="details">
        <h2
          id="details"
          className="text-muted-foreground mb-2 text-sm font-medium"
        >
          Your details
        </h2>
        <dl className="divide-y rounded-lg border text-sm">
          <Detail label="Name">{user.name}</Detail>
          <Detail label="Email">{user.email}</Detail>
          <Detail label="Mobile">{user.phoneNumber ?? "Not added"}</Detail>
          <Detail label="Member since">
            <DateTime value={user.createdAt} />
          </Detail>
        </dl>
        <p className="text-muted-foreground mt-2 text-xs">
          Your name is used as the account holder for payouts. To change your
          email or mobile, contact support.
        </p>
      </section>

      <section aria-labelledby="money">
        <h2
          id="money"
          className="text-muted-foreground mb-2 text-sm font-medium"
        >
          Money
        </h2>
        <ul className="divide-y rounded-lg border text-sm">
          <NavRow
            href="/payout-methods"
            label="Payout accounts"
            hint="Where we send money when you sell"
          />
          <NavRow
            href="/history"
            label="History"
            hint="All your buys and sells"
          />
        </ul>
      </section>

      {staff && (
        <section aria-labelledby="staff">
          <h2
            id="staff"
            className="text-muted-foreground mb-2 text-sm font-medium"
          >
            Staff
          </h2>
          <ul className="divide-y rounded-lg border text-sm">
            <NavRow
              href="/admin/deposits"
              label="Admin panel"
              hint="Deposits, sells and UPI IDs"
            />
          </ul>
        </section>
      )}

      <SignOutButton variant="outline" className="h-11 w-full" />
    </div>
  );
}

function Detail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <dt className="text-muted-foreground shrink-0">{label}</dt>
      <dd className="min-w-0 text-right break-all">{children}</dd>
    </div>
  );
}

function NavRow({
  href,
  label,
  hint,
}: {
  href: string;
  label: string;
  hint: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="hover:bg-muted/50 flex items-center justify-between gap-3 px-4 py-3 transition-colors"
      >
        <span className="min-w-0">
          <span className="block font-medium">{label}</span>
          <span className="text-muted-foreground block text-xs">{hint}</span>
        </span>
        <ChevronRight
          className="text-muted-foreground size-4 shrink-0"
          aria-hidden
        />
      </Link>
    </li>
  );
}
