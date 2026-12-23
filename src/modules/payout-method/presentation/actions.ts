"use server";

import { runAction } from "@/lib/action";
import { requireUser } from "@/modules/auth";
import { payoutMethods } from "../composition";
import { addPayoutMethodSchema, payoutMethodIdSchema } from "./schema";

export const addPayoutMethodAction = runAction(
  addPayoutMethodSchema,
  async (input) => {
    const user = await requireUser();
    // The name on the account is the user's own (Q10), taken from the session, not the form.
    const m = await payoutMethods.add({
      ...input,
      userId: user.id,
      holderName: user.name,
    });
    return { id: m.id };
  },
);

export const removePayoutMethodAction = runAction(
  payoutMethodIdSchema,
  async ({ id }) => {
    const user = await requireUser();
    await payoutMethods.remove({ userId: user.id, id });
    return {};
  },
);
