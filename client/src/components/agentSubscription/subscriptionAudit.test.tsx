// Current 星星老闆 UI expectations; original byte-exact version and failure retained outside product source.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { defaultAgentConfig, planMonths, type AgentAdminConfigDTO, type AgentPlanCode, type AgentPlansDTO, type AgentPurchase, type AgentStatusDTO } from "@shared/agentSubscription";
import { canBuy, canProvideProof, canManage, configDraft, configInput, OperationController, planLabels, purchaseInput, type SavedOperation } from "./model";
import { OperationNotice, PurchaseSummary, RewardSummary } from "./Presentation";
import { AgentSubscriptionContent } from "@/pages/dashboard/AgentSubscription";
import { AdminAgentSubscriptionsContent } from "@/pages/admin/AdminAgentSubscriptions";

const mocked = vi.hoisted(() => ({ queries: {} as Record<string, any> }));
vi.mock("./trpc", () => ({ agentTrpc: { agentSubscriptions: new Proxy({}, { get: (_target, key) => ({ useQuery: () => ({ isLoading: false, isFetching: false, refetch: vi.fn(), ...mocked.queries[String(key)] }), useMutation: () => ({ mutateAsync: vi.fn() }) }) }) } }));
vi.mock("@/lib/trpc", () => ({ trpc: { public: { setting: { useQuery: () => ({ data: { value: { bankName: "合成銀行", account: "0000000000", holder: "合成測試戶" } }, isLoading: false }) } } } }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock("@/components/UserDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("@/components/ImageUpload", () => ({ ImageUpload: () => <span>合成圖片選擇器</span> }));
vi.mock("./useQueryIsolation", () => ({ useAgentQueryIsolation: () => undefined }));
vi.mock("./useOperation", () => ({ newOperationKey: () => "synthetic_agent_audit_01", useAgentOperation: () => ({ state: { phase: "draft" }, locked: false, error: null, send: vi.fn(), recover: vi.fn() }) }));

const at = "2026-11-25T16:00:00.000Z", key = "synthetic_agent_audit_01";
const caps = { canPurchase: true, canSubmitProof: true, canWithdraw: false, blockers: [] };
const catalog: AgentPlansDTO = { configRevision: 12, termsVersion: "synthetic-12", termsText: "合成測試條款，不自動續扣", currency: "TWD", capabilities: caps, message: "合成方案", plans: [
  { code: "MONTHLY", months: 1, moneyCents: 13700 }, { code: "QUARTERLY", months: 3, moneyCents: 31950 }, { code: "YEARLY", months: 12, moneyCents: 360000 },
] };
function purchase(code: AgentPlanCode = "MONTHLY", state: AgentPurchase["status"] = "SUBMITTED"): AgentPurchase {
  return { id: 41, userId: 101, revision: 1, status: state, snapshot: { planCode: code, months: planMonths[code], moneyCents: catalog.plans.find(p => p.code === code)!.moneyCents, currency: "TWD", configRevision: 12, termsVersion: "synthetic-12", termsText: "合成訂單條款", minimumPoints: 1000, commissionBps: 100, settlementPolicy: "B_ELIGIBLE_SOURCES", cashEligibilityPolicy: "NOT_READY" }, createdAt: at, submittedAt: state === "AWAITING_PROOF" ? null : at, reviewedAt: null, proofEventId: state === "AWAITING_PROOF" ? null : 7, customerReason: state === "REJECTED" ? "請補上完整收據，不用再次轉帳。" : null, period: state === "APPROVED" ? { purchaseId: 41, startAt: at, endAt: "2027-11-25T16:00:00.000Z" } : null };
}
function status(state: AgentStatusDTO["state"]): AgentStatusDTO {
  const period = state === "EXPIRED"
    ? { purchaseId: 41, startAt: "2025-11-25T16:00:00.000Z", endAt: at }
    : { purchaseId: 41, startAt: at, endAt: "2027-11-25T16:00:00.000Z" };
  return { businessCapability: "AGENT_SUBSCRIPTION", state, activePeriod: state === "ACTIVE" ? period : null, periods: state === "UNAVAILABLE" ? null : state === "INACTIVE" ? [] : [period], checkedAt: at, timeZone: "Asia/Taipei", configRevision: 12, minimumPoints: 1000, settlementPolicy: "B_ELIGIBLE_SOURCES", rewardPoints: { availablePoints: state === "UNAVAILABLE" ? null : 1700, withdrawablePoints: state === "UNAVAILABLE" ? null : 900, frozenPoints: state === "UNAVAILABLE" ? null : 100, sources: null }, capabilities: caps, message: "合成資格" };
}
const dto: AgentAdminConfigDTO = { ...defaultAgentConfig(), stage: { subscriptionsEnabled: false, financialStageApproved: false, schemaDeclaredVersion: 0 }, draftOnly: true, message: "合成關閉階段" };
function memberHTML(s: AgentStatusDTO, rows: AgentPurchase[] = []) {
  mocked.queries = { getPlans: { data: catalog }, getMyStatus: { data: s }, getMyPurchases: { data: { purchases: rows, nextBeforeId: null, capabilities: caps } } };
  return renderToStaticMarkup(<AgentSubscriptionContent accountId={101} />);
}

describe("01-agent actual subscription UI: synthetic only", () => {
  it("offers only annual NT3600 and retains historical plans only in records", () => {
    expect(canBuy(catalog, "YEARLY", true)).toBe(true);
    expect(purchaseInput(catalog, "YEARLY", true, key)).toMatchObject({ expectedMoneyCents: 360000, paymentMethod: "BANK_TRANSFER" });
    for (const code of ["MONTHLY", "QUARTERLY"] as const) { expect(canBuy(catalog, code, true)).toBe(false); expect(() => purchaseInput(catalog, code, true, key)).toThrow(); }
    const html = memberHTML(status("INACTIVE")); expect(html).toContain("NT$3,600"); expect(html).toContain("此期 12 個月"); expect(html).not.toContain("月繳方案"); expect(html).not.toContain("季繳方案");
  });
  it.each(["MONTHLY", "QUARTERLY", "YEARLY"] as const)("never guesses absent or invalid $0 plans", code => {
    expect(canBuy({ ...catalog, plans: catalog.plans.filter(p => p.code !== code) }, code, true)).toBe(false);
    expect(canBuy({ ...catalog, plans: [{ code, months: (planMonths[code] === 1 ? 3 : 1), moneyCents: 13700 }] }, code, true)).toBe(false);
    expect(canBuy(catalog, code, false)).toBe(false);
    expect(canBuy({ ...catalog, capabilities: { ...caps, canPurchase: false } }, code, true)).toBe(false);
  });
  it.each(["ACTIVE", "EXPIRED", "INACTIVE", "UNAVAILABLE"] as const)("keeps server $0 state distinct from submitted proof", state => {
    const html = memberHTML(status(state), [purchase()]);
    const labels = { ACTIVE: "星星老闆資格有效", EXPIRED: "星星老闆資格已到期", INACTIVE: "一般會員", UNAVAILABLE: "星星老闆資格待確認" };
    expect(html).toContain(labels[state]); expect(html).toContain("憑證已送出・等待人工審核");
    expect(html).toContain("送審不代表核准或星星老闆資格有效");
    if (state === "ACTIVE") expect(html).toContain("結束時間起不再有效");
    else expect(html).not.toContain("有效期間：");
    if (state === "EXPIRED") { expect(html).toContain("1,700 點"); expect(html).toContain("餘額與已受理案件仍保留"); }
    if (state === "UNAVAILABLE") expect(html).not.toContain(">0 點<");
  });
  it.each(["AWAITING_PROOF", "SUBMITTED", "APPROVED", "REJECTED"] as const)("renders $0 order status without promoting membership", state => {
    const p = purchase("QUARTERLY", state), html = renderToStaticMarkup(<PurchaseSummary purchase={p} />);
    expect(html).toContain("季繳方案"); expect(html).toContain("NT$319.50");
    expect(canProvideProof(p, caps)).toBe(state === "AWAITING_PROOF" || state === "REJECTED");
    if (state === "REJECTED") expect(html).toContain("不用再次轉帳");
    if (state !== "APPROVED") expect(html).toContain("送出憑證不代表資格生效");
  });
  it("does not show missing catalog or read-error history as an empty successful result", () => {
    mocked.queries = { getPlans: { error: new Error("合成方案暫時無法讀取") }, getMyStatus: { error: new Error("合成資格讀取失敗") }, getMyPurchases: { error: new Error("合成歷史讀取失敗") } };
    const html = renderToStaticMarkup(<AgentSubscriptionContent accountId={101} />);
    expect(html).toContain("不能視為沒有歷史訂單"); expect(html).not.toContain("此頁目前沒有訂單紀錄");
    expect(html).not.toContain("NT$99"); expect(html).not.toContain("建立本期轉帳訂單");
  });
  it("states company manual review, not mandatory third-party identity verification or completed payment", () => {
    const html = renderToStaticMarkup(<RewardSummary status={status("ACTIVE")} />);
    expect(html).toContain("公司人工核對"); expect(html).toContain("不是政府或銀行驗真"); expect(html).toContain("不代表已匯款");
    expect(html).not.toContain("provider"); expect(html).not.toContain("source 完成");
  });
  it("admin current closed stage and unpriced drafts remain separate from purchasing eligibility", () => {
    mocked.queries = { adminGetConfig: { data: dto }, adminListPurchases: { data: [] } };
    const html = renderToStaticMarkup(<AdminAgentSubscriptionsContent accountId={102} role="admin" />);
    expect(html).toContain(planLabels.YEARLY); expect(html).not.toContain("月繳方案");
    expect(html).toContain("保存不代表啟用"); expect(html).toContain("保存不會正式啟用收費"); expect(html).toContain("尚未核准");
    const draft = configDraft(dto); expect(draft.plans.QUARTERLY.price).toBe(""); expect(draft.plans.YEARLY.price).toBe("3600.00");
    expect(() => configInput(dto, { ...draft, enabled: true }, "admin", key)).toThrow();
    expect(configInput(dto, draft, "admin", key).config.enabled).toBe(false);
  });
  it("agent and delegated staff do not become admins", () => {
    for (const role of ["user", "agent", "staff", "warehouse", "superadmin"]) {
      expect(canManage(role)).toBe(false);
      expect(renderToStaticMarkup(<AdminAgentSubscriptionsContent accountId={101} role={role} />)).toContain("此帳號沒有訂閱管理權限");
    }
  });
  it("unknown original purchase retains key and never dispatches a new purchase", async () => {
    let saved: SavedOperation | null = null;
    const journal = { read: () => saved, write: (op: SavedOperation) => { saved = op; }, clear: () => { saved = null; } };
    const op: SavedOperation = { kind: "PURCHASE", input: purchaseInput(catalog, "YEARLY", true, key) }, send = vi.fn(async () => { throw new Error("synthetic lost response"); });
    const c = new OperationController(journal); await c.submit(op, send);
    const restored = new OperationController(journal);
    expect(restored.locked).toBe(true); expect(await restored.submit(op, send)).toBe(false);
    const read = vi.fn(async () => ({ state: "UNKNOWN" as const, operationKey: key, retryAllowed: false as const, message: "synthetic unknown" }));
    await restored.recover(read); expect(read).toHaveBeenCalledWith({ kind: "PURCHASE", operationKey: key }); expect(send).toHaveBeenCalledTimes(1);
    expect(journal.read()?.input.operationKey).toBe(key);
    const html = renderToStaticMarkup(<OperationNotice state={restored.state} onRecover={() => undefined} />);
    expect(html).toContain("只查詢原操作收據"); expect(html).toContain(key); expect(html).toContain("不要重新送出或再次轉帳");
  });
});
