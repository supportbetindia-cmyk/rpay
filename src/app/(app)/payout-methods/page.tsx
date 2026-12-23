import Link from "next/link";
import { requireUser } from "@/modules/auth";
import {
  AddPayoutMethodForm,
  listUserPayoutMethods,
  PayoutMethodList,
} from "@/modules/payout-method";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function PayoutMethodsPage() {
  const user = await requireUser();
  const items = await listUserPayoutMethods(user.id);

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6">
      <div>
        <Link
          href="/profile"
          className="text-muted-foreground text-sm hover:underline"
        >
          ← Profile
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          Payout accounts
        </h1>
        <p className="text-muted-foreground text-sm">
          Where we send rupees when you sell RP.
        </p>
      </div>
      <PayoutMethodList items={items} now={new Date()} />
      <AddPayoutMethodForm holderName={user.name} />
    </div>
  );
}
