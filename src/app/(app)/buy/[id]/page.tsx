import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/modules/auth";
import { DepositView, getUserDeposit } from "@/modules/deposit";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function DepositPage({ params }: PageProps<"/buy/[id]">) {
  const [user, { id }] = await Promise.all([requireUser(), params]);
  const deposit = await getUserDeposit(user.id, id);
  if (!deposit) notFound(); 

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      <Link
        href="/dashboard"
        className="text-muted-foreground text-sm hover:underline"
      >
        ← Home
      </Link>
      <DepositView deposit={deposit} />
    </div>
  );
}
