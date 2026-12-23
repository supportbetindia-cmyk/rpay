"use server";

import { isRole } from "@/core/roles";
import { ForbiddenError } from "@/core/errors";
import { runAction } from "@/lib/action";
import { requestMeta } from "@/lib/request-meta";
import { requireRecentRole } from "@/modules/auth";
import { manageUser } from "../composition";
import { setRoleSchema, suspendSchema, userIdSchema } from "./schema";

// ADMIN+ with a recent sign-in (admin spec P2, P9). The use case applies the rank rule (P3).
async function admin() {
  const a = await requireRecentRole("ADMIN");
  const role = a.role ?? "USER";
  if (!isRole(role)) throw new ForbiddenError(); // requireRole already refuses this; keeps the type
  return { actorId: a.id, actorRole: role, ...(await requestMeta()) };
}

export const suspendUserAction = runAction(
  suspendSchema,
  async ({ userId, reason }) => {
    await manageUser.suspend({ ...(await admin()), userId, reason });
    return {};
  },
);

export const unsuspendUserAction = runAction(
  userIdSchema,
  async ({ userId }) => {
    await manageUser.unsuspend({ ...(await admin()), userId });
    return {};
  },
);

export const setUserRoleAction = runAction(
  setRoleSchema,
  async ({ userId, role }) => {
    await manageUser.setRole({ ...(await admin()), userId, role });
    return { role };
  },
);
