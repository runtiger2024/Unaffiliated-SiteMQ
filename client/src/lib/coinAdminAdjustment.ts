export const COIN_ADJUST_MAX = 9_000_000_000_000;
export const coinAdjustmentStorageKey = (actorId: number) =>
  `runpiggy_coin_manual_adjust_v1_${actorId}`;
export type AdjustmentMember = {
  id: number;
  memberNo: string | null;
  name: string | null;
};
export type AdjustmentPayload = {
  requestId: string;
  userId: number;
  deltaCoins: number;
  expectedBalanceCoins: number;
  note: string;
};
export type PendingAdjustment = {
  version: 1;
  actor: AdjustmentMember;
  user: AdjustmentMember;
  unit: "COIN_V1";
  payload: AdjustmentPayload;
};
export type AdjustmentReceipt = {
  state: "CONFIRMED";
  receiptId: string;
  userId: number;
  deltaCoins: number;
  balanceBeforeCoins: number;
  balanceCoins: number;
  ledgerId: string;
  unit: "COIN_V1";
  note: string;
  operatorId: number;
  operatorMemberNo: string | null;
  operatorName: string | null;
};
export type AdjustmentAccount = {
  user: AdjustmentMember;
  balanceCoins: number;
  unit: "COIN_V1";
  items: Array<{
    id: string;
    deltaCoins: number;
    balanceCoins: number;
    kind: string;
    createdAt: string;
    metadata: Record<string, unknown>;
  }>;
  page: number;
  pageSize: number;
  total: number;
};
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const exactKeys = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const nullableText = (v: unknown) => v === null || typeof v === "string";
export const validCoinBalance = (v: unknown): v is number =>
  typeof v === "number" &&
  Number.isSafeInteger(v) &&
  v >= 0 &&
  v <= COIN_ADJUST_MAX;
export function validAdjustmentMember(v: unknown): v is AdjustmentMember {
  return (
    object(v) &&
    Number.isSafeInteger(v.id) &&
    (v.id as number) > 0 &&
    (v.id as number) <= 2_147_483_647 &&
    nullableText(v.memberNo) &&
    nullableText(v.name)
  );
}
export function adjustmentDraft(
  amount: string,
  direction: "plus" | "minus",
  note: string,
  balance: number
) {
  if (!/^[1-9]\d*$/.test(amount)) throw Error("幣數須為正整數，不可為零或小數");
  const n = Number(amount);
  if (!Number.isSafeInteger(n) || n > COIN_ADJUST_MAX)
    throw Error("幣數超出安全範圍");
  const text = note.trim();
  if (!text || text.length > 1000)
    throw Error("調整備註必填，須為 1 至 1000 字");
  if (!validCoinBalance(balance)) throw Error("餘額尚未可信確認，不得視為零");
  const deltaCoins = direction === "minus" ? -n : n;
  const balanceCoins = balance + deltaCoins;
  if (!validCoinBalance(balanceCoins))
    throw Error("扣減後不可為負數，且餘額不得超出安全範圍");
  return {
    deltaCoins,
    expectedBalanceCoins: balance,
    balanceCoins,
    note: text,
  };
}
export function parsePendingAdjustment(
  raw: string,
  actorId: number
): PendingAdjustment {
  const p: unknown = JSON.parse(raw);
  if (
    !object(p) ||
    !exactKeys(p, ["version", "actor", "user", "unit", "payload"]) ||
    p.version !== 1 ||
    p.unit !== "COIN_V1" ||
    !validAdjustmentMember(p.actor) ||
    p.actor.id !== actorId ||
    !validAdjustmentMember(p.user) ||
    !object(p.payload) ||
    !exactKeys(p.payload, [
      "requestId",
      "userId",
      "deltaCoins",
      "expectedBalanceCoins",
      "note",
    ])
  )
    throw Error("操作紀錄資料無法確認，請勿重複送出");
  const v = p.payload;
  if (
    typeof v.requestId !== "string" ||
    !/^[A-Za-z0-9_:./-]{8,128}$/.test(v.requestId) ||
    v.userId !== p.user.id ||
    typeof v.deltaCoins !== "number" ||
    !Number.isSafeInteger(v.deltaCoins) ||
    !v.deltaCoins ||
    Math.abs(v.deltaCoins) > COIN_ADJUST_MAX ||
    !validCoinBalance(v.expectedBalanceCoins) ||
    !validCoinBalance(v.expectedBalanceCoins + v.deltaCoins) ||
    typeof v.note !== "string" ||
    !v.note ||
    v.note !== v.note.trim() ||
    v.note.length > 1000
  )
    throw Error("原操作內容無法確認，請勿重複送出");
  return p as unknown as PendingAdjustment;
}
const uuid = (v: unknown) =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function validAdjustmentReceipt(
  r: unknown,
  p: PendingAdjustment
): r is AdjustmentReceipt {
  if (!object(r)) return false;
  const v = p.payload;
  return (
    r.state === "CONFIRMED" &&
    uuid(r.receiptId) &&
    uuid(r.ledgerId) &&
    r.unit === p.unit &&
    r.userId === v.userId &&
    r.deltaCoins === v.deltaCoins &&
    r.note === v.note &&
    r.operatorId === p.actor.id &&
    r.operatorMemberNo === p.actor.memberNo &&
    r.operatorName === p.actor.name &&
    r.balanceBeforeCoins === v.expectedBalanceCoins &&
    validCoinBalance(r.balanceCoins) &&
    r.balanceCoins === v.expectedBalanceCoins + v.deltaCoins &&
    (!Object.hasOwn(r, "requestId") || r.requestId === v.requestId) &&
    (!Object.hasOwn(r, "operation") || r.operation === "adminAdjust")
  );
}
export function validAdjustmentAccount(
  v: unknown,
  userId: number,
  page: number,
  pageSize: number
): v is AdjustmentAccount {
  return (
    object(v) &&
    validAdjustmentMember(v.user) &&
    v.user.id === userId &&
    v.unit === "COIN_V1" &&
    validCoinBalance(v.balanceCoins) &&
    Array.isArray(v.items) &&
    v.items.length <= pageSize &&
    v.items.every(
      row =>
        object(row) &&
        typeof row.id === "string" &&
        !!row.id &&
        typeof row.deltaCoins === "number" &&
        Number.isSafeInteger(row.deltaCoins) &&
        Math.abs(row.deltaCoins) <= COIN_ADJUST_MAX &&
        validCoinBalance(row.balanceCoins) &&
        typeof row.kind === "string" &&
        typeof row.createdAt === "string" &&
        Number.isFinite(Date.parse(row.createdAt)) &&
        object(row.metadata)
    ) &&
    v.page === page &&
    v.pageSize === pageSize &&
    Number.isSafeInteger(v.total) &&
    (v.total as number) >= v.items.length
  );
}
/** Only the router's structured Zod input rejection proves the mutation was never invoked.
 * Financial errors, generic BAD_REQUEST, timeout, HTTP/transport and UNKNOWN never release a lock. */
