const READ_IDS_STORAGE_KEY = "campusdesk_read_notification_ids_v2";

export interface NotificationItem {
  id: string;
  severity: string;
  title: string;
  detail: string;
  route: string;
}

export function loadReadNotificationIds(userId: number | string | null | undefined): Set<string> {
  if (!userId) return new Set();
  try {
    const raw = window.localStorage.getItem(`${READ_IDS_STORAGE_KEY}_${userId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function saveReadNotificationIds(
  userId: number | string | null | undefined,
  ids: Iterable<string>
): void {
  if (!userId) return;
  try {
    window.localStorage.setItem(
      `${READ_IDS_STORAGE_KEY}_${userId}`,
      JSON.stringify(Array.from(new Set(ids)))
    );
  } catch {
    // ignore storage errors
  }
}

export function countUnreadNotifications(
  notifications: NotificationItem[],
  readIds: Set<string>
): number {
  return notifications.filter((n) => !readIds.has(n.id)).length;
}

export function markNotificationRead(
  userId: number | string | null | undefined,
  currentReadIds: Set<string>,
  notificationId: string
): Set<string> {
  const next = new Set(currentReadIds);
  next.add(notificationId);
  saveReadNotificationIds(userId, next);
  return next;
}

export function markAllNotificationsRead(
  userId: number | string | null | undefined,
  notifications: NotificationItem[]
): Set<string> {
  const next = new Set(notifications.map((n) => n.id));
  saveReadNotificationIds(userId, next);
  return next;
}
