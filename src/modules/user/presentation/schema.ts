import { z } from "zod";
import { ROLES } from "@/core/roles";

const userId = z.string().min(1).max(64);

export const userIdSchema = z.object({ userId });

export const suspendSchema = z.object({
  userId,
  reason: z
    .string()
    .trim()
    .min(3, "At least 3 characters")
    .max(500, "At most 500 characters"),
});

export const setRoleSchema = z.object({ userId, role: z.enum(ROLES) });
