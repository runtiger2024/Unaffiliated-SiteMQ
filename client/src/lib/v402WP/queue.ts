import { getWebSession, registerWebSessionCleaner } from "@/lib/v402W0/session";
import {
  operationLookupOnly,
  validOperationLookup,
  type OperationLookup,
} from "@/lib/operationFeedback";
export const WP_QUEUE_KEY = "runpiggy_v402_wp_queue";
const TTL = 24 * 60 * 60 * 1000;
export interface QueueEntry {
  rowKey: string;
  lookup: OperationLookup;
  expiresAt: number;
}
export function loadWPQueue(accountId: number, now = Date.now()): QueueEntry[] {
  if (getWebSession().accountId !== accountId) return [];
  try {
    const raw = JSON.parse(sessionStorage.getItem(WP_QUEUE_KEY) ?? "null");
    if (!raw || raw.accountId !== accountId || !Array.isArray(raw.items))
      return [];
    return raw.items
      .filter(
        (item: QueueEntry) =>
          typeof item.rowKey === "string" &&
          /^[A-Za-z0-9_-]{1,64}$/.test(item.rowKey) &&
          validOperationLookup(item.lookup) &&
          Number.isFinite(item.expiresAt) &&
          item.expiresAt > now &&
          item.expiresAt <= now + TTL
      )
      .map((item: QueueEntry) => ({
        rowKey: item.rowKey,
        lookup: operationLookupOnly(item.lookup),
        expiresAt: item.expiresAt,
      }));
  } catch {
    return [];
  }
}
export function saveWPQueueEntry(
  accountId: number,
  rowKey: string,
  lookup: OperationLookup,
  now = Date.now()
) {
  if (
    getWebSession().accountId !== accountId ||
    !validOperationLookup(lookup) ||
    !/^[A-Za-z0-9_-]{1,64}$/.test(rowKey)
  )
    return false;
  try {
    const existing = loadWPQueue(accountId, now).filter(
      item => item.lookup.key !== lookup.key
    );
    if (existing.length >= 100) return false;
    sessionStorage.setItem(
      WP_QUEUE_KEY,
      JSON.stringify({
        accountId,
        items: [
          ...existing,
          { rowKey, lookup: operationLookupOnly(lookup), expiresAt: now + TTL },
        ],
      })
    );
    return true;
  } catch {
    return false;
  }
}
export function removeWPQueueEntry(accountId: number, key: string) {
  if (getWebSession().accountId !== accountId) return;
  try {
    sessionStorage.setItem(
      WP_QUEUE_KEY,
      JSON.stringify({
        accountId,
        items: loadWPQueue(accountId).filter(item => item.lookup.key !== key),
      })
    );
  } catch {
    /* retained lookup never means failed write */
  }
}
registerWebSessionCleaner(() => {
  try {
    sessionStorage.removeItem(WP_QUEUE_KEY);
  } catch {
    throw new Error("操作查詢紀錄未能清除。");
  }
});
