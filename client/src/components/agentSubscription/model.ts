import { z } from "zod";
import { agentConfigSchema, agentPlanCodes, planMonths, createAgentPurchaseInput, submitAgentProofInput, reviewAgentPurchaseInput,
  adminSaveAgentConfigInput, type AgentConfig, type AgentConfigVersion, type AgentAdminConfigDTO, type AgentPlanCode,
  type AgentPlansDTO, type AgentPurchase, type AgentCapabilities, type AgentOperationReceiptDTO,
  type AgentPurchaseInput, type AgentProofInput, type AgentReviewInput, type AgentConfigInput } from "@shared/agentSubscription";

import type { CurrentAgentProof } from "@shared/agentSubscription";
export const planLabels: Record<AgentPlanCode, string> = { MONTHLY: "月繳方案", QUARTERLY: "季繳方案", YEARLY: "年繳方案" };
export const purchaseLabels: Record<AgentPurchase["status"], string> = {
  AWAITING_PROOF: "等待轉帳憑證", SUBMITTED: "憑證已送出・等待人工審核", APPROVED: "已核准", REJECTED: "已退回・請補件",
};
export function moneyText(cents: number | null | undefined): string {
  if (cents == null || !Number.isSafeInteger(cents) || cents < 0) return "待確認";
  const digits = String(cents).padStart(3, "0");
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `NT$${whole}${digits.endsWith("00") ? "" : `.${digits.slice(-2)}`}`;
}
export function pointsText(value: number | null | undefined): string {
  return value != null && Number.isSafeInteger(value) && value >= 0 ? `${value.toLocaleString("zh-TW")} 點` : "待確認";
}
export function dateText(value: string | null | undefined): string {
  if (!value || !Number.isFinite(Date.parse(value))) return "待確認";
  return new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}
