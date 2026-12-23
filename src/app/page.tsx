import Link from "next/link";
import { Button } from "@/components/ui/button";

// Landing placeholder; marketing page comes later.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">RPay</h1>
      <p className="text-muted-foreground">Buy and sell RP with UPI.</p>
      <Button asChild size="lg">
        <Link href="/dashboard">Open dashboard</Link>
      </Button>
    </main>
  );
}
