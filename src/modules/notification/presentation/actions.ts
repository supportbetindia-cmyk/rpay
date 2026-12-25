"use server";

import { z } from "zod";
import { runAction } from "@/lib/action";
import { requireUser } from "@/modules/auth";
import { inbox } from "../composition";

/** Runs when the Notifications page opens (decision 4). Only the caller's own rows. */
export const markAllReadAction = runAction(z.object({}), async () => {
  const user = await requireUser();
  await inbox.markAllRead(user.id);
  return {};
});
