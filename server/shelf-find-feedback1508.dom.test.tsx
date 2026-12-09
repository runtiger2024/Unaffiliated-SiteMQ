import React, { act } from "react";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Actual ReactDOM, page, PhotoScan/controller, Picker, PageScope and Radix controls.
// The new Overview child is independently covered; validate its controlled scope here.
// Mock external data/session/device boundaries. Never call a real API or decoder.
const h = vi.hoisted(() => ({
  rows: [] as any[], loading: false, fetching: false, error: null as any, result: null as any,
  history: [] as any[], scope: 1, receive: vi.fn(), receiveAsync: vi.fn(), create: vi.fn(),
  upload: vi.fn(), lookup: vi.fn(), decode: vi.fn(), invalidate: vi.fn(),
  media: vi.fn(), stop: vi.fn(), detect: vi.fn(), errorToast: vi.fn(), successToast: vi.fn(),
  frames: new Map<number, FrameRequestCallback>(), nextFrame: 0,
  receiveOptions: null as any, createOptions: null as any, snapshot: vi.fn(), snapshotCancel: vi.fn(),
}));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: 9001, role: "warehouse", permissions: [] } }) }));
vi.mock("@/pages/admin/v402WA/core", async () => {
  const { useRef, useEffect } = await import("react");
  return {
    useWASession: () => ({ accountId: h.scope, epoch: h.scope }),
    useWACurrent: () => {
      const token = h.scope, alive = useRef(true);
      useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
      return () => alive.current && token === h.scope;
    },
  };
});
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("@/components/WarehouseExceptionPanel", () => ({ WarehouseExceptionPanel: () => <aside>合成異常區</aside> }));
vi.mock("@/components/brand/FeatureArtwork", () => ({ FeatureEmpty: ({ children }: any) => <div>{children}</div> }));
vi.mock("@/components/warehouseOverview/WarehouseOverview", () => ({
  WarehouseOverview: ({ controlledWarehouseId }: { controlledWarehouseId: number | null }) => {
    expect(controlledWarehouseId).not.toBeUndefined();
    expect([null, ...h.rows.map(row => row.id)]).toContain(controlledWarehouseId);
    if (h.loading || h.fetching || h.error) expect(controlledWarehouseId).toBeNull();
    return <aside data-testid="controlled-overview" data-warehouse-id={controlledWarehouseId ?? "none"} />;
  },
}));
vi.mock("sonner", () => ({ toast: { error: h.errorToast, success: h.successToast, info: vi.fn() } }));
vi.mock("barcode-detector/ponyfill", () => ({ BarcodeDetector: class { detect = h.detect; } }));
vi.mock("@/lib/warehousePhotoScan", async original => ({ ...await original<any>(), scanLocalPhoto: h.decode }));
vi.mock("@/lib/trpc", () => {
  const utils = { warehouse: { scanLookup: { fetch: h.lookup }, intakeSnapshot: { fetch: h.snapshot, cancel: h.snapshotCancel }, todayHistory: { invalidate: h.invalidate } } };
  function api(parts: string[] = []): any {
    return new Proxy({}, { get(_target, key) {
      if (key === "useUtils") return () => utils;
      const route = parts.join(".");
      if (key === "useQuery") return (_input?: any, options?: any) => {
        if (route === "warehouse.selectableWarehouses") return { data: h.rows, isLoading: h.loading, isFetching: h.fetching, error: h.error, refetch: vi.fn() };
        if (route === "warehouse.scanLookup") return { data: options?.enabled ? h.result : undefined, isLoading: false };
        if (route === "warehouse.todayHistory") return { data: { data: h.history, total: h.history.length }, isLoading: false };
        if (route === "warehouse.searchUsers") return { data: [], isLoading: false };
        throw Error("UNSCRIPTED_QUERY:" + route);
      };
      if (key === "useMutation") return (options?: any) => {
        if (route === "warehouse.scanIn") { if (options) h.receiveOptions = options; return { mutate: h.receive, mutateAsync: h.receiveAsync, isPending: false }; }
        if (route === "warehouse.createAndScanIn") { h.createOptions = options; return { mutate: h.create, isPending: false }; }
        if (route === "warehouse.uploadPhoto") return { mutate: h.upload, isPending: false };
        throw Error("UNSCRIPTED_MUTATION:" + route);
      };
      return api([...parts, String(key)]);
    } });
  }
  return { trpc: api() };
});

