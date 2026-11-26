import { TRPCError } from "@trpc/server";
import { AGENT_SUBSCRIPTION_SCHEMA_VERSION, agentConfigSchema, defaultAgentConfig, type AgentConfigVersion, type AgentBlocker, type AgentPeriod, type AgentConfig } from "../../shared/agentSubscription";

export interface AgentStage { subscriptionsEnabled: boolean; financialStageApproved: boolean; schemaDeclaredVersion: number }
export function parseAgentStage(raw: unknown): AgentStage {
  const value = unwrap(raw);
  const v = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return { subscriptionsEnabled: v.agentSubscriptionsEnabled === true,
    financialStageApproved: v.agentSubscriptionFinancialStageApproved === true,
    schemaDeclaredVersion: v.agentSubscriptionSchemaVersion === AGENT_SUBSCRIPTION_SCHEMA_VERSION ? AGENT_SUBSCRIPTION_SCHEMA_VERSION : 0 };
}
function unwrap(raw: unknown): unknown {
  if (typeof raw === "string") { try { return JSON.parse(raw); } catch { return null; } }
  return raw;
}
export function parseAgentConfig(raw: unknown): AgentConfigVersion {
  if (raw === undefined || raw === null) return defaultAgentConfig();
  const value = unwrap(raw);
  if (!value || typeof value !== "object" || Array.isArray(value)) configInvalid();
  const v = value as Record<string, unknown>;
  if (!Number.isSafeInteger(v.revision) || Number(v.revision) < 0) configInvalid();
  const parsed = agentConfigSchema.safeParse(v.config);
  if (!parsed.success) configInvalid();
  return { revision: Number(v.revision), config: parsed.data };
}
function configInvalid(): never { throw new TRPCError({ code: "PRECONDITION_FAILED", message: "訂閱草稿設定不完整，請由後台確認後再開放" }); }
export function stageBlockers(stage: AgentStage): AgentBlocker[] {
  return [...(!stage.subscriptionsEnabled ? ["SUBSCRIPTIONS_DISABLED" as const] : []),
    ...(!stage.financialStageApproved ? ["FINANCIAL_STAGE_NOT_APPROVED" as const] : []),
    ...(stage.schemaDeclaredVersion !== AGENT_SUBSCRIPTION_SCHEMA_VERSION ? ["SCHEMA_NOT_APPLIED" as const] : [])];
}
export function assertStage(stage: AgentStage): void {
  if (stageBlockers(stage).length) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "小跑豬代理訂閱尚未開放，金融流程與資料結構須先完成獨立審核" });
}
function validDate(value: string | Date): Date {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) throw new TRPCError({ code: "BAD_REQUEST", message: "資格日期無效" });
  return d;
}
/** Asia/Taipei is UTC+08:00 with no modern DST. Calendar arithmetic, not 30-day durations.
 * Restrict grants to modern business dates; pre-1979 historical Taipei offsets are unsupported. */
export function addTaipeiCalendarMonths(value: string | Date, months: 1 | 3 | 12): string {
  if (![1, 3, 12].includes(months)) throw new TRPCError({ code: "BAD_REQUEST", message: "訂閱期別無效" });
  const source = validDate(value);
  const local = new Date(source.getTime() + 8 * 60 * 60 * 1000);
  if (local.getUTCFullYear() < 2000 || local.getUTCFullYear() > 9997) throw new TRPCError({ code: "BAD_REQUEST", message: "資格日期超出支援範圍" });
  const targetFirst = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(targetFirst.getUTCFullYear(), targetFirst.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetFirst.getUTCFullYear(), targetFirst.getUTCMonth(), Math.min(local.getUTCDate(), lastDay),
    local.getUTCHours(), local.getUTCMinutes(), local.getUTCSeconds(), local.getUTCMilliseconds()) - 8 * 60 * 60 * 1000).toISOString();
}
export function grantAgentPeriod(purchaseId: number, now: string, existing: AgentPeriod[], months: 1 | 3 | 12): AgentPeriod {
  const nowMs = validDate(now).getTime();
  const startMs = Math.max(nowMs, ...existing.map(p => validDate(p.endAt).getTime()));
  const startAt = new Date(startMs).toISOString();
  return { purchaseId, startAt, endAt: addTaipeiCalendarMonths(startAt, months) };
}
export function agentPeriodState(periods: AgentPeriod[], now: string): { state: "ACTIVE" | "EXPIRED" | "INACTIVE"; activePeriod: AgentPeriod | null } {
  const ms = validDate(now).getTime();
  const activePeriod = periods.find(p => validDate(p.startAt).getTime() <= ms && ms < validDate(p.endAt).getTime()) ?? null;
  return { state: activePeriod ? "ACTIVE" : periods.some(p => validDate(p.endAt).getTime() <= ms) ? "EXPIRED" : "INACTIVE", activePeriod };
}
export function cashCapabilityBlockers(config: AgentConfig, active: boolean, availablePoints: number | null): AgentBlocker[] {
  if (availablePoints !== null && (!Number.isSafeInteger(availablePoints) || availablePoints < 0)) throw new TRPCError({ code: "BAD_REQUEST", message: "回饋積分須為非負整數" });
  return [...(config.settlementPolicy === "UNDECIDED" ? ["SETTLEMENT_POLICY_UNDECIDED" as const] : []),
    ...(!active ? ["NOT_ACTIVE_AGENT" as const] : []),
    ...(availablePoints !== null && availablePoints < config.minimumPoints ? ["BELOW_MINIMUM_POINTS" as const] : []),
    "REWARD_LEDGER_NOT_CONNECTED", "PRIVATE_IDENTITY_PROVIDER_NOT_CONNECTED", "OWN_BANK_VERIFICATION_NOT_CONNECTED", "TAX_REVIEW_NOT_CONNECTED", "CASH_PAYMENT_NOT_CONNECTED"];
}
/** Exact integer arithmetic and floor. Does not credit any legacy wallet or imply a payout. */
export function commissionPoints(basePoints: number, commissionBps: number): number {
  if (!Number.isSafeInteger(basePoints) || basePoints < 0 || !Number.isSafeInteger(commissionBps) || commissionBps < 0 || commissionBps > 10000)
    throw new TRPCError({ code: "BAD_REQUEST", message: "回饋計算須使用非負整數" });
  return Number(BigInt(basePoints) * BigInt(commissionBps) / BigInt(10000));
}
