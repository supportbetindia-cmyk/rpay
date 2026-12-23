import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/modules/auth";
import { getUserWithdrawal, WithdrawalView } from "@/modules/withdrawal";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function SellStatusPage({
  params,
}: PageProps<"/sell/[id]">) {
  const [user, { id }] = await Promise.all([requireUser(), params]);
  const withdrawal = await getUserWithdrawal(user.id, id);
  if (!withdrawal) notFound(); // includes someone else's sell

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      <Link
        href="/dashboard"
        className="text-muted-foreground text-sm hover:underline"
      >
        ← Home
      </Link>
      <WithdrawalView withdrawal={withdrawal} />
    </div>
  );
}
