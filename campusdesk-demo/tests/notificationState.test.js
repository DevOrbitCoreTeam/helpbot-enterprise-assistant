import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getUnreadNotifications,
  loadReadNotificationKeys,
  markNotificationRead,
  notificationReadKey,
  reconcileReadNotificationKeys,
} from "../src/services/notificationState.js";

class MemoryStorage {
  values = new Map();

  getItem(key) {
    return this.values.get(key) ?? null;
  }

  setItem(key, value) {
    this.values.set(key, value);
  }
}

test("read notifications persist per user and changed alerts become unread", () => {
  const storage = new MemoryStorage();
  const feeAlert = { id: "fees", title: "Fees pending", detail: "One item" };
  const examAlert = { id: "exams", title: "Exam available", detail: "One exam" };
  const notifications = [feeAlert, examAlert];

  const readKeys = markNotificationRead(storage, 7, new Set(), feeAlert);

  assert.deepEqual(getUnreadNotifications(7, readKeys, notifications), [examAlert]);
  assert.deepEqual(loadReadNotificationKeys(storage, 7), new Set([notificationReadKey(feeAlert)]));
  assert.deepEqual(getUnreadNotifications(8, loadReadNotificationKeys(storage, 8), notifications), notifications);

  const changedFeeAlert = { ...feeAlert, detail: "Two items" };
  const reconciled = reconcileReadNotificationKeys(storage, 7, readKeys, [changedFeeAlert, examAlert]);
  assert.deepEqual(reconciled, new Set());
  assert.deepEqual(getUnreadNotifications(7, reconciled, [changedFeeAlert, examAlert]), [changedFeeAlert, examAlert]);
});
