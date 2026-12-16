import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shipmentDraftDirty, retainShipmentIds } from "@/components/admin/workspace-3-shipment";
import { shipmentEditForm, buildShipmentEditPatch } from "@shared/shipmentStatusEdit";
import { buildConfirmPackingInput, emptyPackingDraft } from "@shared/seaExpressPacking";

const h = vi.hoisted(() => ({ mutate: vi.fn(), query: vi.fn(), reads: [] as string[], detail: {} as any }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock("@/components/UiText", () => ({ UiText: ({ id, fallback }: any) => <span data-ui-text={id}>{fallback}</span> }));
vi.mock("./v402WA/core", () => ({
  useWASession: () => ({ accountId: 5, epoch: 1 }), useWACurrent: () => () => true,
  safeOperationError: () => "操作待核對",
  useWARead: (key: string) => { h.reads.push(key); return { value: key.startsWith("admin-shipment:") ? h.detail : { data: [h.detail], total: 1 }, pending: false, hasConfirmedData: true, failureKind: null, reload: h.query }; },
}));
vi.mock("@/lib/trpc", () => {
  const method = { useQuery: () => ({ data: {}, isLoading: false }), useMutation: () => ({ mutate: h.mutate, mutateAsync: h.mutate, isPending: false }), fetch: h.query, invalidate: h.query };
  const shipments = new Proxy({}, { get: (_target, name) => name === "getByIds" ? { ...method, useQuery: () => ({ data: [], isLoading: false }) } : name === "getById" ? { ...method, useQuery: () => ({ data: undefined, isLoading: false }) } : method });
  return { trpc: { useUtils: () => ({ admin: { shipments, badgeCounts: method }, client: { admin: { shipments } } }), admin: { shipments, badgeCounts: method, settings: { get: method } } } };
});
vi.mock("@/components/shipmentActions/ShipmentCancellationPanel", () => ({ ShipmentCancellationPanel: ({ shipmentId }: any) => <div data-canonical-cancel={shipmentId}>原取消與退款</div> }));
vi.mock("@/components/shipmentActions/AdminCancellationWorkspace", () => ({ AdminCancellationWorkspace: () => <div>原取消待處理</div> }));
vi.mock("@/components/completionUI", () => ({ StaffShipmentCompletion: ({ shipmentId }: any) => <div data-canonical-completion={shipmentId}>原不可撤銷收貨确认</div> }));
vi.mock("./v402WA/ShipmentReasonDialog", () => ({ ShipmentReasonDialog: () => null }));
vi.mock("./v402WF/ShipmentReviewPanel", () => ({ ShipmentReviewPanel: ({ id, initialDecision }: any) => <div data-canonical-proof={id} data-initial-decision={initialDecision}><input defaultValue="核款草稿" /></div> }));
vi.mock("./v402WF/financeState", () => ({ retainedFinancialAttempt: () => null }));
vi.mock("react-to-print", () => ({ useReactToPrint: () => h.query }));

import AdminShipments from "./AdminShipments";
import { V411ProofReviewDialog, isShipmentProofTransition } from "./v411ProofReviewDialog";
import { SeaExpressPackingEditor } from "@/components/SeaExpressShipmentPacking";
import { AdminRecordShell, AdminWorkSections } from "@/components/admin/AdminWorkspaces";

const snapshot = { id: 91, revision: 7, status: "PENDING", totalCost: "100", totalWeight: "2", totalCbm: "0.03", trackingNumberTW: "TW-91", adminNote: "原備註" };
beforeEach(() => {
  h.mutate.mockClear(); h.query.mockClear(); h.reads.length = 0;
  h.detail = { ...snapshot, shipmentNo: "SYN-91", recipientName: "合成收件人", memberNo: "M-91", userName: "合成會員", packages: [{ id: 11, productName: "合成商品", trackingNumber: "PK-11", warehouseImages: ["https://example.test/image.jpg"] }], statusEvents: [{ id: 1, previousStatus: "PENDING", status: "PROCESSING", actorUserId: 5, reason: "人工核對", createdAt: "2026-12-16T00:00:00Z" }], proofReview: { history: [{ id: 2, eventType: "SUBMITTED", createdAt: "2026-12-16T00:00:00Z" }] } };
  vi.stubGlobal("window", { location: { search: "?id=91" } });
});
afterEach(() => vi.unstubAllGlobals());

describe("單元3：集運單工作區", () => {
  it("deep link直接呈現整頁單案，清單保留掛載但隱藏", () => {
    const html = renderToStaticMarkup(<AdminShipments />);
    expect(html).toContain("集運單 · SYN-91");
    expect(html).toContain("會員編號：M-91");
    expect(html).toContain("data-admin-record");
    expect(html).toContain('<div hidden="" inert="">');
    expect(html).toContain("搜尋集運單");
    expect(html).not.toContain('role="dialog"');
    expect(h.reads).toContain("admin-shipment:91");
    expect(h.mutate).not.toHaveBeenCalled();
  });
  it("本單明確分開核款、取消、收貨、海快、物流、費用、包裹、照片、歷史", () => {
    const html = renderToStaticMarkup(<AdminShipments />);
    for (const id of ["cancel", "completion", "packing", "proof", "summary", "payment", "logistics", "fees", "packages", "photos", "history"]) expect(html).toContain(`data-admin-work-panel="${id}"`);
    expect(html).toMatch(/hidden="" inert=""[^>]*data-admin-work-panel="cancel"/);
    expect(html).toMatch(/<section[^>]*data-admin-work-panel="summary"/);
    expect(html).toContain('data-canonical-cancel="91"');
    expect(html).toContain('data-canonical-completion="91"');
    expect(html).toContain('data-canonical-proof="91"');
    expect(html).toContain("已裝櫃");
    expect(html).toContain("人工核對");
    expect(html).toContain("照片");
    expect(html).toContain("/admin/invoices");
    expect(h.mutate).not.toHaveBeenCalled();
  });
  it("非deep link入口先清單，不啟動任何集運mutation", () => {
    vi.stubGlobal("window", { location: { search: "" } });
    const html = renderToStaticMarkup(<AdminShipments />);
    expect(html).toContain("查看並選擇工作");
    expect(html).not.toContain("集運單 · SYN-91");
    expect(h.mutate).not.toHaveBeenCalled();
  });
  it("逐張核款是整頁且只呈現原核款面板，選案不核准", () => {
    const html = renderToStaticMarkup(<V411ProofReviewDialog request={{ ids: [91, 92], decision: "REJECTED" }} onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(html).toContain("data-admin-record");
    expect(html).not.toContain('role="dialog"');
    expect(html).toContain('data-canonical-proof="91"');
    expect(html).not.toContain('data-canonical-proof="92"');
    expect(html).toContain('data-initial-decision="REJECTED"');
    expect(html).toContain("下一張（不會自動核款）");
    expect(h.mutate).not.toHaveBeenCalled();
  });
  it("海快終包初始不帶入來源箱尺寸，也不自行覆核", () => {
    const breakdown = { mode: "sea_express", settlementVersion: 398, requiresFinalPackingMeasurement: true, seaSettlementContext: { sources: [{ packageId: 11, sourceBoxNumber: 1, category: "一般", weight: 5, productName: "合成包裹", trackingNumber: "PK-11" }] } };
    const html = renderToStaticMarkup(<SeaExpressPackingEditor shipmentId={91} revision={7} warehouseId={1} breakdown={breakdown} onConfirmed={vi.fn()} />);
    expect(h.mutate).not.toHaveBeenCalled();
    const draft = emptyPackingDraft("final-1");
    expect([draft.length, draft.width, draft.height, draft.weight]).toEqual(["", "", "", ""]);
    expect(() => buildConfirmPackingInput(91, 7, 1, [], [draft], "")).toThrow();
    expect(html).not.toContain('role="dialog"');
    expect(html).toContain('aria-label="終包 1 length"');
    expect(html).toContain('aria-label="終包 1 weight"');
    expect(html.match(/value=""/g)?.length).toBeGreaterThanOrEqual(5);
    expect(html).toContain("確認倉庫海快終包量測");
    expect(html).toContain("disabled=\"\"");
    expect(html).toContain("sticky bottom-0");
  });
  it("共用工作切換保持非選中表單掛載、hidden與inert，不修改輸入", () => {
    const html = renderToStaticMarkup(<AdminWorkSections active="history" sections={[{ id: "logistics", label: "物流", content: <input defaultValue="未儲存物流" /> }, { id: "history", label: "歷史", content: <p>原紀錄</p> }]} />);
    expect(html).toContain('value="未儲存物流"');
    expect(html).toMatch(/hidden="" inert=""[^>]*data-admin-work-panel="logistics"/);
    expect(html).toMatch(/aria-pressed="true"[^>]*>歷史/);
  });
  it("純閱讀外框可返回、未完成操作外框阻擋返回", () => {
    const reading = renderToStaticMarkup(<AdminRecordShell title="查閱" onBack={vi.fn()}><p>唯讀</p></AdminRecordShell>);
    const blocked = renderToStaticMarkup(<AdminRecordShell title="原操作" blocked onBack={vi.fn()}><p>查原結果</p></AdminRecordShell>);
    expect(reading).not.toContain("操作尚未完成或結果待確認");
    expect(blocked).toContain("操作尚未完成或結果待確認");
    expect(blocked).toContain('disabled=""');
  });
});

describe("原物流／費用payload與草稿保留", () => {
  it("原表單不dirty；物流與費用模式的草稿各自判定", () => {
    const draft = shipmentEditForm(snapshot);
    expect(shipmentDraftDirty(snapshot, draft)).toBe(false);
    const edited = { ...draft, trackingNumberTW: "TW-NEW", totalCost: "150", feeAdjustNote: "人工核對" };
    expect(shipmentDraftDirty(snapshot, edited, "logistics")).toBe(true);
    expect(shipmentDraftDirty(snapshot, edited, "price")).toBe(true);
    expect(edited.trackingNumberTW).toBe("TW-NEW");
  });
  it("同一草稿切模式不混送費用与物流writer", () => {
    const draft = { ...shipmentEditForm(snapshot), trackingNumberTW: "TW-NEW", totalCost: "150", feeAdjustNote: "人工核對" };
    expect(buildShipmentEditPatch(snapshot, draft, "logistics")).toEqual({ id: 91, expectedRevision: 7, trackingNumberTW: "TW-NEW" });
    expect(buildShipmentEditPatch(snapshot, draft, "price")).toEqual({ id: 91, expectedRevision: 7, totalCost: 150, feeAdjustNote: "人工核對" });
    expect(draft.trackingNumberTW).toBe("TW-NEW");
  });
  it("已收貨、版本不明與付款轉換仍被原物流policy拒絕", () => {
    const draft = shipmentEditForm(snapshot);
    expect(() => buildShipmentEditPatch({ ...snapshot, completedAt: "2026-12-16" }, draft, "logistics")).toThrow("SHIPMENT_EDIT_STALE");
    expect(() => buildShipmentEditPatch({ ...snapshot, revision: 0 }, draft, "logistics")).toThrow("SHIPMENT_EDIT_STALE");
    expect(() => buildShipmentEditPatch(snapshot, { ...draft, status: "AWAITING_REVIEW" }, "logistics")).toThrow("SHIPMENT_STATUS_TRANSITION_INVALID");
    expect(isShipmentProofTransition("AWAITING_REVIEW", "PENDING")).toBe(true);
    expect(isShipmentProofTransition("PENDING", "PROCESSING")).toBe(false);
  });
  it("逐張已查紀錄保留，不因切下一張刪除先前ID", () => {
    expect(retainShipmentIds([91, 92], [93, 91])).toEqual([91, 92, 93]);
    expect(retainShipmentIds([91], [0, -1, NaN])).toEqual([91]);
  });
});
