import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentPlansDTO, AgentPurchase } from "../shared/agentSubscription";
const fixture = vi.hoisted(() => ({ plans: {} as any, status: {} as any, purchases: {} as any, bank: {} as any, locked: false, phase: "draft" }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock("@/components/UserDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("@/components/agentSubscription/useQueryIsolation", () => ({ useAgentQueryIsolation: () => {} }));
vi.mock("@/components/ImageUpload", () => ({ ImageUpload: ({ label }: any) => React.createElement("label", null, label, React.createElement("input", { type: "file", "aria-label": label })) }));
vi.mock("@/lib/trpc", () => ({ trpc: { public: { setting: { useQuery: () => fixture.bank } } } }));
vi.mock("@/components/agentSubscription/trpc", () => ({ agentTrpc: { agentSubscriptions: {
  getPlans: { useQuery: () => fixture.plans }, getMyStatus: { useQuery: () => fixture.status }, getMyPurchases: { useQuery: () => fixture.purchases },
  createPurchase: { useMutation: () => ({ mutateAsync: vi.fn() }) }, submitProof: { useMutation: () => ({ mutateAsync: vi.fn() }) },
} } }));
vi.mock("@/components/agentSubscription/useOperation", () => ({ newOperationKey: () => "synthetic-key", useAgentOperation: () => ({
  locked: fixture.locked, error: null, recover: vi.fn(), send: vi.fn(), state: fixture.phase === "draft" ? { phase: "draft" } : {
    phase: "unknown", message: "原申請結果未知，請勿重送。", operation: { kind: "PURCHASE", input: { operationKey: "synthetic-key" } },
  },
}) }));
import { AgentSubscriptionContent } from "../client/src/pages/dashboard/AgentSubscription";
const plans: AgentPlansDTO = { configRevision: 7, termsVersion: "v7", termsText: "年度完整條款・合成測試，不自動續扣", currency: "TWD", capabilities: { canPurchase: true, canSubmitProof: true, canWithdraw: false, blockers: [] }, message: "", plans: [{ code: "YEARLY", months: 12, moneyCents: 360000 }] };
const p: AgentPurchase = { id: 41, userId: 101, revision: 1, status: "AWAITING_PROOF", snapshot: { planCode: "YEARLY", months: 12, moneyCents: 360000, currency: "TWD", configRevision: 7, termsVersion: "v7", termsText: "年度合成快照", minimumPoints: 1000, commissionBps: 100, settlementPolicy: "B_ELIGIBLE_SOURCES", cashEligibilityPolicy: "NOT_READY" }, createdAt: "2026-11-01T00:00:00Z", submittedAt: null, reviewedAt: null, proofEventId: null, customerReason: null, period: null };
function render() { return renderToStaticMarkup(React.createElement(AgentSubscriptionContent, { accountId: 101 })); }
function button(html: string, label: string) { return Array.from(html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)).find(m => m[2].includes(label)); }
beforeEach(() => {
  fixture.plans = { data: structuredClone(plans), error: null }; fixture.status = { data: undefined, error: null };
  fixture.purchases = { data: { purchases: [], capabilities: plans.capabilities }, error: null }; fixture.bank = { data: { value: { bankName: "合成銀行", account: "SYNTH-ACCOUNT", holder: "合成戶名" } }, error: null };
  fixture.locked = false; fixture.phase = "draft";
});
describe("batch01 subscription actual page SSR and original finance gates", () => {
  it("renders three-value summary then plan/bank columns and ordered live records", () => {
    const html = render(); expect(html).toContain("subscription-overview"); expect(html).toContain("subscription-bank"); expect(html).toContain("subscription-orders");
    const labels = ["資格與會員積分", "年費方案與申請", "銀行轉帳資訊", "我的訂單與憑證"];
    for (let i = 1; i < labels.length; i++) expect(html.indexOf(labels[i])).toBeGreaterThan(html.indexOf(labels[i - 1]));
    expect(html).toContain("NT$3,600"); expect(html).not.toMatch(/NT\$600|NT,600|mockup\.png/);
    expect(html).toContain("subscription_review_72140217.webp"); expect(html).toContain("SYNTH-ACCOUNT");
    expect(html).toContain("年度完整條款"); expect(html.match(/<summary/g)?.length).toBeGreaterThan(1);
  });
  it("first-year BANK is mandatory and terms are never prechecked", () => {
    const html = render(); expect(html).toContain("首次申請僅銀行轉帳，截圖必填");
    expect(html).not.toContain('name="renewal-payment"'); expect(html).not.toMatch(/type="checkbox"[^>]*checked/);
    expect(button(html, "建立年費轉帳申請")?.[1]).toContain("disabled");
  });
  it.each([null, 0, 3599, 3600])("renewal %s points enable POINTS only with sufficient server evidence", availablePoints => {
    fixture.plans.data.renewal = { isRenewal: true, canUsePoints: true, requiredPoints: 3600, availablePoints };
    const html = render(); const radios = Array.from(html.matchAll(/<input[^>]*type="radio"[^>]*>/g));
    expect(radios).toHaveLength(2); expect(radios[0][0]).toContain("checked");
    expect(radios[1][0].includes("disabled")).toBe(availablePoints !== 3600);
    expect(html).toContain("可用合規星星回饋積分"); expect(html).toContain("不部分折抵");
  });
  it.each(["loading", "error", "invalid-fee", "disabled"]) ("%s plans cannot create purchase or substitute mockup amounts", mode => {
    if (mode === "loading") fixture.plans = { isLoading: true };
    if (mode === "error") fixture.plans = { error: new Error("synthetic") };
    if (mode === "invalid-fee") fixture.plans.data.plans[0].moneyCents = 60000;
    if (mode === "disabled") fixture.plans.data.capabilities.canPurchase = false;
    const html = render(); expect(button(html, "建立年費轉帳申請")).toBeUndefined(); expect(html).not.toContain("NT$600");
  });
  it.each(["loading", "error"]) ("%s status and purchases are unknown, not zeros or empty records", mode => {
    fixture.status = mode === "loading" ? { isLoading: true } : { error: new Error("synthetic") };
    fixture.purchases = mode === "loading" ? { isLoading: true } : { error: new Error("synthetic") };
    const html = render(); expect(html).not.toContain("此頁目前沒有訂單紀錄"); expect(html).not.toContain(">0 點<"); expect(html).toContain("待確認");
  });
  it("BANK proof card stays per-order with a real empty upload field and unchecked confirmation", () => {
    fixture.purchases.data.purchases = [p]; const html = render(); expect(html).toContain("訂單 #41"); expect(html).toContain('type="file"');
    expect(html).toContain("勿上傳身分證"); expect(html).toContain("圖片不代表銀行已入帳");
    expect(button(html, "送出憑證，等待人工審核")?.[1]).toContain("disabled");
  });
  it("POINTS reserved order has no bank proof uploader and cannot imply approval", () => {
    fixture.purchases.data.purchases = [{ ...p, status: "SUBMITTED", payment: { method: "POINTS", points: 3600, status: "RESERVED" } }];
    const html = render(); expect(html).not.toContain('type="file"'); expect(html).toContain("已預留，待人工審核"); expect(html).toContain("不需轉帳或截圖");
  });
  it("unknown original operation remains locked with only original receipt query", () => {
    fixture.locked = true; fixture.phase = "unknown"; const html = render();
    expect(html).toContain("只查詢原操作收據"); expect(button(html, "建立年費轉帳申請")?.[1]).toContain("disabled");
    expect(html).toContain("送出結果未知時不要再次轉帳或送出");
  });
});
