import { z } from "zod";

/** Business capability only. Never maps to users.role; annual points reserve has a separate journal. */
export const AGENT_SUBSCRIPTION_SCHEMA_VERSION = 1;
export const AGENT_SUBSCRIPTION_TIME_ZONE = "Asia/Taipei";
export const agentPlanCodes = ["MONTHLY", "QUARTERLY", "YEARLY"] as const;
export type AgentPlanCode = typeof agentPlanCodes[number];
export const planMonths: Record<AgentPlanCode, 1 | 3 | 12> = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 };
const safeInt = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const positiveIdSchema = safeInt.min(1);
export const operationKeySchema = z.string().min(16).max(128).regex(/^[A-Za-z0-9_-]+$/);
export const agentPlanSchema = z.object({ enabled: z.boolean(), moneyCents: safeInt.min(1).nullable() }).strict();
export const agentConfigSchema = z.object({
  enabled: z.boolean(),
  plans: z.object({ MONTHLY: agentPlanSchema, QUARTERLY: agentPlanSchema, YEARLY: agentPlanSchema }).strict(),
  minimumPoints: safeInt.min(1),
  commissionBps: safeInt.max(10000),
  settlementPolicy: z.enum(["UNDECIDED", "A_ALL_AVAILABLE", "B_ELIGIBLE_SOURCES"]),
  cashEligibilityPolicy: z.enum(["NOT_READY", "VERIFIED_IDENTITY_AND_OWN_BANK"]),
  termsVersion: z.string().trim().min(1).max(80),
  termsText: z.string().trim().min(1).max(12000),
}).strict().superRefine((v, ctx) => {
  for (const code of agentPlanCodes) if (v.plans[code].enabled && v.plans[code].moneyCents === null)
    ctx.addIssue({ code: "custom", path: ["plans", code, "moneyCents"], message: "請先設定此方案的獨立價格" });
});
export type AgentConfig = z.infer<typeof agentConfigSchema>;
export interface AgentConfigVersion { revision: number; config: AgentConfig }
export function defaultAgentConfig(): AgentConfigVersion {
  return { revision: 0, config: { enabled: false,
    plans: { MONTHLY: { enabled: false, moneyCents: 9900 }, QUARTERLY: { enabled: false, moneyCents: null }, YEARLY: { enabled: false, moneyCents: 360000 } },
    minimumPoints: 1000, commissionBps: 100, settlementPolicy: "B_ELIGIBLE_SOURCES", cashEligibilityPolicy: "NOT_READY",
    termsVersion: "draft-b-1", termsText: "小跑豬代理訂閱尚未開放。首次年費採全額銀行轉帳；曾經核准代理期間者可主動續年，會員可用積分足額時可全額折抵年費，不足則全額轉帳，不做部分折抵。經人工核准後才開始資格；不自動續扣。歷史積分與活動贈點可折抵運費及本年費續期，但不可提領，團購購物金不能轉現。僅新規則明確標示可提領的代理回饋，搭配有效代理期間、積分門檻及身分與本人銀行審核，才可能申請提現。同一筆回饋不能同時折抵與提領，凍結額不可折抵；資格到期不沒收積分，已受理案件保留。獨立帳本、私有身分資料、本人銀行、稅務及實際匯款流程尚未接通，目前不能申請提現。" } };
}
export const adminSaveAgentConfigInput = z.object({ operationKey: operationKeySchema, expectedRevision: safeInt, config: agentConfigSchema.refine(v => v.settlementPolicy === "B_ELIGIBLE_SOURCES", { message: "僅新規則明確允許提領的星星老闆回饋可申請提領；不得改為歷史積分全額提領或尚未確認的政策", path: ["settlementPolicy"] }) }).strict();
export const createAgentPurchaseInput = z.object({ operationKey: operationKeySchema, expectedRevision: safeInt,
  planCode: z.enum(agentPlanCodes), expectedMoneyCents: safeInt.min(1), acceptedTermsVersion: z.string().min(1).max(80), paymentMethod: z.enum(["BANK_TRANSFER", "POINTS"]).optional() }).strict();
export const submitAgentProofInput = z.object({ operationKey: operationKeySchema, purchaseId: positiveIdSchema,
  expectedRevision: safeInt, proofRef: z.object({ kind: z.literal("PAYMENT_IMAGE"), url: z.string().url().max(2048) }).strict() }).strict();
export const reviewAgentPurchaseInput = z.object({ operationKey: operationKeySchema, purchaseId: positiveIdSchema, expectedRevision: safeInt,
  expectedProofEventId: positiveIdSchema, decision: z.enum(["APPROVE", "REJECT"]),
  paymentMethod: z.enum(["BANK_TRANSFER", "POINTS"]).optional(),
  receivedMoneyCents: safeInt.optional(), bankReference: z.string().trim().min(6).max(128).optional(),
  customerReason: z.string().trim().min(1).max(500).optional(),
}).strict().superRefine((v, ctx) => {
  if ((v.paymentMethod ?? "BANK_TRANSFER") === "BANK_TRANSFER" && v.decision === "APPROVE" && (v.receivedMoneyCents === undefined || !v.bankReference)) ctx.addIssue({ code: "custom", message: "核准前請確認全額入帳與銀行核款識別" });
  if (v.paymentMethod === "POINTS" && (v.receivedMoneyCents !== undefined || v.bankReference !== undefined)) ctx.addIssue({ code: "custom", message: "積分核准不能填入銀行金額或流水識別" });
  if (v.decision === "REJECT" && !v.customerReason) ctx.addIssue({ code: "custom", message: "請填寫會員看得懂的退回原因" });
});
export const agentPurchaseListInput = z.object({ limit: safeInt.min(1).max(100).default(30), beforeId: positiveIdSchema.optional(),
  status: z.enum(["AWAITING_PROOF", "SUBMITTED", "APPROVED", "REJECTED"]).optional() }).strict();