/** Decimal text -> integer minor units with no binary-float rounding. */
export function parseDecimal(value: string, scale = 2): number | null {
  const match = value.trim().match(/^(\d+)(?:\.(\d+))?$/);
  if (!match || (match[2]?.length ?? 0) > scale) return null;
  const integer = BigInt(match[1] + (match[2] ?? "").padEnd(scale, "0"));
  return integer <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(integer) : null;
}
export function decimalText(value: number, scale = 2): string {
  const text = String(value).padStart(scale + 1, "0");
  return scale ? `${text.slice(0, -scale)}.${text.slice(-scale)}` : text;
}
export function canManage(role: string | null | undefined): boolean { return role === "admin"; }
export function canBuy(plans: AgentPlansDTO | null | undefined, code: AgentPlanCode, accepted: boolean): boolean {
  const plan = plans?.plans.find(p => p.code === code);
  return !!accepted && plans?.currency === "TWD" && plans.capabilities.canPurchase === true &&
    Number.isSafeInteger(plans.configRevision) && plans.configRevision >= 0 && !!plans.termsVersion.trim() && !!plans.termsText.trim() &&
    !!plan && code === "YEARLY" && plan.months === 12 && plan.moneyCents === 360000;
}
export function annualPlans(plans: AgentPlansDTO | null | undefined) { return plans?.plans.filter(p => p.code === "YEARLY" && p.months === 12 && p.moneyCents === 360000) ?? []; }
export function canUseRenewalPoints(plans: AgentPlansDTO | null | undefined) {
  const r = plans?.renewal;
  return canBuy(plans, "YEARLY", true) && r?.isRenewal === true && r.canUsePoints === true && r.requiredPoints === 3600 && r.availablePoints != null && Number.isSafeInteger(r.availablePoints) && r.availablePoints >= 3600;
}
export const memberPointsNotice = "普通、活動與星星老闆回饋統一查看會員積分，來源分帳；運費折抵上限仍為 20%。新續年僅可用合規星星回饋全額 3,600 點，不足則全額轉帳 NT$3,600，不部分折抵。凍結、提現中與已用積分不能重複使用；普通、活動與歷史點不因此變成可提現，到期不沒收積分。";
export function purchaseInput(plans: AgentPlansDTO, code: AgentPlanCode, accepted: boolean, operationKey: string, paymentMethod: "BANK_TRANSFER" | "POINTS" = "BANK_TRANSFER"): AgentPurchaseInput {
  if (!canBuy(plans, code, accepted)) throw new Error("方案尚未開放或尚未同意條款，沒有送出訂單。");
  if (paymentMethod === "POINTS" && !canUseRenewalPoints(plans)) throw new Error("首次或積分不足／待確認不能用積分；請全額轉帳 NT$3,600，不部分折抵。");
  return createAgentPurchaseInput.parse({ operationKey, expectedRevision: plans.configRevision, planCode: code,
    expectedMoneyCents: plans.plans.find(p => p.code === code)!.moneyCents, acceptedTermsVersion: plans.termsVersion, paymentMethod });
}
export function canProvideProof(purchase: AgentPurchase, caps: AgentCapabilities | null | undefined): boolean {
  return purchase.payment?.method !== "POINTS" && caps?.canSubmitProof === true && ["AWAITING_PROOF", "REJECTED"].includes(purchase.status);
}
export function isPaymentImageURL(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try { const u = new URL(value); return u.protocol === "https:" && u.hostname === "res.cloudinary.com" && !u.port && !u.username && !u.password && /^\/[^/]+\/image\/upload\/.+/.test(u.pathname); } catch { return false; }
}
export function proofInput(p: AgentPurchase, caps: AgentCapabilities, url: string, operationKey: string): AgentProofInput {
  if (!canProvideProof(p, caps) || !isPaymentImageURL(url)) throw new Error("請先由系統上傳真實的轉帳憑證；此訂單目前可能不允許補件。");
  return submitAgentProofInput.parse({ operationKey, purchaseId: p.id, expectedRevision: p.revision, proofRef: { kind: "PAYMENT_IMAGE", url } });
}
/** Only the separately fetched immutable current event is review evidence. */
export function currentProof(p: AgentPurchase, value?: CurrentAgentProof | null): { eventId: number; url: string } | null {
  return p.payment?.method !== "POINTS" && value && p.status === "SUBMITTED" && value.purchaseId === p.id && value.ownerId === p.userId &&
    value.purchaseRevision === p.revision && value.proofEventId === p.proofEventId && value.submittedAt === p.submittedAt &&
    value.proofRef.kind === "PAYMENT_IMAGE" && isPaymentImageURL(value.proofRef.url)
    ? { eventId: value.proofEventId, url: value.proofRef.url } : null;
}
export function stageDeclared(dto: AgentAdminConfigDTO | null | undefined): boolean {
  return dto?.stage.subscriptionsEnabled === true && dto.stage.financialStageApproved === true && dto.stage.schemaDeclaredVersion === 1;
}
export function currentPointsApplication(p: AgentPurchase): boolean {
  return p.payment?.method === "POINTS" && p.payment.points === 3600 && p.payment.status === "RESERVED" && p.snapshot.planCode === "YEARLY" && p.snapshot.months === 12 && p.snapshot.moneyCents === 360000 && Number.isSafeInteger(p.id) && p.id > 0 && Number.isSafeInteger(p.revision) && p.revision >= 0 && p.proofEventId !== null && Number.isSafeInteger(p.proofEventId) && p.proofEventId > 0 && !!p.submittedAt && Number.isFinite(Date.parse(p.submittedAt));
}
export function canReview(p: AgentPurchase, dto: AgentAdminConfigDTO | null | undefined, role: string | null | undefined, proof?: CurrentAgentProof | null): boolean {
  return canManage(role) && stageDeclared(dto) && p.status === "SUBMITTED" && !p.period && (p.payment?.method === "POINTS" ? currentPointsApplication(p) : !!currentProof(p, proof));
}
export function reviewInput(p: AgentPurchase, dto: AgentAdminConfigDTO, role: string, decision: "APPROVE" | "REJECT",
  form: { received: string; bankReference: string; reason: string; proofChecked: boolean; bankChecked: boolean }, operationKey: string, proof?: CurrentAgentProof | null): AgentReviewInput {
  const points = p.payment?.method === "POINTS";
  if (!canReview(p, dto, role, proof) || !form.proofChecked) throw new Error("請先讀取並核對本次申請事件或原付款憑證；尚未開放或沒有管理權限時不能審核。");
  const received = parseDecimal(form.received);
  if (!points && decision === "APPROVE" && (!form.bankChecked || received !== p.snapshot.moneyCents)) throw new Error("核准前請獨立確認銀行全額入帳，金額必須等於此訂單應收金額。");
  return reviewAgentPurchaseInput.parse({ operationKey, purchaseId: p.id, expectedRevision: p.revision, expectedProofEventId: p.proofEventId,
    paymentMethod: points ? "POINTS" : "BANK_TRANSFER", decision, ...(decision === "APPROVE" ? points ? {} : { receivedMoneyCents: received, bankReference: form.bankReference.trim() } : { customerReason: form.reason.trim() }) });
}
export interface ConfigDraft { enabled: boolean; plans: Record<AgentPlanCode, { enabled: boolean; price: string }>;
  minimumPoints: string; commissionPercent: string; settlementPolicy: AgentConfig["settlementPolicy"];
  cashEligibilityPolicy: AgentConfig["cashEligibilityPolicy"]; termsVersion: string; termsText: string }
