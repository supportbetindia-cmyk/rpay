// Wires the inbox to the app database. Kept apart from index.ts because presentation/actions.ts
// needs it and index.ts re-exports the components (no import cycle).
import { db } from "@/lib/db";
import { makeNotificationInbox } from "./infrastructure/prisma-notification-inbox";

export const inbox = makeNotificationInbox(db);
