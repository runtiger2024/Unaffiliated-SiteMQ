import { z } from "zod";
import * as D from "@shared/agentRewards";
import { parseDecimal } from "./model";
export const rewardPolicyText = "到期前已取得可提領來源的待確認、可用與凍結積分保留，不自動到期或沒收。到期後不能新申請，已受理案件繼續；續訂只恢復申請資格，不重發積分。到期至續訂之間推薦不產生新推薦積分，續訂不追溯補點；既存永久只折運費來源保留且不能升級成可提領。新來源須保存真推薦綁定與核定運費事件的時間及當時有效資格證據；不按現在身份、配送或入帳時間重新分類。";
export const withdrawalLabels: Record<D.WithdrawalState, string> = { RESERVED: "已受理・積分凍結", APPROVED: "已核准・等待人工匯款", RETURNED: "已退回", HOLD: "暫停・待人工核對", UNKNOWN: "匯款結果未知・不得重付", PAID: "已確認支付" };
export const balanceLabels: Record<keyof D.RewardBalances, string> = { pendingPointQty: "待確認", availablePointQty: "可用於運費", withdrawablePointQty: "具可提領來源的可用積分", consumeOnlyPointQty: "永久只折運費", reservedPointQty: "案件凍結", consumedPointQty: "已折抵", paidPointQty: "已提領", reversedPointQty: "已沖銷", recoveryDuePointQty: "退款待追回" };
export function canApply(status: D.RewardStatusDTO | null | undefined, text: string) {
  const qty = parseDecimal(text, 0);
  return !!status && status.state === "READY" && !!status.balances && status.canWithdraw === true && !!status.activePeriod && Number.isFinite(Date.parse(status.checkedAt)) && Date.parse(status.checkedAt) >= Date.parse(status.activePeriod.startAt) && Date.parse(status.checkedAt) < Date.parse(status.activePeriod.endAt) && qty !== null && qty >= status.minimumPointQty && qty <= status.balances.withdrawablePointQty;
}
export function withdrawalInput(status: D.RewardStatusDTO | null | undefined, text: string, operationKey: string) {
  if (!canApply(status, text)) throw new Error("積分須為整數且達伺服器門檻；有效訂閱、來源餘額與本人身分、銀行及稅務均須確認。沒有送出申請。");
  return D.withdrawalApplyInput.parse({ operationKey, pointQty: parseDecimal(text, 0) });
}
export function taipeiPeriod(at = new Date()) { const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric" }).formatToParts(at); return { year: Number(parts.find(p => p.type === "year")!.value), month: Number(parts.find(p => p.type === "month")!.value) }; }
export type RewardSavedOperation = { kind: D.RewardOperationKind; input: Record<string, unknown> & { operationKey: string } };
const inputSchemas = { WITHDRAW: D.withdrawalApplyInput, PREFERENCE: D.leaderboardPreferenceInput, CONFIG: D.rewardConfigInput, REVIEW: D.withdrawalReviewInput, BATCH: D.withdrawalBatchInput, BANK_RESULT: D.withdrawalResultInput, PAYMENT: D.rewardEventInput, RELEASE: D.rewardReleaseInput, REFUND: D.rewardEventInput, CONSUME: D.rewardConsumeInput };
export function validateRewardOperation(value: unknown): RewardSavedOperation {
  const base = z.object({ kind: D.rewardReceiptInput.shape.kind, input: z.unknown() }).parse(value);
  return { kind: base.kind, input: inputSchemas[base.kind].parse(base.input) };
}
const safe = D.rewardInt;
const caseSchema = z.object({ id: z.string().min(1), revision: safe, pointQty: safe.min(1), grossMoneyCents: safe, withholdingMoneyCents: safe, otherDeductionMoneyCents: safe, netMoneyCents: safe, bankAccountMask: z.string(), status: z.enum(["RESERVED", "APPROVED", "RETURNED", "HOLD", "UNKNOWN", "PAID"]), reason: z.string().nullable(), createdAt: z.string().datetime(), reviewedAt: z.string().datetime().nullable(), bankReference: z.string().nullable(), batchId: z.string().nullable() });
export function rewardResultMatches(op: RewardSavedOperation, result: unknown): boolean {
  if (op.kind === "WITHDRAW" || op.kind === "REVIEW" || op.kind === "BANK_RESULT") {
    const c = caseSchema.safeParse(result); if (!c.success) return false;
    if (op.kind === "WITHDRAW") return c.data.status === "RESERVED" && c.data.pointQty === op.input.pointQty && c.data.revision === 0;
    return c.data.id === op.input.caseId && c.data.revision === Number(op.input.expectedRevision) + 1 && (op.kind === "BANK_RESULT" || c.data.status === (op.input.decision === "APPROVE" ? "APPROVED" : "RETURNED"));
  }
  if (op.kind === "PREFERENCE") { const p = z.object({ optedIn: z.boolean(), nickname: z.string() }).safeParse(result); return p.success && p.data.optedIn === op.input.optedIn && (op.input.nickname === undefined || p.data.nickname === op.input.nickname); }
  if (op.kind === "CONFIG") { const c = D.rewardConfigSchema.safeParse(result); return c.success && c.data.revision === Number(op.input.expectedRevision) + 1 && Object.entries(op.input.config as object).every(([k,v]) => c.data[k as keyof D.RewardConfig] === v); }
  if (op.kind === "BATCH") { const b = z.object({ batchId: z.string().min(1), caseIds: z.array(z.string()), format: z.literal("RECONCILIATION_CSV_ONLY"), csv: z.string(), executableBankFile: z.literal(false) }).safeParse(result); return b.success && JSON.stringify(b.data.caseIds) === JSON.stringify(op.input.caseIds); }
  return false; // No UI for trusted event posting or checkout consumption.
}
export interface RewardJournal { read(): RewardSavedOperation | null; write(op: RewardSavedOperation): void; clear(): void }
export interface RewardOperationState { phase: "draft" | "pending" | "unknown" | "confirmed" | "failed"; operation: RewardSavedOperation | null; result: unknown; message: string }
export const emptyRewardOperation = (): RewardOperationState => ({ phase: "draft", operation: null, result: null, message: "" });
const unknownText = "原操作結果待確認，只查原收據，不換識別、不重送、不再次匯款。";
export class RewardOperationController {
  state = emptyRewardOperation(); private alive = true;
  constructor(private journal: RewardJournal, private changed: (s: RewardOperationState) => void = () => {}) { const op = journal.read(); if (op) this.state = { phase: "unknown", operation: validateRewardOperation(op), result: null, message: unknownText }; }
  get locked() { return !this.alive || ["pending", "unknown"].includes(this.state.phase); }
  activate() { this.alive = true; }
  deactivate() { this.alive = false; }
  private update(s: RewardOperationState) { if (!this.alive) return; this.state = s; this.changed(s); }
  private confirm(op: RewardSavedOperation, value: unknown) { const r = z.object({ state: z.literal("CONFIRMED"), operationKey: z.string(), result: z.unknown() }).safeParse(value); if (!r.success || r.data.operationKey !== op.input.operationKey || !rewardResultMatches(op,r.data.result)) { this.update({ phase: "unknown", operation: op, result: null, message: unknownText }); return false; } this.journal.clear(); this.update({ phase: "confirmed", operation: op, result: r.data.result, message: "原操作已確認保存；請重新讀取最新狀態。核准或匯出不等於已支付。" }); return true; }
  async send(raw: RewardSavedOperation, send: () => Promise<unknown>) { if (this.locked) return false; const op = validateRewardOperation(raw); const original = this.journal.read(); if (original) { this.update({ phase: "unknown", operation: validateRewardOperation(original), result: null, message: unknownText }); return false; } this.journal.write(op); this.update({ phase: "pending", operation: op, result: null, message: "正在確認，請勿重複送出。" }); try { const r = await send(); if (!this.alive) return false; return this.confirm(op,r); } catch (e) { if (!this.alive) return false; const code = (e as { data?: { code?: string } })?.data?.code; if (code && ["BAD_REQUEST", "FORBIDDEN", "UNAUTHORIZED", "CONFLICT", "PRECONDITION_FAILED", "NOT_FOUND"].includes(code)) { this.journal.clear(); this.update({ phase: "failed", operation: op, result: null, message: "伺服器已明確拒絕，沒有完成變更；請重新讀取並核對前置條件。" }); } else this.update({ phase: "unknown", operation: op, result: null, message: unknownText }); return false; } }
  async recover(read: (i: { operationKey: string; kind: D.RewardOperationKind }) => Promise<unknown>) { if (!this.alive || this.state.phase !== "unknown" || !this.state.operation) return false; const op = this.state.operation; this.update({ ...this.state, phase: "pending" }); try { const r = await read({ kind: op.kind, operationKey: op.input.operationKey }); if (!this.alive) return false; return this.confirm(op,r); } catch { this.update({ phase: "unknown", operation: op, result: null, message: unknownText }); return false; } }
}