export function configDraft(v: AgentConfigVersion): ConfigDraft {
  const c = v.config;
  return { ...c, plans: Object.fromEntries(agentPlanCodes.map(code => [code, { enabled: c.plans[code].enabled,
    price: c.plans[code].moneyCents == null ? "" : decimalText(c.plans[code].moneyCents) }])) as ConfigDraft["plans"],
    minimumPoints: String(c.minimumPoints), commissionPercent: decimalText(c.commissionBps), settlementPolicy: "B_ELIGIBLE_SOURCES" };
}
export function configInput(dto: AgentAdminConfigDTO, draft: ConfigDraft, role: string, operationKey: string): AgentConfigInput {
  if (!canManage(role)) throw new Error("此帳號沒有訂閱管理權限。");
  if (draft.settlementPolicy !== "B_ELIGIBLE_SOURCES") throw new Error("來源政策已確認採 B，不能改為全部來源或未決政策。");
  if (draft.enabled && !stageDeclared(dto)) throw new Error("資格開關尚未核准開放；可先關閉總開關並保存方案草稿。");
  const plans = Object.fromEntries(agentPlanCodes.map(code => {
    const p = draft.plans[code], price = p.price.trim() === "" ? null : parseDecimal(p.price);
    if (p.price.trim() && price == null) throw new Error(`${planLabels[code]}請填最多兩位小數的正確新臺幣價格。`);
    return [code, { enabled: p.enabled, moneyCents: price }];
  }));
  const config = agentConfigSchema.parse({ enabled: draft.enabled, plans, minimumPoints: parseDecimal(draft.minimumPoints, 0),
    commissionBps: parseDecimal(draft.commissionPercent), settlementPolicy: draft.settlementPolicy, cashEligibilityPolicy: draft.cashEligibilityPolicy,
    termsVersion: draft.termsVersion, termsText: draft.termsText });
  const c = dto.config;
  const changed = ["plans", "minimumPoints", "commissionBps", "settlementPolicy", "cashEligibilityPolicy", "termsText"].some(key =>
    JSON.stringify(config[key as keyof AgentConfig]) !== JSON.stringify(c[key as keyof AgentConfig]));
  if (changed && config.termsVersion === c.termsVersion) throw new Error("價格、條款或回饋規則已變更，請填寫新的條款版本後保存。");
  return adminSaveAgentConfigInput.parse({ operationKey, expectedRevision: dto.revision, config });
}

export type OperationKind = "CONFIG" | "PURCHASE" | "PROOF" | "REVIEW";
export type OperationPayload = AgentConfigInput | AgentPurchaseInput | AgentProofInput | AgentReviewInput;
export interface SavedOperation { kind: OperationKind; input: OperationPayload }
export type OperationState = { phase: "draft" } | { phase: "pending" | "unknown" | "failed"; operation: SavedOperation; message: string } |
  { phase: "confirmed"; operation: SavedOperation; result: AgentConfigVersion | AgentPurchase; message: string };