const { JSDOM } = createRequire("/home/ubuntu/reports/warehouse-recipient-20261204-1027/tools/warehouse-ui/package.json")("jsdom");
const warehouse = { id: 19, code: "SYN-A", name: "合成 A 倉", recipient: "合成收件人", phone: "SYN_PHONE", postalCode: "", address: "合成地址", isDefault: true };
const second = { ...warehouse, id: 43, code: "SYN-B", name: "合成 B 倉", isDefault: false };
const pkg = { id: 82, trackingNumber: "SF123456789012", productName: "合成家具", quantity: 1, status: "IN_TRANSIT", userId: 9010, userName: "合成會員", userMemberNo: "QA9010", warehouseId: 19, shipmentId: null, warehouseRemark: "", shelfLocation: null };
const rasterResult = { metadata: { mime: "image/png", width: 320, height: 240, orientation: 1 }, candidates: [{ trackingNo: pkg.trackingNumber, format: "QR_CODE" }], rejectedCodes: 0 };
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; };
let dom: any, root: any, host: HTMLDivElement, createRoot: any, Scan: any, FullScan: any;
const saved = new Map<string, PropertyDescriptor | undefined>();
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/admin/warehouse-scan", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "HTMLButtonElement", "HTMLSelectElement", "HTMLVideoElement", "Element", "Node", "NodeFilter", "DocumentFragment", "Event", "MouseEvent", "KeyboardEvent", "CustomEvent", "MutationObserver", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "IS_REACT_ACT_ENVIRONMENT"]) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    const value = key === "IS_REACT_ACT_ENVIRONMENT" ? true : key === "requestAnimationFrame" ? ((cb: FrameRequestCallback) => { const id = ++h.nextFrame; h.frames.set(id, cb); return id; }) : key === "cancelAnimationFrame" ? ((id: number) => h.frames.delete(id)) : key === "getComputedStyle" ? dom.window.getComputedStyle.bind(dom.window) : dom.window[key];
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  Object.defineProperty(dom.window.navigator, "mediaDevices", { configurable: true, value: { getUserMedia: h.media } });
  dom.window.HTMLMediaElement.prototype.play = vi.fn(async () => {});
  for (const name of ["scrollIntoView", "setPointerCapture", "releasePointerCapture"]) dom.window.HTMLElement.prototype[name] = () => {};
  dom.window.HTMLElement.prototype.hasPointerCapture = () => false;
  ({ createRoot } = await import("react-dom/client"));
  ({ WarehouseScanContent: Scan, default: FullScan } = await import("../client/src/pages/admin/WarehouseScan"));
});
beforeEach(() => {
  vi.clearAllMocks(); h.frames.clear(); h.rows = [warehouse]; h.loading = false; h.fetching = false; h.error = null; h.scope = 1;
  h.result = { found: true, pkg: { ...pkg }, message: "已找到合成包裹，請核對" }; h.history = [];
  h.lookup.mockImplementation(async () => h.result); h.decode.mockResolvedValue(rasterResult);
  h.receiveAsync.mockResolvedValue(ack()); h.snapshot.mockResolvedValue(fresh());
  h.media.mockResolvedValue({ getTracks: () => [{ stop: h.stop }] }); h.detect.mockResolvedValue([]);
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("REAL_NETWORK_FORBIDDEN"); }));
});
afterEach(async () => { await act(async () => { root.unmount(); await new Promise(resolve => setTimeout(resolve, 10)); }); host.remove(); document.body.innerHTML = ""; vi.restoreAllMocks(); vi.unstubAllGlobals(); });
afterAll(() => { dom.window.close(); for (const [key, descriptor] of Array.from(saved)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key]; } });
async function drain() { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); }
async function mount(full = false) { await act(async () => root.render(full ? <FullScan /> : <Scan />)); await drain(); }
function button(label: string, scope: ParentNode = document): HTMLButtonElement {
  const el = Array.from(scope.querySelectorAll("button")).find(el => el.textContent?.trim() === label);
  if (!el) throw Error("BUTTON_NOT_FOUND:" + label); return el as HTMLButtonElement;
}
async function click(el: HTMLElement) { await act(async () => el.click()); await drain(); }
async function fill(el: HTMLInputElement, value: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(el, value); el.dispatchEvent(new dom.window.Event("input", { bubbles: true })); }); await drain();
}
async function selectWarehouse(value: string) { const el = host.querySelector("#scan-operation-warehouse") as HTMLSelectElement; await act(async () => { el.value = value; el.dispatchEvent(new dom.window.Event("change", { bubbles: true })); }); await drain(); }
const shelf = () => document.querySelector<HTMLInputElement>('input[aria-label="貨架位置"]')!;
const album = () => document.getElementById("photo-album-file") as HTMLInputElement;
async function file(files: File[] = [new dom.window.File(["synthetic"], "synthetic.png", { type: "image/png" })]) {
  const el = album(); await act(async () => { Object.defineProperty(el, "files", { configurable: true, value: files }); el.dispatchEvent(new dom.window.Event("change", { bubbles: true })); }); await drain();
}
async function reviewPhoto() { await file(); await click(button(pkg.trackingNumber + " · QR_CODE · 選此碼查詢")); }
async function checkPhoto() { await click(document.querySelector('.photo-consent input')!); }
async function manualQuery() { await click(button("手動輸入")); await fill(document.querySelector('[aria-label="手動物流單號"]')!, pkg.trackingNumber); await click(button("查詢")); }
async function camera() {
  await click(button("開啟相機掃描"));
  for (let i = 0; i < 20 && !document.querySelector(".warehouse-camera-overlay"); i++) await act(async () => { await new Promise(r => setTimeout(r, 5)); });
  expect(document.querySelector(".warehouse-camera-overlay")).toBeTruthy();
}
function noWrite() { expect(h.receive).not.toHaveBeenCalled(); expect(h.receiveAsync).not.toHaveBeenCalled(); expect(h.create).not.toHaveBeenCalled(); expect(h.upload).not.toHaveBeenCalled(); }


