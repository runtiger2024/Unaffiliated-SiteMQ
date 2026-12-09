import React, { act } from "react";
import { createRequire } from "node:module";
import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it, vi } from "vitest";
const { JSDOM } = createRequire(import.meta.url)("../../tools/warehouse-ui/node_modules/jsdom");
const h = vi.hoisted(() => ({ accountId: 11, epoch: 1, warehouses: {} as any, detail: {} as any, detailInputs: [] as any[], search: vi.fn(), find: vi.fn(), receipt: vi.fn(), write: vi.fn(), refetch: vi.fn(), reset: vi.fn(), utils: null as any }));
vi.mock("../client/src/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: h.accountId ? { id: h.accountId } : null, sessionScope: { epoch: h.epoch } }) }));
vi.mock("../client/src/components/warehouseOperations/completionTrpc", () => ({ warehouseCompletionTrpc: {
  useUtils: () => h.utils, warehouseCompletion: {
    warehouses: { useQuery: () => h.warehouses },
    searchPackages: { useQuery: (input: any) => ({ refetch: async () => ({ data: await h.search(input, { staleTime: 0 }) }) }) },
    pickingDetail: { useQuery: (input: any, options: any) => { h.detailInputs.push({ input, options }); return { refetch: h.refetch, ...h.detail }; } },
    pickingWrite: { useMutation: () => ({ mutateAsync: h.write, isPending: false }) },
  },
} }));
vi.mock("../client/src/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock("../client/src/components/brand/FeatureArtwork", () => ({ FeatureHero: ({ title, description }: any) => <header>{title}{description}</header>, FeatureEmpty: ({ children }: any) => <aside>{children}</aside> }));
vi.mock("../client/src/lib/trpc", () => {
  const utils = { warehouse: { shelfSearch: { cancel: async () => h.reset(), reset: async () => h.reset(), fetch: () => { throw Error("UNSCRIPTED_SHELF_SEARCH"); } } } };
  return { trpc: { useUtils: () => utils } };
});
vi.mock("../client/src/components/warehouseOverview/WarehouseOverview", () => ({
  WarehouseOverview: ({ controlledWarehouseId }: { controlledWarehouseId: number | null }) => {
    expect([null, ...(h.warehouses.data ?? []).map((row: any) => row.id)]).toContain(controlledWarehouseId);
    if (h.warehouses.isLoading || h.warehouses.isFetching || h.warehouses.error || h.warehouses.isPlaceholderData || h.warehouses.isFetchedAfterMount === false) expect(controlledWarehouseId).toBeNull();
    return <aside data-testid="controlled-overview" data-warehouse-id={controlledWarehouseId ?? "none"} />;
  },
}));
const A = { id: 41, name: "合成A倉", code: "A", isDefault: false }, B = { id: 62, name: "合成B倉", code: "B", isDefault: true };
const fresh = (data: any) => ({ data, error: null, isError: false, isLoading: false, isPending: false, isFetching: false, isPlaceholderData: false, isFetchedAfterMount: true });
const detailData = (warehouseId = A.id, shipmentId = 101, task: any = null) => ({ warehouseId, shipmentId, shipmentNo: `SYN-${shipmentId}`, shipmentRevision: 7, task, boxCount: 1 });
const boxTask = () => ({ warehouseId: A.id, shipmentId: 101, revision: 3, state: "OPEN", boxes: [{ boxId: 81, sourceBoxNumber: 1, trackingNumber: "SYN-TRACK", label: "BOX-A-1", state: "PENDING" }] });
const results = (warehouseId = A.id) => ({ warehouse: { id: warehouseId }, total: 1, page: 1, hasMore: false, data: [{ id: 1, trackingNumber: "SYN-OLD-PACKAGE", userMemberNo: "RP6008000", userName: "合成會員", productName: "測試包裹", status: "PENDING" }] });
const deferred = () => { let resolve!: (v: any) => void, reject!: (e: any) => void; const promise = new Promise<any>((r, j) => { resolve = r; reject = j; }); return { promise, resolve, reject }; };
let dom: any, root: any, host: HTMLDivElement, createRoot: any, Find: any, Picking: any;
const saved = new Map<string, PropertyDescriptor | undefined>();
async function drain() { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); }
async function render(kind: "find" | "pick" = "find") { await act(async () => root.render(kind === "find" ? <Find /> : <Picking accountId={h.accountId} />)); await drain(); }
function button(text: string) { const el = Array.from(host.querySelectorAll("button")).find(b => b.textContent?.trim() === text); if (!el) throw Error("Missing button " + text); return el as HTMLButtonElement; }
async function click(text: string) { await act(async () => button(text).click()); await drain(); }
async function input(label: string, value: string) { const el = host.querySelector(`[aria-label="${label}"]`) as HTMLInputElement; if (!el) throw Error("Missing input " + label); await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(el, value); el.dispatchEvent(new dom.window.Event("input", { bubbles: true })); }); await drain(); }
async function select(label: string, value: number) { const el = host.querySelector(`[aria-label="${label}"]`) as HTMLSelectElement; await act(async () => { el.value = String(value); el.dispatchEvent(new dom.window.Event("change", { bubbles: true })); }); await drain(); }
async function enter(label: string) { await act(async () => host.querySelector(`[aria-label="${label}"]`)!.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }))); await drain(); }
async function load() { await render("pick"); await input("揀貨集運單", "SYN-101"); await click("讀取原單"); }
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:4312/", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "DocumentFragment", "Event", "MouseEvent", "MutationObserver", "getComputedStyle", "sessionStorage", "IS_REACT_ACT_ENVIRONMENT"]) { saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : dom.window[key] }); }
  ({ createRoot } = await import("react-dom/client")); ({ default: Find } = await import("../client/src/pages/admin/WarehouseFind")); ({ PickingPanel: Picking } = await import("../client/src/components/warehouseOperations/PickingPanel"));
});
beforeEach(() => {
  for (const fn of [h.search, h.find, h.receipt, h.write, h.refetch, h.reset]) fn.mockReset();
  h.accountId = 11; h.epoch = 1; h.warehouses = fresh([A]); h.detail = fresh(undefined); h.detailInputs = [];
  h.search.mockResolvedValue(results()); h.find.mockResolvedValue({ shipmentId: 101 }); h.receipt.mockResolvedValue({ state: "UNKNOWN" }); h.write.mockResolvedValue({ state: "CONFIRMED" });
  h.utils = { warehouseCompletion: { searchPackages: { fetch: h.search, reset: h.reset, cancel: h.reset }, warehouses: { reset: h.reset }, findPickingShipment: { fetch: h.find }, pickingReceipt: { fetch: h.receipt }, pickingDetail: { reset: h.reset }, invalidate: h.reset } };
  sessionStorage.clear(); host = document.createElement("div"); document.body.append(host); root = createRoot(host); vi.stubGlobal("fetch", vi.fn(() => { throw Error("REAL_NETWORK_FORBIDDEN"); }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
afterAll(() => { dom.window.close(); for (const [key, descriptor] of Array.from(saved)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key]; } });

describe("1204 sole authorized warehouse real ReactDOM context", () => {
  it("single A has no warehouse select and query uses A without an effect/default", async () => {
    await render(); expect(host.querySelector('select[aria-label="查件作業倉"]')).toBeNull(); expect(host.querySelector('[aria-label="查件目前作業倉"]')?.textContent).toBe("作業倉：合成A倉");
    await input("會員編號、姓名或物流單號", " RP6008000 "); await click("查詢");
    expect(h.search).toHaveBeenCalledWith({ warehouseId: 41, keyword: "RP6008000", field: "all", page: 1, limit: 20 }, { staleTime: 0 });
    expect(host.textContent).toContain("SYN-OLD-PACKAGE");
  });
  it("multi ignores default B and first A until explicitly selected", async () => {
    h.warehouses = fresh([A, B]); await render(); expect((host.querySelector('[aria-label="查件作業倉"]') as HTMLSelectElement).value).toBe("0");
    await input("會員編號、姓名或物流單號", "RP6008000"); await enter("會員編號、姓名或物流單號"); expect(h.search).not.toHaveBeenCalled();
    await select("查件作業倉", B.id); await click("查詢"); expect(h.search.mock.calls[0][0].warehouseId).toBe(B.id);
  });
  it.each(["missing", "empty", "loading", "error", "refetch", "placeholder", "cached-before-mount"])("%s warehouse data blocks query despite cached A", async mode => {
    h.warehouses = mode === "missing" ? fresh(undefined) : mode === "empty" ? fresh([]) : { ...fresh([A]), ...(mode === "loading" ? { isLoading: true } : mode === "error" ? { error: Error("SYN-failed"), isError: true } : mode === "refetch" ? { isFetching: true } : mode === "placeholder" ? { isPlaceholderData: true } : { isFetchedAfterMount: false }) };
    await render(); await input("會員編號、姓名或物流單號", "RP6008000"); expect(button("查詢").disabled).toBe(true); await enter("會員編號、姓名或物流單號"); expect(h.search).not.toHaveBeenCalled();
  });
  it("clear, warehouse change and account remount reject late search responses", async () => {
    const late = deferred(); h.search.mockReturnValueOnce(late.promise); await render(); await input("會員編號、姓名或物流單號", "RP6008000"); await click("查詢");
    await act(async () => (host.querySelector('[aria-label="清除物流單號"]') as HTMLButtonElement).click()); late.resolve(results()); await drain(); expect(host.textContent).not.toContain("SYN-OLD-PACKAGE");
    await input("會員編號、姓名或物流單號", "RP6008000"); await click("查詢"); expect(host.textContent).toContain("SYN-OLD-PACKAGE"); h.warehouses = fresh([B]); await render(); expect(host.textContent).not.toContain("SYN-OLD-PACKAGE");
    h.accountId = 22; h.epoch++; await render(); expect((host.querySelector('[aria-label="會員編號、姓名或物流單號"]') as HTMLInputElement).value).toBe("");
  });
  it("refetch loses old multi choice and returning A cannot revive its old search", async () => {
    h.warehouses = fresh([A, B]); await render(); await select("查件作業倉", A.id); await input("會員編號、姓名或物流單號", "RP6008000"); await click("查詢");
    h.warehouses = { ...fresh([A, B]), isFetching: true }; await render(); expect(host.textContent).not.toContain("SYN-OLD-PACKAGE"); h.warehouses = fresh([A, B]); await render(); expect((host.querySelector('[aria-label="查件作業倉"]') as HTMLSelectElement).value).toBe("0");
  });
  it("single A picking has no select; lookup and CREATE use same authorized subject", async () => {
    h.detail = fresh(detailData()); await load(); expect(host.querySelector('select[aria-label="揀貨作業倉"]')).toBeNull(); expect(h.find).toHaveBeenCalledWith({ warehouseId: A.id, shipmentNo: "SYN-101" });
    await click("建立逐箱揀貨清單（不自動完成）"); expect(h.write.mock.calls[0][0]).toMatchObject({ warehouseId: A.id, shipmentId: 101, action: "CREATE", expectedRevision: 7, expectedTaskRevision: 0 }); expect(h.write).toHaveBeenCalledOnce(); expect(host.textContent).toContain("這不是出庫或裝櫃放行");
  });
  it("picking multi also requires manual choice and refetch/error/zero block writes", async () => {
    h.warehouses = fresh([A, B]); h.detail = fresh(detailData(B.id)); await render("pick"); await input("揀貨集運單", "SYN-101"); await enter("揀貨集運單"); expect(h.find).not.toHaveBeenCalled();
    await select("揀貨作業倉", B.id); await click("讀取原單"); expect(h.find.mock.calls[0][0].warehouseId).toBe(B.id);
    for (const next of [{ ...fresh([A, B]), isFetching: true }, { ...fresh([A, B]), error: Error("SYN-error") }, fresh([])]) { h.warehouses = next; await render("pick"); expect(host.textContent).not.toContain("建立逐箱揀貨清單（不自動完成）"); await enter("揀貨集運單"); }
    expect(h.find).toHaveBeenCalledOnce(); expect(h.write).not.toHaveBeenCalled();
  });
  it("late A lookup cannot attach A shipment to B, including A to B to A", async () => {
    const late = deferred(); h.find.mockReturnValueOnce(late.promise); h.detail = fresh(detailData()); await load(); h.warehouses = fresh([B]); await render("pick"); h.warehouses = fresh([A]); await render("pick");
    late.resolve({ shipmentId: 101 }); await drain(); expect(host.querySelector("h3")).toBeNull(); expect(h.detailInputs.at(-1).input.shipmentId).toBe(0); expect(h.write).not.toHaveBeenCalled();
  });
  it("editing/clearing shipment text invalidates late lookup", async () => {
    const late = deferred(); h.find.mockReturnValueOnce(late.promise); h.detail = fresh(detailData()); await load(); await input("揀貨集運單", ""); late.resolve({ shipmentId: 101 }); await drain(); expect(host.querySelector("h3")).toBeNull();
  });
  it("unmount/account change ignores late lookup and does not carry physical checks", async () => {
    const late = deferred(); h.find.mockReturnValueOnce(late.promise); h.detail = fresh(detailData()); await load(); h.accountId = 22; await render("pick"); late.resolve({ shipmentId: 101 }); await drain(); expect(host.querySelector("h3")).toBeNull(); expect((host.querySelector('[aria-label="揀貨集運單"]') as HTMLInputElement).value).toBe(""); expect(h.write).not.toHaveBeenCalled();
  });
  it.each(["wrong-warehouse", "wrong-shipment", "fetching", "error", "placeholder"])("old detail %s cannot become new-warehouse write data", async mode => {
    h.detail = fresh(detailData()); await load(); h.warehouses = fresh([B]); await render("pick"); await input("揀貨集運單", "SYN-202"); h.find.mockResolvedValue({ shipmentId: 202 });
    h.detail = { ...fresh(detailData(mode === "wrong-warehouse" ? A.id : B.id, mode === "wrong-shipment" ? 101 : 202)), ...(mode === "fetching" ? { isFetching: true } : mode === "error" ? { error: Error("SYN-detail-failed") } : mode === "placeholder" ? { isPlaceholderData: true } : {}) };
    await click("讀取原單"); expect(host.textContent).not.toContain("建立逐箱揀貨清單（不自動完成）"); expect(h.write).not.toHaveBeenCalled();
  });
  it("manual confirmation still requires deliberate real-box checkbox and four-character reason; no automatic COMPLETE", async () => {
    h.detail = fresh(detailData(A.id, 101, boxTask())); await load(); expect((host.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(false); expect(button("全部原箱核對完成").disabled).toBe(true);
    await click("保存人工實物核對"); await input("原箱1說明", "已核對實物"); await click("保存人工實物核對"); expect(h.write).not.toHaveBeenCalled();
    await act(async () => (host.querySelector('input[type="checkbox"]') as HTMLInputElement).click()); await click("保存人工實物核對"); expect(h.write.mock.calls[0][0]).toMatchObject({ warehouseId: A.id, shipmentId: 101, action: "MANUAL_CONFIRM", boxId: 81, physicallyChecked: true, reason: "已核對實物", expectedTaskRevision: 3 }); expect(h.write).toHaveBeenCalledOnce();
  });
  it("unknown write remains pending, recovery queries original A even when current sole B; never resends", async () => {
    h.write.mockRejectedValue(Error("SYN-network-unknown")); h.detail = fresh(detailData()); await load(); await click("建立逐箱揀貨清單（不自動完成）"); const pending = JSON.parse(sessionStorage.getItem("warehouse_picking_pending_11")!); expect(pending.warehouseId).toBe(A.id);
    h.warehouses = fresh([B]); await render("pick"); await click("查詢上次操作結果（不重送）"); expect(h.receipt).toHaveBeenCalledWith(pending); expect(sessionStorage.getItem("warehouse_picking_pending_11")).not.toBeNull(); expect(h.write).toHaveBeenCalledOnce();
    h.receipt.mockResolvedValue({ state: "CONFIRMED" }); await click("查詢上次操作結果（不重送）"); expect(sessionStorage.getItem("warehouse_picking_pending_11")).toBeNull(); expect(h.write).toHaveBeenCalledOnce();
  });
  it("stored pending recovery works with missing warehouse data and unreadable records fail closed", async () => {
    const pending = { warehouseId: A.id, shipmentId: 101, operationKey: "pick_previous_synthetic_123456" }; sessionStorage.setItem("warehouse_picking_pending_11", JSON.stringify(pending)); h.warehouses = fresh(undefined); await render("pick"); await click("查詢上次操作結果（不重送）"); expect(h.receipt).toHaveBeenCalledWith(pending); expect(h.write).not.toHaveBeenCalled();
    h.accountId = 22; sessionStorage.setItem("warehouse_picking_pending_22", "broken"); await render("pick"); await click("查詢上次操作結果（不重送）"); expect(h.receipt).toHaveBeenCalledOnce(); expect(host.textContent).toContain("上次作業紀錄無法讀取");
  });
  it("late search from A cannot appear after warehouse change or account remount", async () => {
    const late = deferred(); h.search.mockReturnValueOnce(late.promise); await render(); await input("會員編號、姓名或物流單號", "RP6008000"); await click("查詢");
    h.warehouses = fresh([B]); await render(); late.resolve(results()); await drain(); expect(host.textContent).not.toContain("SYN-OLD-PACKAGE");
    const accountLate = deferred(); h.search.mockReturnValueOnce(accountLate.promise); await click("查詢"); h.accountId = 22; h.epoch++; await render(); accountLate.resolve(results(B.id)); await drain(); expect(host.textContent).not.toContain("SYN-OLD-PACKAGE");
  });
  it("late failed lookup after actual unmount does not update a newly mounted panel", async () => {
    const late = deferred(); h.find.mockReturnValueOnce(late.promise); h.detail = fresh(detailData()); await load(); await act(async () => root.render(null)); await render("pick"); late.reject(Error("SYN-late-failure")); await drain();
    expect(host.querySelector("h3")).toBeNull(); expect(host.querySelector('[role="status"]')).toBeNull(); expect(h.write).not.toHaveBeenCalled();
  });
  it("empty box scan and short missing reason cannot write or auto-complete", async () => {
    h.detail = fresh(detailData(A.id, 101, boxTask())); await load(); await click("核對掃描原箱"); await input("原箱1說明", "缺件"); await click("登記缺件異常"); expect(h.write).not.toHaveBeenCalled(); expect(button("全部原箱核對完成").disabled).toBe(true);
  });

});
