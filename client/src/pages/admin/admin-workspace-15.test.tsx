import { beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BusinessMembershipAdmin } from "./BusinessMembershipAdmin";
import { BusinessMembershipLifecycleAdmin } from "@/components/BusinessMembershipLifecycleAdmin";
import AdminMemberLevels from "./AdminMemberLevels";
import { emptyMembershipConfig, type MembershipApplication } from "@shared/businessMembership";
import type { MembershipRefund } from "@shared/businessMembershipLifecycle";

const h = vi.hoisted(() => ({
  stateIndex: 0,
  overrides: new Map<number, unknown>(),
  sections: [] as any[],
  shells: [] as any[],
  writes: [] as any[],
  receiptReads: [] as any[],
  application: null as any,
  refund: null as any,
  confirm: vi.fn((_message: string) => true),
  operationState: "CONFIRMED",
  inspect: vi.fn(),
  beforeOperation: vi.fn(async () => {}),
  auth: { user: { id: 7, role: "admin" }, sessionScope: { epoch: 2 }, error: null, refresh: vi.fn(async () => ({ data: { id: 7, role: "admin" }, error: null })) },
}));

// Keep real React hooks and the real server renderer; only seed synthetic local state.
vi.mock("react", async importOriginal => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useState: (initial: any) => {
    const i = h.stateIndex++;
    return actual.useState(h.overrides.has(i) ? h.overrides.get(i) : initial);
  } };
});
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => h.auth }));
vi.mock("@/components/UiText", () => ({ UiText: ({ fallback }: any) => fallback }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("@/components/CoinOperationsAdmin", () => ({ useCoinAdminPullRefresh: () => ({ handlers: {} }) }));
vi.mock("@/components/ui/switch", () => ({ Switch: (props: any) => React.createElement("button", { role: "switch", "aria-checked": props.checked, disabled: props.disabled }) }));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: any) => open ? children : null,
  DialogContent: ({ children }: any) => React.createElement("div", { role: "dialog" }, children),
  DialogHeader: ({ children }: any) => children, DialogTitle: ({ children }: any) => children,
  DialogFooter: ({ children }: any) => children, DialogClose: ({ children }: any) => children,
  useDialogComposition: () => ({ justEndedComposing: () => false, setComposing: vi.fn(), markCompositionEnd: vi.fn() }),
}));
vi.mock("@/components/admin/AdminWorkspaces", async importOriginal => {
  const actual = await importOriginal<typeof import("@/components/admin/AdminWorkspaces")>();
  return { ...actual,
    AdminWorkSections: (props: any) => { h.sections.push(props); return React.createElement(actual.AdminWorkSections, props); },
    AdminRecordShell: (props: any) => { h.shells.push(props); return React.createElement(actual.AdminRecordShell, props); },
  };
});
vi.mock("@/lib/v402W0/session", () => ({ getWebSession: () => ({ accountId: 7, epoch: 2 }), isCurrentWebSession: () => true }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ cancelQueries: vi.fn(), removeQueries: vi.fn() }) }));
vi.mock("@/lib/trpc", () => {
  const query = (data: () => any, name: string) => ({
    useQuery: () => ({ data: data(), error: null, isFetching: false, isLoading: false,
      refetch: async () => { h.receiptReads.push(name); return { data: { state: "UNKNOWN", operationKey: "original_operation_12345", kind: "REFUND_COMPLETE" } }; } }),
  });
  const mutation = (name: string) => ({ useMutation: () => ({ isPending: false,
    mutate: (payload: any) => h.writes.push({ name, payload }),
    mutateAsync: async (payload: any) => {
      h.writes.push({ name, payload });
      const kind = ({ saveConfig: "CONFIG", review: "REVIEW", disable: "DISABLE", adminRequestRefund: "REFUND_REQUEST", reviewRefund: "REFUND_REVIEW", recordRefundBankEvidence: "BANK_EVIDENCE", completeRefund: "REFUND_COMPLETE" } as any)[name];
      return { operationKey: payload.operationKey, kind, state: h.operationState, result: name === "review" ? { application: h.application } : { application: h.application, refund: h.refund } };
    },
  }) });
  return { trpc: {
    useUtils: () => ({ memberLevels: { adminList: { invalidate: vi.fn() } } }),
    memberLevels: { adminList: query(() => [], "memberLevels"), upsert: mutation("upsert"), delete: mutation("delete") },
    businessMembership: {
      adminConfig: query(() => ({ version: 8, config: h.application.snapshot }), "adminConfig"),
      adminApplications: query(() => [h.application], "adminApplications"),
      adminLifecycle: query(() => ({ items: [{ application: h.application, refund: h.refund, state: "ACTIVE" }], total: 1, serverNow: "2026-12-16T14:00:00Z" }), "adminLifecycle"),
      operationReceipt: query(() => undefined, "operationReceipt"), lifecycleReceipt: query(() => undefined, "lifecycleReceipt"),
      ...Object.fromEntries(["saveConfig", "review", "disable", "adminRequestRefund", "reviewRefund", "recordRefundBankEvidence", "completeRefund", "reconcileRefund"].map(name => [name, mutation(name)])),
    },
  } };
});