const committedAt = "2026-12-09T01:00:00.000Z";
const ack = (shelfLocation: string | null = "A區-03") => ({ success: true, packageId: pkg.id, warehouseId: 19, shelfLocation, committedAt, message: "server ACK" });
const fresh = (shelfLocation: string | null = "A區-03") => ({ ...pkg, status: "RECEIVED", shelfLocation, updatedAt: new Date(committedAt), sourceConfirmed: true });
describe("1508 real DOM truthful shelf save feedback", () => {
 it("new Overview receives only the parent's selected actual warehouse", async () => {
  h.rows = [warehouse, second]; await mount(true);
  expect(host.querySelector('[data-testid="controlled-overview"]')?.getAttribute("data-warehouse-id")).toBe("none");
  await selectWarehouse("19");
  expect(host.querySelector('[data-testid="controlled-overview"]')?.getAttribute("data-warehouse-id")).toBe("19");
  await selectWarehouse("43");
  expect(host.querySelector('[data-testid="controlled-overview"]')?.getAttribute("data-warehouse-id")).toBe("43");
  noWrite();
 });
 it.each(["photo", "normal"])("%s checking after ACK then persistent status and toast only after fresh proof", async mode => {
  const pending = deferred<any>(); h.snapshot.mockReturnValueOnce(pending.promise);
  await mount(); if (mode === "photo") { await reviewPhoto(); await fill(shelf(), " A區-03 "); await checkPhoto(); await click(button("人工確認此包裹入庫")); } else { await manualQuery(); await fill(shelf(), " A區-03 "); await click(button("確認入庫")); await act(async () => { void h.receiveOptions.onSuccess(ack(), h.receive.mock.calls[0][0]); }); await drain(); }
  expect(document.querySelector('[data-intake-phase="checking"]')).toBeTruthy(); expect(document.querySelector('.warehouse-intake-confirmed')).toBeNull(); expect(h.successToast).not.toHaveBeenCalled();
  await act(async () => pending.resolve(fresh())); await drain();
  const status = document.querySelector('.warehouse-intake-confirmed')!; expect(status.getAttribute("role")).toBe("status"); expect(status.getAttribute("aria-live")).toBe("polite"); expect(status.textContent).toBe("已入庫，貨架位置 A區-03 已保存"); expect(status.querySelector('.warehouse-intake-success-icon')).toBeTruthy(); expect(h.successToast).toHaveBeenCalledWith(status.textContent); expect(h.invalidate).toHaveBeenCalledOnce();
  await mount(); expect(document.querySelector('.warehouse-intake-confirmed')?.textContent).toBe(status.textContent);
 });
 it.each([null, "原A-01"])("omitted shelf %s clearly distinguishes unfilled and preserved", async shelfLocation => {
  h.result.pkg.shelfLocation=shelfLocation; h.receiveAsync.mockResolvedValueOnce(ack(shelfLocation)); h.snapshot.mockResolvedValueOnce(fresh(shelfLocation)); await mount(); await reviewPhoto(); await fill(shelf(), "　 "); await checkPhoto(); await click(button("人工確認此包裹入庫"));
  expect(h.receiveAsync.mock.calls[0][0]).not.toHaveProperty("shelfLocation"); expect(document.querySelector('.warehouse-intake-confirmed')?.textContent).toContain(shelfLocation ? "保留原有位置（本次未填）" : "貨架位置未填（本次省略，未改寫原位置）");
 });
 it.each([{sourceConfirmed:false},{status:"IN_TRANSIT"},{warehouseId:43},{id:99},{shelfLocation:"OTHER"},{updatedAt:new Date("2026-01-01")},{shipmentId:4}])("mismatch %j never succeeds or unlocks retry", async patch => {
  h.snapshot.mockResolvedValueOnce({...fresh(),...patch}); await mount(); await reviewPhoto(); await fill(shelf(),"A區-03"); await checkPhoto(); await click(button("人工確認此包裹入庫"));
  expect(document.querySelector('[data-intake-phase="unknown"]')?.textContent).toContain("不可重送");expect(document.querySelector('.warehouse-intake-confirmed')).toBeNull();expect(h.successToast).not.toHaveBeenCalled();expect(h.invalidate).not.toHaveBeenCalled();
  await click(button("清除本機辨識結果"));await fill(document.querySelector('#photo-manual-tracking')!,pkg.trackingNumber);await click(button("人工單號查詢（不入庫）"));expect(button("人工確認此包裹入庫").disabled).toBe(true);expect(h.receiveAsync).toHaveBeenCalledOnce();
 });
 it("malformed ACK never reads proof or emits success",async()=>{
  h.receiveAsync.mockResolvedValueOnce({success:true,message:"missing identity and commit"});await mount();await reviewPhoto();await checkPhoto();await click(button("人工確認此包裹入庫"));expect(h.snapshot).not.toHaveBeenCalled();expect(h.successToast).not.toHaveBeenCalled();expect(document.querySelector('[data-intake-phase="unknown"]')).toBeTruthy();
 });
 it("rejected request is readable unknown without retry",async()=>{
  h.receiveAsync.mockRejectedValueOnce(Error("FORBIDDEN"));await mount();await reviewPhoto();await checkPhoto();await click(button("人工確認此包裹入庫"));expect(document.querySelector('[data-intake-phase="unknown"]')?.textContent).toContain("請求遭拒");expect(h.successToast).not.toHaveBeenCalled();expect(h.receiveAsync).toHaveBeenCalledOnce();
 });
 it("normal unknown blocks retry after cancel and requery",async()=>{
  await mount();await manualQuery();await click(button("確認入庫"));await act(async()=>h.receiveOptions.onSuccess({success:false,message:"unknown"},h.receive.mock.calls[0][0]));await drain();expect(document.querySelector('[data-intake-phase="unknown"]')).toBeTruthy();expect(button("確認入庫").disabled).toBe(true);await click(button("取消"));await fill(document.querySelector('[aria-label="手動物流單號"]')!,pkg.trackingNumber);await click(button("查詢"));expect(button("確認入庫").disabled).toBe(true);expect(h.receive).toHaveBeenCalledOnce();expect(h.successToast).not.toHaveBeenCalled();
 });
 it("scope change while checking discards delayed success",async()=>{
  const pending=deferred<any>();h.snapshot.mockReturnValueOnce(pending.promise);await mount(true);await reviewPhoto();await fill(shelf(),"A區-03");await checkPhoto();await click(button("人工確認此包裹入庫"));h.scope=2;await mount(true);await act(async()=>pending.resolve(fresh()));await drain();expect(document.querySelector('.warehouse-intake-confirmed')).toBeNull();expect(h.successToast).not.toHaveBeenCalled();expect(h.invalidate).not.toHaveBeenCalled();
 });
 it("unmounted receive ignores late ACK and never starts proof read",async()=>{
  const pending=deferred<any>();h.receiveAsync.mockReturnValueOnce(pending.promise);await mount(true);await reviewPhoto();await checkPhoto();await click(button("人工確認此包裹入庫"));await act(async()=>root.render(<div>離開作業頁</div>));await act(async()=>pending.resolve(ack()));await drain();expect(h.snapshot).not.toHaveBeenCalled();expect(h.successToast).not.toHaveBeenCalled();expect(host.textContent).toBe("離開作業頁");
 });
 it("XSS-shaped shelf remains literal text",async()=>{
  const text='<img src=x onerror=alert(1)>';h.receiveAsync.mockResolvedValueOnce(ack(text));h.snapshot.mockResolvedValueOnce(fresh(text));await mount();await reviewPhoto();await fill(shelf(),text);await checkPhoto();await click(button("人工確認此包裹入庫"));expect(document.querySelector('.warehouse-intake-confirmed')?.textContent).toBe(`已入庫，貨架位置 ${text} 已保存`);expect(document.querySelector('.warehouse-intake-confirmed img')).toBeNull();
 });
 it("controls cannot hide behind trim",async()=>{
  await mount();await reviewPhoto();await fill(shelf(),'A\u200b');expect(button("人工確認此包裹入庫").disabled).toBe(true);expect(document.querySelector('[role="alert"]')?.textContent).toContain("控制字元");noWrite();
 });
 it("220ms animation respects reduced-motion and never steals camera focus",async()=>{
  const css=readFileSync(new URL('../client/src/pages/admin/warehouse-intake-mobile.css',import.meta.url),'utf8');expect(css).toContain('warehouse-shelf-ack 220ms');expect(css).toContain('prefers-reduced-motion: no-preference');expect(css).toContain('prefers-reduced-motion: reduce');expect(css).toContain('animation: none');expect(css).not.toMatch(/overflow(?:-x)?\s*:\s*(?:hidden|clip)|text-size-adjust|zoom\s*:/);await mount();await camera();const close=document.querySelector('[aria-label="關閉相機掃描"]') as HTMLButtonElement;close.focus();await mount();expect(document.activeElement).toBe(close);noWrite();
 });
 it("continuous recognition still requires human confirmation",async()=>{
  await mount();await click(document.querySelector('[role="switch"]')!);await manualQuery();expect(h.lookup).toHaveBeenCalled();expect(document.querySelector('.warehouse-intake-dialog')).toBeTruthy();noWrite();
 });
});
