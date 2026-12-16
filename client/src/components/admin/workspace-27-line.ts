export type BroadcastTarget = {
  targetType: string;
  targetFilter?: { level?: string; userIds?: string | number[] } | null;
};
export type LinkedLineUser = {
  id: number;
  level?: string | null;
  lineUserId?: string | null;
};
export type BroadcastResult = {
  state: "sent" | "unknown";
  sentCount?: number;
  failedCount?: number;
  message?: string;
};
export const LEGACY_LINE_LEVELS = ["NORMAL", "VIP", "SVIP"] as const;

export function estimateLineRecipients(
  target: BroadcastTarget,
  users: readonly LinkedLineUser[] | undefined,
  unavailable = false
): number | null {
  if (unavailable || !Array.isArray(users)) return null;
  const linked = users.filter(user => !!user.lineUserId);
  if (target.targetType === "all") return linked.length;
  if (target.targetType === "level") {
    if (!target.targetFilter?.level) return null;
    return linked.filter(user => user.level === target.targetFilter?.level)
      .length;
  }
  if (target.targetType === "specific") {
    const value = target.targetFilter?.userIds;
    const ids = (
      Array.isArray(value)
        ? value
        : String(value ?? "")
            .split(",")
            .map(Number)
    ).filter(id => Number.isInteger(id) && id > 0);
    if (!ids.length) return null;
    return linked.filter(user => ids.includes(user.id)).length;
  }
  return null;
}

export function lineTargetLabel(target: BroadcastTarget): string {
  if (target.targetType === "all") return "全部已綁定 LINE 會員";
  if (target.targetType === "level")
    return `等級 ${target.targetFilter?.level || "待確認"} 會員`;
  if (target.targetType === "specific") return "指定會員（原紀錄）";
  return `對象待確認（${target.targetType}）`;
}

export function linePreviewImage(
  url: string | null | undefined
): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return ["https:", "http:"].includes(parsed.protocol)
      ? parsed.href
      : undefined;
  } catch {
    return undefined;
  }
}

export function linePendingStorageKey(accountId: number): string {
  return `admin-line-broadcast-pending:${accountId}`;
}
export function readLinePending(value: string | null): Record<number, true> {
  if (!value) return {};
  try {
    const ids: unknown = JSON.parse(value);
    if (!Array.isArray(ids)) return {};
    return Object.fromEntries(
      ids.filter(id => Number.isSafeInteger(id) && id > 0).map(id => [id, true])
    );
  } catch {
    return {};
  }
}
export function encodeLinePending(pending: Record<number, true>): string {
  return JSON.stringify(
    Object.keys(pending)
      .map(Number)
      .filter(id => Number.isSafeInteger(id) && id > 0)
  );
}

export function originalLineResult(record: {
  status: string;
  sentCount?: number | null;
  failedCount?: number | null;
}): BroadcastResult | null {
  if (record.status !== "sent") return null;
  return {
    state: "sent",
    sentCount: record.sentCount ?? undefined,
    failedCount: record.failedCount ?? undefined,
  };
}