function render(element: React.ReactElement) { h.stateIndex = 0; h.sections = []; h.shells = []; return renderToStaticMarkup(element); }
function text(node: any): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  return text(node.props?.children ?? node.props?.fallback);
}
function nodes(node: any): any[] {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!node || typeof node !== "object") return [];
  return [node, ...nodes(node.props?.children), ...nodes(node.props?.sections?.map((section: any) => section.content))];
}
function section(label: string) { return h.sections.flatMap(props => props.sections).find((s: any) => s.label === label); }
function button(content: any, label: string) { const found = nodes(content).find(node => typeof node.props?.onClick === "function" && text(node).includes(label)); expect(found, label).toBeTruthy(); return found; }
async function click(content: any, label: string) { const b = button(content, label); await b.props.onClick(); await new Promise(resolve => setTimeout(resolve, 0)); }
function lifecycle(selected = true, pending = false) {
  h.overrides.set(11, true);
  if (selected) h.overrides.set(4, { application: h.application, refund: h.refund, state: "ACTIVE" });
  h.overrides.set(5, "依原銀行付款證據核對必要例外退費");
  h.overrides.set(6, "original_evidence_ref");
  h.overrides.set(7, "BANK_REFUND_12345");
  h.overrides.set(8, "a".repeat(64));
  h.overrides.set(9, "2026-12-16T09:00:00+08:00");
  if (pending) h.overrides.set(10, { accountId: 7, kind: "REFUND_COMPLETE", operationKey: "original_operation_12345" });
  return render(<BusinessMembershipLifecycleAdmin accountId={7} onInspect={h.inspect} beforeOperation={h.beforeOperation} />);
}
function membership(selected = false, pending = false) {
  h.overrides.set(1, 8); h.overrides.set(6, false);
  if (selected) { h.overrides.set(9, h.application); h.overrides.set(10, "BANK_PAYMENT_12345"); h.overrides.set(11, "360000"); h.overrides.set(12, "已人工核對原會員銀行入款"); }
  if (pending) h.overrides.set(5, { accountId: 7, kind: "REVIEW", operationKey: "original_operation_12345" });
  return render(<BusinessMembershipAdmin levelSettings={<div>等級清單</div>} />);
}

