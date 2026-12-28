"use server";

import { parseRupees } from "@/core/money";
import { runAction } from "@/lib/action";
import { requestMeta } from "@/lib/request-meta";
import { requireRecentRole } from "@/modules/auth";
import { settingsAdmin, upiAdmin } from "../composition";
import {
  addUpiSchema,
  renameUpiSchema,
  setPauseSchema,
  setRateSchema,
  setUpiActiveSchema,
  setUpiCapSchema,
  upiIdSchema,
} from "./schema";

// Changing where buyers send money is ADMIN+ (rule C1, decision 2) with a recent sign-in (admin spec P9).

export const addUpiAccountAction = runAction(addUpiSchema, async (input) => {
  const admin = await requireRecentRole("ADMIN");
  const a = await upiAdmin.add({
    actorId: admin.id,
    ...(await requestMeta()),
    upiId: input.upiId,
    payeeName: input.payeeName,
    dailyCapPaise: parseRupees(input.dailyCap),
  });
  return { id: a.id };
});

export const setUpiActiveAction = runAction(
  setUpiActiveSchema,
  async ({ id, active }) => {
    const admin = await requireRecentRole("ADMIN");
    await upiAdmin.setActive({
      actorId: admin.id,
      ...(await requestMeta()),
      id,
      active,
    });
    return { active };
  },
);

export const setUpiCapAction = runAction(
  setUpiCapSchema,
  async ({ id, dailyCap }) => {
    const admin = await requireRecentRole("ADMIN");
    await upiAdmin.setCap({
      actorId: admin.id,
      ...(await requestMeta()),
      id,
      dailyCapPaise: parseRupees(dailyCap),
    });
    return {};
  },
);

export const renameUpiAccountAction = runAction(
  renameUpiSchema,
  async ({ id, payeeName }) => {
    const admin = await requireRecentRole("ADMIN");
    await upiAdmin.rename({
      actorId: admin.id,
      ...(await requestMeta()),
      id,
      payeeName,
    });
    return {};
  },
);

export const removeUpiAccountAction = runAction(upiIdSchema, async ({ id }) => {
  const admin = await requireRecentRole("ADMIN");
  await upiAdmin.remove({ actorId: admin.id, ...(await requestMeta()), id });
  return {};
});

export const restoreUpiAccountAction = runAction(
  upiIdSchema,
  async ({ id }) => {
    const admin = await requireRecentRole("ADMIN");
    await upiAdmin.restore({ actorId: admin.id, ...(await requestMeta()), id });
    return {};
  },
);

// Rates and the pause switches: ADMIN+ with a recent sign-in (admin spec P2, P9).

export const setRateAction = runAction(
  setRateSchema,
  async ({ buyRate, sellRate }) => {
    const admin = await requireRecentRole("ADMIN");
    const r = await settingsAdmin.setRate({
      actorId: admin.id,
      ...(await requestMeta()),
      buy: buyRate,
      sell: sellRate,
    });
    return { id: r.id };
  },
);

export const setPauseAction = runAction(
  setPauseSchema,
  async ({ side, paused }) => {
    const admin = await requireRecentRole("ADMIN");
    await settingsAdmin.setPause({
      actorId: admin.id,
      ...(await requestMeta()),
      side,
      paused,
    });
    return { paused };
  },
);
