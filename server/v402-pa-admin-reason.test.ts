import { describe, expect, it, vi } from "vitest";
import { harness, apiHarness } from "./PA-admin-fixture";
import { shipmentPublicReasonCodes, shipmentPublicReasonCopy } from "../shared/shipmentCustomerGuidance";
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; };
const result = { shipmentId: 11, status: "DELIVERED", completion: { completedAt: "2026-11-16T15:00:00Z", completedBy: 99, completedByRole: "MEMBER", deliveredAt: "2026-11-16T14:00:00Z", revision: 10, canComplete: false } };
async function opened(status = "DELIVERED", grants = ["shipments"]) {
  const h = harness("shipments", { status, grants });
  await h.flush();
  const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11"));
  await row?.props.onPress?.(); await h.flush(); return h;
}
const label = (h: ReturnType<typeof harness>, name: string) => { const node = h.nodes().find((n: any) => n.props.accessibilityLabel === name); if (!node) throw Error("PA_MISSING_LABEL:" + name); return node; };
const click = async (h: ReturnType<typeof harness>, name: string) => { await label(h, name).props.onPress?.(); await h.flush(); };
const confirm = (h: ReturnType<typeof harness>, name: string) => h.alert.mock.calls.at(-1)?.[2]?.find(b => b.text === name)?.onPress;
const reason = async (h: ReturnType<typeof harness>) => { h.nodes().find((n: any) => n.type === "TextInput" && n.props.placeholder === "取消或退回原因（必填）")?.props.onChangeText?.("僅內部作業原因"); await h.flush(); };
describe("PA 管理真 /admin/shipments 詳情路由", () => {
  it("confirm dialog token-only account change blocks dispatch", async () => { const h = await opened(); await h.press("確認集運收貨完成"); h.setAccess("QA_SESSION_B"); await confirm(h, "確認完成")?.(); await h.flush(); expect(h.api.confirmShipmentComplete).not.toHaveBeenCalled(); expect(h.text()).toContain("登入狀態已變更"); });
  for (const mode of ["token", "unmount", "close"]) it(`late completion ${mode} cannot publish success or reload`, async () => { const h = await opened(), d = deferred<any>(); h.api.confirmShipmentComplete.mockReturnValueOnce(d.promise); await h.press("確認集運收貨完成"); let readCount = h.api.shipments.mock.calls.length; const p = confirm(h, "確認完成")?.(); await h.flush(); expect(h.api.confirmShipmentComplete).toHaveBeenCalledOnce(); if (mode === "token") h.setAccess("QA_SESSION_B"); if (mode === "unmount") h.unmount(); if (mode === "close") { h.focus(); await h.flush(); readCount = h.api.shipments.mock.calls.length; } d.resolve(result); await p; await h.flush(); expect(h.api.shipments.mock.calls.length).toBe(readCount); expect(h.text()).not.toContain("會員 #99"); expect(h.writes()).toBe(0); });
  it("dialog callback after unmount has no dispatch or React update", async () => { const h = await opened(); await h.press("確認集運收貨完成"); h.unmount(); await confirm(h, "確認完成")?.(); expect(h.api.confirmShipmentComplete).not.toHaveBeenCalled(); expect(h.writes()).toBe(0); });
  it("same-account double callback single-flights and preserves first actor/time", async () => { const h = await opened(), d = deferred<any>(); h.api.confirmShipmentComplete.mockReturnValueOnce(d.promise); await h.press("確認集運收貨完成"); const callback = confirm(h, "確認完成"); const p = callback?.(); await h.flush(); await callback?.(); expect(h.api.confirmShipmentComplete).toHaveBeenCalledOnce(); d.resolve(result); await p; await h.flush(); expect(h.text()).toContain("會員 #99"); });
  it("no permission offers no detail/write/public reason options", async () => { const h = harness("shipments", { grants: ["mall_orders"] }); await h.flush(); expect(h.api.shipments).not.toHaveBeenCalled(); expect(h.api.confirmShipmentComplete).not.toHaveBeenCalled(); expect(h.nodes().some((n: any) => n.props.accessibilityLabel === "客戶可見退回原因：REVIEW_RETURNED")).toBe(false); });
  for (const selected of [false, true]) it(`controlled reject reason is explicit only: ${selected}`, async () => { const h = await opened("PENDING"); (h.api as any).returnShipment = vi.fn(async () => ({ success: true })); await reason(h); if (selected) await click(h, "客戶可見退回原因：REVIEW_RETURNED"); await h.press("受控退回"); expect((h.api as any).returnShipment).not.toHaveBeenCalled(); await confirm(h, "確認退回")?.(); await h.flush(); expect((h.api as any).returnShipment.mock.calls[0]).toEqual([11, "僅內部作業原因", ...(selected ? ["REVIEW_RETURNED"] : [])]); });
  for (const selected of [false, true]) it(`controlled cancel reason is explicit only: ${selected}`, async () => { const h = await opened("PENDING"); (h.api as any).batchCancelShipments = vi.fn(async () => ({ cancelled: [11], skipped: [] })); await reason(h); if (selected) await click(h, "客戶可見取消原因：CUSTOMER_REQUEST_CANCEL"); await h.press("取消並釋放包裹"); await confirm(h, "確認送出")?.(); await h.flush(); expect((h.api as any).batchCancelShipments.mock.calls[0]).toEqual([[11], "僅內部作業原因", ...(selected ? ["CUSTOMER_REQUEST_CANCEL"] : [])]); });
  it("draft reason change after Alert invalidates old controlled callback", async () => { const h = await opened("PENDING"); (h.api as any).returnShipment = vi.fn(); await reason(h); await h.press("受控退回"); const callback = confirm(h, "確認退回"); await click(h, "客戶可見退回原因：REVIEW_RETURNED"); await callback?.(); expect((h.api as any).returnShipment).not.toHaveBeenCalled(); });
  it("switch detail resets public choices; raw internal reason never auto-selects", async () => { const h = await opened("PENDING"); await click(h, "客戶可見退回原因：REVIEW_RETURNED"); await h.press("關閉"); const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11")); await row?.props.onPress?.(); await h.flush(); expect(label(h, "客戶可見退回原因：不公開").props.accessibilityState).toMatchObject({ selected: true }); });
  it("displayed controlled preview uses exact existing shared schema copy", async () => { const h = await opened("PENDING"); await click(h, "客戶可見退回原因：REVIEW_RETURNED"); await click(h, "客戶可見取消原因：CUSTOMER_REQUEST_CANCEL"); expect(h.text()).toContain(shipmentPublicReasonCopy.REVIEW_RETURNED); expect(h.text()).toContain(shipmentPublicReasonCopy.CUSTOMER_REQUEST_CANCEL); expect(shipmentPublicReasonCodes).toHaveLength(4); });
});

describe("PA 管理真授權 API 契約", () => {
  it("completion dispatch locks dialog original access before any permission or write", async () => {
    const h = apiHarness(["shipments"]);
    h.setAccess("QA_API_SESSION_B");
    await expect((h.subject.adminApi.confirmShipmentComplete as any)({ shipmentId: 11, expectedRevision: 9, requestKey: "pa_original_key" }, "QA_API_SESSION")).rejects.toMatchObject({ code: "SESSION_CHANGED" });
    expect(h.calls).toHaveLength(0);
  });
  it("controlled reject and cancel retain correct backend envelope and explicit codes", async () => {
    const h = apiHarness(["shipments"]);
    h.responses.push({ path: "admin.shipments.reject", value: { success: true } });
    await h.subject.adminApi.returnShipment(11, "只供內部", "REVIEW_RETURNED");
    expect(h.calls.at(-1)).toMatchObject({ path: "admin.shipments.reject", method: "POST", input: { id: 11, returnReason: "只供內部", publicReasonCode: "REVIEW_RETURNED" } });
    h.responses.push({ path: "admin.shipments.batchCancel", value: { cancelled: [11], skipped: [] } });
    await h.subject.adminApi.batchCancelShipments([11], "只供內部", "CUSTOMER_REQUEST_CANCEL");
    expect(h.calls.at(-1)).toMatchObject({ path: "admin.shipments.batchCancel", method: "POST", input: { ids: [11], reason: "只供內部", publicReasonCode: "CUSTOMER_REQUEST_CANCEL" } });
  });
});

describe("PA 完整枚舉及單筆／批量接線", () => {
  it("unchanged status has no guessed logistics reason", async () => { const h = await opened("PROCESSING"); expect(h.nodes().some((n: any) => /海關隨機查驗|物流安排調整/.test(n.props.label ?? ""))).toBe(false); });
  for (const [from, to, choice, code] of [["PROCESSING", "海關查驗中", "海關隨機查驗", "CUSTOMS_RANDOM_INSPECTION"], ["PENDING", "已轉海快，待裝櫃", "物流安排調整", "LOGISTICS_REARRANGEMENT"]]) it(`actual transition ${code} includes exact selected schema code only`, async () => {
    const h = await opened(from); (h.api as any).updateShipmentStatus = vi.fn(async () => ({ success: true }));
    await h.press(to); await h.press(choice);
    expect(h.text()).toContain(shipmentPublicReasonCopy[code as keyof typeof shipmentPublicReasonCopy]);
    await h.press("儲存並依規則通知"); expect((h.api as any).updateShipmentStatus.mock.calls[0][0]).toMatchObject({ id: 11, expectedRevision: 9, publicReasonCode: code });
  });
  it("changing target to incompatible status clears previous selected public code", async () => {
    const h = await opened("PROCESSING"); (h.api as any).updateShipmentStatus = vi.fn(async () => ({ success: true }));
    await h.press("海關查驗中"); await h.press("海關隨機查驗"); await h.press("台灣派送中");
    expect(h.text()).not.toContain(shipmentPublicReasonCopy.CUSTOMS_RANDOM_INSPECTION);
    await h.press("儲存並依規則通知"); expect((h.api as any).updateShipmentStatus.mock.calls[0][0]).not.toHaveProperty("publicReasonCode");
  });
  it("batch controlled cancellation carries explicit existing CUSTOMER_REQUEST_CANCEL", async () => {
    const h = harness("shipments", { status: "PENDING" }); (h.api as any).batchCancelShipments = vi.fn(async () => ({ cancelled: [11], skipped: [] })); await h.flush();
    await h.press("選取供批量作業"); h.nodes().find((n: any) => n.type === "TextInput" && n.props.placeholder === "請說明取消原因；後端將逐筆驗證")?.props.onChangeText?.("只供內部"); await h.flush();
    await click(h, "批量取消公開原因：CUSTOMER_REQUEST_CANCEL"); await h.press("取消並釋放包裹"); await confirm(h, "確認送出")?.(); await h.flush();
    expect((h.api as any).batchCancelShipments.mock.calls[0]).toEqual([[11], "只供內部", "CUSTOMER_REQUEST_CANCEL"]);
  });
  it("failed controlled write keeps selection but never claims applied public event", async () => {
    const h = await opened("PENDING"); (h.api as any).returnShipment = vi.fn(async () => { throw Error("PRIVATE_DB_ERROR"); }); await reason(h); await click(h, "客戶可見退回原因：REVIEW_RETURNED"); await h.press("受控退回"); await confirm(h, "確認退回")?.(); await h.flush();
    expect((h.api as any).returnShipment).toHaveBeenCalledOnce(); expect(h.text()).toContain("結果待確認"); expect(h.text()).not.toContain("PRIVATE_DB_ERROR"); expect(h.text()).not.toContain("後端已確認本次寫入");
  });
  for (const grants of [[], ["mall_orders"], ["warehouse_scan"], ["invoices"]]) it(`original completion permission remains closed ${grants}`, async () => {
    const h = apiHarness(grants); await expect(h.subject.adminApi.confirmShipmentComplete({ shipmentId: 11, requestKey: "pa_denied_key", expectedRevision: 9 }, "QA_API_SESSION")).rejects.toMatchObject({ status: 403 }); expect(h.calls.every(c => c.path === "adminRoles.myPermissions")).toBe(true);
  });
});