beforeEach(() => {
  h.overrides.clear(); h.writes = []; h.receiptReads = []; h.operationState = "CONFIRMED"; h.confirm.mockReset().mockReturnValue(true); h.beforeOperation.mockClear();
  h.application = {
    id: "123e4567-e89b-42d3-a456-426614174000", accountId: 42, version: 3, status: "SUBMITTED",
    snapshot: { ...emptyMembershipConfig, revision: "ORIGINAL_PLAN_2026", annualFeeCents: 360000, validityDays: 365, termsText: "原會員條款", discountBps: 500, spendingThresholdCents: 100000 },
    createdAt: "2026-12-01T00:00:00Z", startsAt: "2026-12-01T00:00:00Z", endsAt: "2027-12-01T00:00:00Z", bank: null,
    spending: { amountCents: 0, fromAt: "2026-01-01", throughAt: "2026-12-01", evidenceReference: "original" },
    proof: { state: "READY", operationKey: "original_proof_key_1234", amountCents: 360000, accountLast5: "12345", transferredAt: "2026-12-01T00:00:00Z", imageHash: "original", url: null }, review: null,
  } satisfies MembershipApplication;
  h.refund = {
    id: "123e4567-e89b-42d3-a456-426614174001", version: 4, applicationId: h.application.id, accountId: 42, state: "REQUESTED", amountCents: 360000,
    source: { kind: "ORIGINAL_MANUAL_BANK", bankReference: "BANK_PAYMENT_12345", accountLast5: "12345", configRevision: "ORIGINAL_PLAN_2026", startsAt: h.application.startsAt, endsAt: h.application.endsAt },
    requestedBy: 7, requestedAt: "2026-12-16T00:00:00Z", reason: "依法核對原來源必要例外", evidenceReference: "original_evidence_ref", review: null, completionOperation: null, completion: null,
  } satisfies MembershipRefund;
  const storage = new Map<string, string>();
  vi.stubGlobal("window", { confirm: h.confirm });
  vi.stubGlobal("sessionStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) });
});

describe("會員等級與商業會員工作頁", () => {
  it("以真 React 呈現四工作入口，未選內容仍掛載 hidden/inert，不觸發 writer", () => {
    const html = membership();
    const work = h.sections.find(props => props.label === "會員管理工作");
    expect(work.sections.map((s: any) => s.label)).toEqual(["方案設定", "申請核款", "商業會員名單", "等級設定"]);
    expect(html).toMatch(/hidden="" inert=""[^>]*data-admin-work-panel="applications"/);
    expect(html).toContain("等級清單");
    expect(h.writes).toEqual([]);
  });
  it("所有工作選取只更新呈現，不觸發核款、退費或取消", () => {
    membership();
    const work = h.sections.find(props => props.label === "會員管理工作");
    for (const s of work.sections) work.onSelect(s.id);
    expect(h.writes).toEqual([]); expect(h.confirm).not.toHaveBeenCalled();
  });
  it("核款整頁保留原會員、365天、3600元與申請版本，確認後沿原 REVIEW writer", async () => {
    const html = membership(true);
    expect(html).toContain("data-admin-record"); expect(html).toContain("會員 #42"); expect(html).toContain("365");
    expect(section("本期權益與條款")).toBeTruthy(); expect(section("原核款紀錄")).toBeTruthy();
    await click(section("憑證與核款").content, "核款並開通快照期間");
    expect(h.confirm).toHaveBeenCalledTimes(1);
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]).toMatchObject({ name: "review", payload: { applicationId: h.application.id, expectedVersion: 3, decision: "APPROVE", confirmedAmountCents: 360000, bankReference: "BANK_PAYMENT_12345" } });
  });
  it("原核款 UNKNOWN 保留操作鎖並停用新核款，只提供查原收據", async () => {
    const html = membership(true, true);
    expect(html).toContain("original_operation_12345");
    expect(h.shells[0].blocked).toBe(true);
    const b = button(section("憑證與核款").content, "核款並開通快照期間"); expect(b.props.disabled).toBe(true);
    await click(section("憑證與核款").content, "核款並開通快照期間");
    expect(h.writes).toEqual([]);
  });
  it("商業會員單案整頁拆開權益、退費、銀行與歷史；查閱不加確認", () => {
    h.application.status = "APPROVED";
    const html = lifecycle();
    expect(html).toContain("data-admin-record");
    expect(h.sections.find(props => props.label === "會員本期案件內容").sections.map((s: any) => s.label)).toEqual(["本期權益", "必要退費與審核", "銀行證據與完成", "原審核與完成紀錄"]);
    expect(html).toMatch(/hidden="" inert=""[^>]*data-admin-work-panel="bank"/);
    expect(h.confirm).not.toHaveBeenCalled(); expect(h.writes).toEqual([]);
  });
  it("退款核准只呼叫 REFUND_REVIEW 且獨立確認，不呼叫銀行完成", async () => {
    h.application.status = "APPROVED"; lifecycle();
    await click(section("必要退費與審核").content, "核准必要例外");
    expect(h.confirm.mock.calls[0][0]).toContain("不代表銀行已退款");
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]).toMatchObject({ name: "reviewRefund", payload: { refundId: h.refund.id, expectedVersion: 4, decision: "APPROVE" } });
  });
  it("銀行完成另行確認並沿原 REFUND_COMPLETE，不核准或發出銀行付款", async () => {
    h.application.status = "APPROVED"; h.refund.state = "APPROVED"; lifecycle();
    await click(section("銀行證據與完成").content, "依原銀行證據確認完成");
    expect(h.confirm.mock.calls[0][0]).toContain("不會發出銀行付款指令");
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]).toMatchObject({ name: "completeRefund", payload: { refundId: h.refund.id, expectedVersion: 4, bankReference: "BANK_REFUND_12345" } });
  });
  it("銀行 UNKNOWN 不能返回清鎖或新完成，既有查原結果仍在", () => {
    h.refund.state = "APPROVED"; h.refund.completionOperation = { actorId: 7, operationKey: "original_operation_12345", bankReference: "BANK_REFUND_12345", expectedVersion: 4 };
    const html = lifecycle(true, true);
    expect(h.shells[0].blocked).toBe(true); expect(html).toContain("original_operation_12345");
    expect(button(section("銀行證據與完成").content, "依原銀行證據確認完成").props.disabled).toBe(true);
    expect(html).toContain("查原操作收據／原退款證據"); expect(h.writes).toEqual([]);
  });
  it("取消退款核准確認不執行 writer", async () => {
    h.confirm.mockReturnValue(false); lifecycle();
    await click(section("必要退費與審核").content, "核准必要例外"); expect(h.writes).toEqual([]);
  });
  it("實際收到核款 UNKNOWN 後保留原 operationKey，連點不重送", async () => {
    h.operationState = "UNKNOWN"; membership(true);
    const content = section("憑證與核款").content;
    await click(content, "核款並開通快照期間");
    const original = JSON.parse(sessionStorage.getItem("runpiggy_membership_admin_receipt_v1_7")!);
    expect(original.operationKey).toBe(h.writes[0].payload.operationKey);
    await click(content, "核款並開通快照期間");
    expect(h.writes).toHaveLength(1);
    expect(sessionStorage.getItem("runpiggy_membership_admin_receipt_v1_7")).toContain(original.operationKey);
  });
  it("實際收到銀行完成 UNKNOWN 後保留原鎖，不另建退款完成", async () => {
    h.operationState = "UNKNOWN"; h.application.status = "APPROVED"; h.refund.state = "APPROVED"; lifecycle();
    const content = section("銀行證據與完成").content;
    await click(content, "依原銀行證據確認完成");
    const original = JSON.parse(sessionStorage.getItem("runpiggy_membership_lifecycle_receipt_v1_7")!);
    expect(original.kind).toBe("REFUND_COMPLETE");
    await click(content, "依原銀行證據確認完成");
    expect(h.writes).toHaveLength(1);
    expect(sessionStorage.getItem("runpiggy_membership_lifecycle_receipt_v1_7")).toContain(original.operationKey);
  });
  it("切換工作保留單案草稿，返回整頁才受未儲存守衛", () => {
    h.overrides.set(17, true); membership(true);
    const work = h.sections.find(props => props.label === "會員管理工作");
    work.onSelect("members"); work.onSelect("applications");
    expect(h.shells[0].dirty).toBe(true); expect(h.confirm).not.toHaveBeenCalled(); expect(h.writes).toEqual([]);
  });
  it("等級編輯不是 Dialog，草稿與主動作保留，沿原等級 upsert", async () => {
    const form = { id: 9, name: "一般會員", code: "NORMAL", sortOrder: 0, color: "#6B7280", icon: "⭐", minShipments: 0, minSpending: "0", discountRate: "0", pointsMultiplier: "1.00", freeInsurance: false, prioritySupport: false, description: "", benefits: [], isDefault: true, isActive: true };
    h.overrides.set(0, form); h.overrides.set(1, true); h.overrides.set(4, JSON.stringify({ ...form, name: "原名稱" }));
    const html = render(<AdminMemberLevels />);
    const shell = h.shells.find(s => s.title === "編輯會員等級");
    expect(shell).toBeTruthy(); expect(shell.dirty).toBe(true); expect(html).not.toContain('role="dialog"');
    await click(shell.children, "儲存會員等級"); expect(h.writes[0]).toEqual({ name: "upsert", payload: form });
  });
});
