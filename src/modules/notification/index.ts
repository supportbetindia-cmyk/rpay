// Public API of the notification module.
import { inbox } from "./composition";

export { notify } from "./infrastructure/prisma-notification";
export type { NewNotification } from "./infrastructure/prisma-notification";

export const { listNotifications, unreadCount } = inbox;
export { badgeText } from "./presentation/badge";
export { NotificationList } from "./presentation/components/notification-list";