export function definiteAdjustmentInputRejection(e: unknown) {
  if (
    !object(e) ||
    !object(e.data) ||
    e.data.code !== "BAD_REQUEST" ||
    typeof e.message !== "string"
  )
    return false;
  // The existing formatter does not expose zodError. tRPC serializes input ZodError.issues in message.
  const allowed: Record<string, string[]> = {
    requestId: ["操作識別碼不正確"],
    userId: ["請選擇有效會員"],
    deltaCoins: ["調整額須為非零整數", "調整額超出可用範圍", "調整額不得為零"],
    expectedBalanceCoins: ["預期餘額須為非負整數", "預期餘額超出可用範圍"],
    note: ["請填寫調整備註", "調整備註不得超過1000字"],
  };
  try {
    const issues: unknown = JSON.parse(e.message);
    return (
      Array.isArray(issues) &&
      issues.length > 0 &&
      issues.every(
        issue =>
          object(issue) &&
          Array.isArray(issue.path) &&
          issue.path.length === 1 &&
          typeof issue.path[0] === "string" &&
          typeof issue.message === "string" &&
          allowed[issue.path[0]]?.includes(issue.message) &&
          [
            "invalid_type",
            "too_small",
            "too_big",
            "invalid_format",
            "custom",
          ].includes(String(issue.code))
      )
    );
  } catch {
    return false;
  }
}
/** These exact adminAdjust branches throw inside the same transaction before any committed posting.
 * No generic conflict, payload mismatch or transport error is safe to release. */
export function definiteAdjustmentRollback(e: unknown) {
  if (!object(e) || !object(e.data) || typeof e.message !== "string")
    return false;
  return (
    (e.data.code === "CONFLICT" &&
      e.message === "會員餘額已變更，請重新查詢後再調整") ||
    (e.data.code === "BAD_REQUEST" &&
      ["扣減後餘額不得為負數", "調整後餘額超出可用範圍"].includes(e.message)) ||
    (e.data.code === "NOT_FOUND" && e.message === "會員不存在或已停用")
  );
}
export const adjustmentMemberLabel = (u: AdjustmentMember) =>
  `${u.memberNo ?? "未設會員編號"} · ${u.name ?? "未設姓名"} (#${u.id})`;
