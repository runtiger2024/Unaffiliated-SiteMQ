/** Admin-only editing helpers. No reward calculation, defaults, DB or provider I/O. */
export const ADMIN_REFERRAL_POINT_FIELDS = [
  "referrerPoints", "refereePoints", "pointsPerShipment",
  "maxMonthlyReferralPoints", "monthlyMaxPoints",
] as const;
type PointField = typeof ADMIN_REFERRAL_POINT_FIELDS[number];
export type AdminMemberSettingsDraft = Record<PointField, string> & {
  memberNoPrefix: string;
  memberNoStart: string;
  defaultLevel: string;
  enableReferral: boolean;
};

function objectSetting(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return null; }
  }
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}
const text = (value: unknown): string => typeof value === "string" || typeof value === "number" ? String(value) : "";

export function readAdminMemberSettings(value: unknown): {
  stored: Record<string, unknown> | null;
  draft: AdminMemberSettingsDraft;
} {
  const stored = objectSetting(value);
  const row = stored ?? {};
  return {
    stored,
    draft: {
      memberNoPrefix: text(row.memberNoPrefix), memberNoStart: text(row.memberNoStart),
      defaultLevel: text(row.defaultLevel), enableReferral: row.enableReferral === true,
      referrerPoints: text(row.referrerPoints), refereePoints: text(row.refereePoints),
      pointsPerShipment: text(row.pointsPerShipment),
      maxMonthlyReferralPoints: text(row.maxMonthlyReferralPoints),
      monthlyMaxPoints: text(row.monthlyMaxPoints),
    },
  };
}

export function adminReferralInteger(value: unknown, field: string): number {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value))) {
    throw new Error(`${field} 必須是非負整數，不能留空或使用小數。`);
  }
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`${field} 必須是安全範圍內的非負整數。`);
  return n;
}

/** Validate changed fields at the admin API too. Untouched historic values are
 * retained, so a bad old reward can never prevent an explicit OFF operation.
 * Newly enabling validates every configured point field, without supplying any.
 * This is NOT approval to enable legacy non-atomic referral finance. */
export function validateAdminMemberSettings(value: unknown, existing: unknown): Record<string, unknown> {
  const incoming = objectSetting(value);
  const current = objectSetting(existing) ?? {};
  if (!incoming) throw new Error("會員設定必須是有效物件，請重新讀取設定。");
  if (Object.hasOwn(incoming, "enableReferral") && typeof incoming.enableReferral !== "boolean") {
    throw new Error("enableReferral 必須是布林值；不能以文字或數字啟用。");
  }
  const result = { ...current, ...incoming };
  const newlyEnabling = result.enableReferral === true && current.enableReferral !== true;
  for (const field of ADMIN_REFERRAL_POINT_FIELDS) {
    const changed = Object.hasOwn(incoming, field) && !Object.is(incoming[field], current[field]);
    if ((changed || newlyEnabling) && Object.hasOwn(result, field)) adminReferralInteger(result[field], field);
  }
  return result;
}

/** No automatic creation, cap aliasing, legacy normalization or deletion. */
export function buildAdminMemberSettings(stored: Record<string, unknown> | null, draft: AdminMemberSettingsDraft): Record<string, unknown> {
  if (!stored) throw new Error("尚未取得有效會員設定，禁止以本地預設值儲存。請重新讀取。");
  const next: Record<string, unknown> = { ...stored, enableReferral: draft.enableReferral };
  if (draft.defaultLevel !== text(stored.defaultLevel)) next.defaultLevel = draft.defaultLevel;
  for (const field of ADMIN_REFERRAL_POINT_FIELDS) {
    if (draft[field] !== text(stored[field])) next[field] = adminReferralInteger(draft[field], field);
  }
  return validateAdminMemberSettings(next, stored);
}