export interface OperationJournal { read(): SavedOperation | null; write(operation: SavedOperation): void; clear(): void }
const periodSchema = z.object({ purchaseId: z.number().int().positive(), startAt: z.string().datetime(), endAt: z.string().datetime() });
const purchaseSchema = z.object({ id: z.number().int().positive(), userId: z.number().int().positive(), revision: z.number().int().nonnegative(),
  status: z.enum(["AWAITING_PROOF", "SUBMITTED", "APPROVED", "REJECTED"]), snapshot: z.object({ planCode: z.enum(agentPlanCodes),
    months: z.union([z.literal(1), z.literal(3), z.literal(12)]), moneyCents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    currency: z.literal("TWD"), configRevision: z.number().int().nonnegative(), termsVersion: z.string().min(1), termsText: z.string().min(1),
    minimumPoints: z.number().int().positive(), commissionBps: z.number().int().min(0).max(10000),
    settlementPolicy: z.enum(["UNDECIDED", "A_ALL_AVAILABLE", "B_ELIGIBLE_SOURCES"]), cashEligibilityPolicy: z.enum(["NOT_READY", "VERIFIED_IDENTITY_AND_OWN_BANK"]) }),
  createdAt: z.string().datetime(), submittedAt: z.string().datetime().nullable(), reviewedAt: z.string().datetime().nullable(),
  proofEventId: z.number().int().positive().nullable(), customerReason: z.string().nullable(), period: periodSchema.nullable(),
  payment: z.object({ method: z.enum(["BANK_TRANSFER", "POINTS"]), points: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), status: z.enum(["RESERVED", "CONSUMED", "RELEASED", "NONE"]) }).optional() });
export function validatedOperation(value: unknown): SavedOperation | null {
  const base = z.object({ kind: z.enum(["CONFIG", "PURCHASE", "PROOF", "REVIEW"]), input: z.unknown() }).safeParse(value);
  if (!base.success) return null;
  const schemas = { CONFIG: adminSaveAgentConfigInput, PURCHASE: createAgentPurchaseInput, PROOF: submitAgentProofInput, REVIEW: reviewAgentPurchaseInput };
  const input = schemas[base.data.kind].safeParse(base.data.input);
  return input.success ? { kind: base.data.kind, input: input.data } : null;
}
function resultFor(operation: SavedOperation, value: unknown): AgentConfigVersion | AgentPurchase | null {
  if (operation.kind === "CONFIG") {
    const result = z.object({ revision: z.number().int().nonnegative(), config: agentConfigSchema }).safeParse(value);
    const input = operation.input as AgentConfigInput;
    return result.success && result.data.revision === input.expectedRevision + 1 && JSON.stringify(result.data.config) === JSON.stringify(input.config) ? result.data : null;
  }
  const result = purchaseSchema.safeParse(value);
  if (!result.success) return null;
  const p = result.data;
  if (operation.kind === "PURCHASE") {
    const i = operation.input as AgentPurchaseInput;
    const points = i.paymentMethod === "POINTS";
    return p.status === (points ? "SUBMITTED" : "AWAITING_PROOF") && (p.payment?.method ?? "BANK_TRANSFER") === (i.paymentMethod ?? "BANK_TRANSFER") && (!points || currentPointsApplication(p)) && p.revision === (points ? 1 : 0) && p.period === null && p.snapshot.configRevision === i.expectedRevision &&
      p.snapshot.planCode === i.planCode && p.snapshot.moneyCents === i.expectedMoneyCents && p.snapshot.termsVersion === i.acceptedTermsVersion ? p : null;
  }
  const i = operation.input as AgentProofInput | AgentReviewInput;
  if (p.id !== i.purchaseId || p.revision !== i.expectedRevision + 1) return null;
  if (operation.kind === "PROOF") return p.status === "SUBMITTED" && p.proofEventId !== null && p.period === null ? p : null;
  const r = i as AgentReviewInput;
  if (p.proofEventId !== r.expectedProofEventId || (p.payment?.method ?? "BANK_TRANSFER") !== (r.paymentMethod ?? "BANK_TRANSFER")) return null;
  if (r.paymentMethod === "POINTS" && (p.payment?.points !== 3600 || p.payment.status !== (r.decision === "APPROVE" ? "CONSUMED" : "RELEASED"))) return null;
  return r.decision === "APPROVE" ? p.status === "APPROVED" && !!p.period && p.period.purchaseId === p.id ? p : null : p.status === "REJECTED" && p.period === null ? p : null;
}
export function errorMessage(error: unknown): string {
  if (error instanceof z.ZodError) return "輸入內容不符合格式，請核對獨立價格、回饋比例、整數門檻、條款版本與必填資料。";
  const code = typeof error === "object" && error !== null && "data" in error ? (error as { data?: { code?: string } }).data?.code : undefined;
  const map: Record<string, string> = { FORBIDDEN: "此帳號沒有操作權限，沒有完成變更。", UNAUTHORIZED: "請先登入，沒有完成變更。",
    CONFLICT: "價格、版本或憑證狀態已更新，請重新讀取後確認。", PRECONDITION_FAILED: "這項功能尚未開放或資料尚未準備完成，沒有完成變更。",
    NOT_FOUND: "找不到此筆資料或訂閱服務尚未準備完成，沒有完成變更。", BAD_REQUEST: "資料不完整，請核對價格、條款及憑證。" };
  return code && map[code] ? map[code] : error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : "資料待確認，請稍後再讀取，不會將此次結果視為成功。";
}
const definitiveCodes = new Set(["FORBIDDEN", "UNAUTHORIZED", "CONFLICT", "PRECONDITION_FAILED", "NOT_FOUND", "BAD_REQUEST"]);
const unknownText = "原操作結果尚未確認，請保留操作識別，只查詢收據；不要重新送出或再次轉帳。";
/** A single synchronous lock covers every financial write. Journal is written before
 * dispatch. Lost response/reload/malformed receipt can only use receipt lookup. */
