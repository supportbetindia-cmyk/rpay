import type { Tx } from "@/core/unit-of-work";
import { prismaTx } from "@/lib/unit-of-work";

export type NewNotification = {
  userId: string;
  title: string;
  body: string;
  href?: string;
};

/** Writes an in-app notification inside the caller's transaction. Listing and email arrive in phase 7. */
export async function notify(tx: Tx, n: NewNotification): Promise<void> {
  await prismaTx(tx).notification.create({ data: n });
}