export const agentOperationReceiptInput = z.object({ operationKey: operationKeySchema, kind: z.enum(["CONFIG", "PURCHASE", "PROOF", "REVIEW"]) }).strict();
export type AgentPurchaseStatus = "AWAITING_PROOF" | "SUBMITTED" | "APPROVED" | "REJECTED";
export interface AgentPlanSnapshot {
  planCode: AgentPlanCode; months: 1 | 3 | 12; moneyCents: number; currency: "TWD";
  configRevision: number; termsVersion: string; termsText: string;
  minimumPoints: number; commissionBps: number; settlementPolicy: AgentConfig["settlementPolicy"]; cashEligibilityPolicy: AgentConfig["cashEligibilityPolicy"];
}
export interface AgentPeriod { purchaseId: number; startAt: string; endAt: string }
export const currentAgentProofInput = z.object({ purchaseId: positiveIdSchema, expectedRevision: safeInt, expectedProofEventId: positiveIdSchema }).strict();
export interface CurrentAgentProof { purchaseId: number; ownerId: number; purchaseRevision: number; proofEventId: number; submittedAt: string; proofRef: { kind: "PAYMENT_IMAGE"; url: string } }
export interface AgentPurchase {
  id: number; userId: number; revision: number; status: AgentPurchaseStatus; snapshot: AgentPlanSnapshot;
  createdAt: string; submittedAt: string | null; reviewedAt: string | null; proofEventId: number | null;
  customerReason: string | null; period: AgentPeriod | null;
  payment?: { method: "BANK_TRANSFER" | "POINTS"; points: number; status: "RESERVED" | "CONSUMED" | "RELEASED" | "NONE" };
}
export type AgentBlocker = "SUBSCRIPTIONS_DISABLED" | "FINANCIAL_STAGE_NOT_APPROVED" | "SCHEMA_NOT_APPLIED" | "CONFIG_DISABLED" |
  "PLAN_UNAVAILABLE" | "SETTLEMENT_POLICY_UNDECIDED" | "PRIVATE_IDENTITY_PROVIDER_NOT_CONNECTED" |
  "OWN_BANK_VERIFICATION_NOT_CONNECTED" | "TAX_REVIEW_NOT_CONNECTED" | "CASH_PAYMENT_NOT_CONNECTED" | "REWARD_LEDGER_NOT_CONNECTED" |
  "NOT_ACTIVE_AGENT" | "BELOW_MINIMUM_POINTS";
export interface AgentCapabilities { canPurchase: boolean; canSubmitProof: boolean; canWithdraw: boolean; blockers: string[] }
export interface AgentRenewalDTO { isRenewal: boolean; availablePoints: number | null; requiredPoints: number; canUsePoints: boolean }
export interface MemberPointsDTO {
  availablePoints: number | null; withdrawablePoints: number | null; frozenPoints: number | null;
  ordinaryAvailablePoints?: number | null; agentRewardAvailablePoints?: number | null;
  sources: Array<{ source: "LEGACY" | "PROMOTIONAL" | "ELIGIBLE_COMMISSION" | "CONSUME_ONLY"; availablePoints: number; frozenPoints: number }> | null;
}
export interface AgentPlansDTO {
  renewal?: AgentRenewalDTO;
  configRevision: number; termsVersion: string; termsText: string; currency: "TWD";
  plans: Array<{ code: AgentPlanCode; months: 1 | 3 | 12; moneyCents: number }>;
  capabilities: AgentCapabilities; message: string;
}
export interface AgentStatusDTO {
  businessCapability: "AGENT_SUBSCRIPTION"; state: "ACTIVE" | "EXPIRED" | "INACTIVE" | "UNAVAILABLE";
  activePeriod: AgentPeriod | null; periods: AgentPeriod[] | null; checkedAt: string; timeZone: "Asia/Taipei";
  configRevision: number; minimumPoints: number; settlementPolicy: AgentConfig["settlementPolicy"];
  rewardPoints: MemberPointsDTO; memberPoints?: MemberPointsDTO; renewal?: AgentRenewalDTO;
  capabilities: AgentCapabilities; message: string;
  rewardCapability?: import('./agentRewards').RewardStatusDTO;
}
export interface AgentPurchaseListDTO { purchases: AgentPurchase[] | null; nextBeforeId: number | null; capabilities: AgentCapabilities }
export interface AgentWriteReceipt<T> { state: "CONFIRMED"; operationKey: string; result: T }
export type AgentOperationReceiptDTO = { state: "CONFIRMED"; operationKey: string; result: unknown } |
  { state: "UNKNOWN"; operationKey: string; message: string; retryAllowed: false };
export interface AgentAdminConfigDTO extends AgentConfigVersion {
  stage: { subscriptionsEnabled: boolean; financialStageApproved: boolean; schemaDeclaredVersion: number };
  draftOnly: true; message: string;
}
/** ISO UTC strings on the wire; no Date objects, float prices, epoch-seconds or role mutation. */
export type AgentPurchaseInput = z.input<typeof createAgentPurchaseInput>;
export type AgentProofInput = z.infer<typeof submitAgentProofInput>;
export type AgentReviewInput = z.input<typeof reviewAgentPurchaseInput>;
export type AgentConfigInput = z.infer<typeof adminSaveAgentConfigInput>;
export type AgentListInput = z.input<typeof agentPurchaseListInput>;