export class OperationController {
  state: OperationState;
  private active = true;
  constructor(private journal: OperationJournal, private changed: (state: OperationState) => void = () => {}) {
    const restored = journal.read();
    this.state = restored ? { phase: "unknown", operation: restored, message: unknownText } : { phase: "draft" };
  }
  private update(state: OperationState) { this.state = state; if (this.active) this.changed(state); }
  get locked() { return this.state.phase === "pending" || this.state.phase === "unknown"; }
  activate() { this.active = true; }
  deactivate() { this.active = false; }
  private confirm(op: SavedOperation, receipt: unknown): boolean {
    const envelope = z.object({ state: z.literal("CONFIRMED"), operationKey: z.string(), result: z.unknown() }).safeParse(receipt);
    const result = envelope.success && envelope.data.operationKey === op.input.operationKey ? resultFor(op, envelope.data.result) : null;
    if (!result) { this.update({ phase: "unknown", operation: op, message: unknownText }); return false; }
    this.journal.clear();
    const message = op.kind === "CONFIG" ? `草稿已確認保存，設定版本 ${(result as AgentConfigVersion).revision}；不代表資格功能已開放。` :
      op.kind === "PURCHASE" ? (op.input as AgentPurchaseInput).paymentMethod === "POINTS" ? "續年申請已送審，3,600 點已預留；人工核准後才消耗並接續星星老闆期間，不需轉帳或截圖。" : "訂單已確認建立，仍須全額轉帳與人工核准；尚未取得星星老闆資格。" :
      op.kind === "PROOF" ? "憑證已確認送審，尚未核准星星老闆資格。" : "此筆審核已確認保存；資格與有效期間請以重新讀取的伺服器資料為準。";
    this.update({ phase: "confirmed", operation: op, result, message }); return true;
  }
  async submit(operation: SavedOperation, send: () => Promise<unknown>): Promise<boolean> {
    if (this.locked || !this.active) return false;
    const op = validatedOperation(operation);
    if (!op) throw new Error("操作資料不完整，沒有送出。");
    try { this.journal.write(op); } catch { this.update({ phase: "failed", operation: op, message: "無法保存本機操作識別，為避免重複付款，本次沒有送出。" }); return false; }
    this.update({ phase: "pending", operation: op, message: "正在確認操作結果，請勿重複送出。" });
    try { const receipt = await send(); if (!this.active) return false; return this.confirm(op, receipt); }
    catch (error) {
      if (!this.active) return false;
      const code = typeof error === "object" && error !== null && "data" in error ? (error as { data?: { code?: string } }).data?.code : undefined;
      if (code && definitiveCodes.has(code)) { this.journal.clear(); this.update({ phase: "failed", operation: op, message: errorMessage(error) }); }
      else this.update({ phase: "unknown", operation: op, message: unknownText });
      return false;
    }
  }
  async recover(read: (input: { operationKey: string; kind: OperationKind }) => Promise<AgentOperationReceiptDTO>): Promise<boolean> {
    if (!this.active || this.state.phase !== "unknown") return false;
    const op = this.state.operation;
    this.update({ phase: "pending", operation: op, message: "只查詢原操作收據，不會重新送出。" });
    try { const receipt = await read({ kind: op.kind, operationKey: op.input.operationKey }); if (!this.active) return false; return this.confirm(op, receipt); }
    catch { if (this.active) this.update({ phase: "unknown", operation: op, message: unknownText }); return false; }
  }
}
