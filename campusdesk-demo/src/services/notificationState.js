const STORAGE_KEY_PREFIX = "campusdesk_notification_reads";

function storageKey(userId) {
  if (userId == null) {
    throw new Error("Notification read state requires an authenticated user.");
  }
  return `${STORAGE_KEY_PREFIX}:${userId}`;
}

export function notificationReadKey(notification) {
  return JSON.stringify([
    notification.id,
    notification.title,
    notification.detail || "",
  ]);
}

export function loadReadNotificationKeys(storage, userId) {
  if (userId == null) return new Set();
  const stored = storage.getItem(storageKey(userId)) || "";
  return new Set(stored.split("\n").filter(Boolean));
}

export function markNotificationRead(storage, userId, readKeys, notification) {
  const next = new Set(readKeys);
  next.add(notificationReadKey(notification));
  storage.setItem(storageKey(userId), [...next].join("\n"));
  return next;
}

export function reconcileReadNotificationKeys(storage, userId, readKeys, notifications) {
  if (userId == null || notifications.length === 0) return readKeys;
  const activeKeys = new Set(notifications.map(notificationReadKey));
  const current = new Set([...readKeys].filter((key) => activeKeys.has(key)));
  if (current.size !== readKeys.size) {
    storage.setItem(storageKey(userId), [...current].join("\n"));
  }
  return current;
}

export function getUnreadNotifications(userId, readKeys, notifications) {
  if (userId == null) return notifications;
  return notifications.filter(
    (notification) => !readKeys.has(notificationReadKey(notification))
  );
}
