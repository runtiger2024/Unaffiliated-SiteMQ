import React, { act } from "react";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Actual ReactDOM, page, PhotoScan/controller, Picker, PageScope and Radix controls.
// Mock only external data/session/device boundaries. Never call a real API or decoder.
const h = vi.hoisted(() => ({
  rows: [] as any[], loading: false, fetching: false, error: null as any, result: null as any,
  history: [] as any[], scope: 1, receive: vi.fn(), receiveAsync: vi.fn(), create: vi.fn(),
  upload: vi.fn(), lookup: vi.fn(), decode: vi.fn(), invalidate: vi.fn(),
  media: vi.fn(), stop: vi.fn(), detect: vi.fn(), errorToast: vi.fn(), successToast: vi.fn(),
  infoToast: vi.fn(),
  frames: new Map<number, FrameRequestCallback>(), nextFrame: 0,
  receiveOptions: null as any, createOptions: null as any,
  snapshot: vi.fn(), snapshotCancel: vi.fn(), savedAck: null as any,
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
    expect([null, ...h.rows.map(row => row.id)]).toContain(controlledWarehouseId);
    if (h.loading || h.fetching || h.error) expect(controlledWarehouseId).toBeNull();
    return <aside data-testid="controlled-overview" data-warehouse-id={controlledWarehouseId ?? "none"} />;
  },
}));
vi.mock("sonner", () => ({ toast: { error: h.errorToast, success: h.successToast, info: h.infoToast } }));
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

const { JSDOM } = createRequire(path.resolve(import.meta.dirname, "../../tools/warehouse-ui/package.json"))("jsdom");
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
  h.savedAck = null;
  h.receiveAsync.mockImplementation(async input => intakeAck(input));
  h.snapshotCancel.mockResolvedValue(undefined);
  h.snapshot.mockImplementation(async (input, options) => {
    expect(options).toEqual({ staleTime: 0 }); expect(h.snapshotCancel).toHaveBeenCalledWith(input);
    expect(input).toEqual({ packageId: h.savedAck.packageId, warehouseId: h.savedAck.warehouseId, committedAt: h.savedAck.committedAt });
    return { ...pkg, id: input.packageId, warehouseId: input.warehouseId, status: "RECEIVED", shelfLocation: h.savedAck.shelfLocation, updatedAt: new Date(input.committedAt), sourceConfirmed: true };
  });
  h.media.mockResolvedValue({ getTracks: () => [{ stop: h.stop }] }); h.detect.mockResolvedValue([]);
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("REAL_NETWORK_FORBIDDEN"); }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); document.body.innerHTML = ""; vi.restoreAllMocks(); vi.unstubAllGlobals(); });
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

function intakeAck(input: { packageId: number; warehouseId: number; shelfLocation?: string }) {
  return h.savedAck = { success: true, packageId: input.packageId, warehouseId: input.warehouseId, shelfLocation: input.shelfLocation ?? h.result.pkg?.shelfLocation ?? null, committedAt: "2026-12-09T01:00:00.000Z", message: "合成入庫成功" };
}

 describe("1209 real ReactDOM camera-first and shared album flow (offline)", () => {
  it("orders camera, device photo recognition, then today's intake and keeps sole-warehouse compact", async () => {
    await mount(); const camera = host.querySelector(".warehouse-camera-scan")!, photo = host.querySelector(".warehouse-photo-scan")!, history = host.querySelector(".warehouse-today-history")!;
    expect(camera.compareDocumentPosition(photo) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(photo.compareDocumentPosition(history) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.querySelector("select")).toBeNull(); expect(host.querySelector('[aria-label="目前作業倉庫"]')?.textContent).toContain(warehouse.name); noWrite();
  });
  it("camera album button synchronously clicks the single existing input after stopping stream/RAF/bulk; cancel preserves review", async () => {
    await mount(); await reviewPhoto(); await fill(shelf(), "A區-03"); await checkPhoto();
    const originalInput = album(), originalShelf = shelf(), listener = vi.fn(() => { expect(h.stop).toHaveBeenCalledOnce(); expect(h.frames.size).toBe(0); }); originalInput.addEventListener("click", listener);
    await click(document.querySelector('[role="switch"]')!); await camera();
    const chooser = button("從相簿選圖辨識", document.querySelector(".warehouse-camera-overlay")!);
    expect(chooser.getAttribute("aria-controls")).toBe(originalInput.id);
    await click(chooser); expect(listener).toHaveBeenCalledOnce(); expect(album()).toBe(originalInput); expect(shelf()).toBe(originalShelf);
    expect(document.querySelectorAll("#photo-album-file")).toHaveLength(1); expect(document.querySelector(".warehouse-camera-overlay")).toBeNull();
    expect(document.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("false");
    await file([]); expect(shelf().value).toBe("A區-03"); expect((document.querySelector('.photo-consent input') as HTMLInputElement).checked).toBe(true);
    expect(h.decode).toHaveBeenCalledOnce(); noWrite(); await camera(); expect(h.media).toHaveBeenCalledTimes(2);
  });
  it("selecting from the camera album stays in candidate/manual-review flow, never bulk auto intake", async () => {
    await mount(); await click(document.querySelector('[role="switch"]')!); await camera(); await click(button("從相簿選圖辨識")); await file();
    expect(h.decode).toHaveBeenCalledOnce(); expect(h.lookup).not.toHaveBeenCalled(); noWrite();
    await click(button(pkg.trackingNumber + " · QR_CODE · 選此碼查詢")); expect(h.lookup).toHaveBeenCalledOnce(); expect(button("人工確認此包裹入庫").disabled).toBe(true); noWrite();
  });
  it("closing camera ignores async detector result and cancels any further RAF", async () => {
    const pending = deferred<any>(); h.detect.mockReturnValueOnce(pending.promise); await mount(); await camera();
    const video = document.querySelector(".warehouse-camera-overlay video") as HTMLVideoElement;
    Object.defineProperty(video, "readyState", { configurable: true, value: 2 }); Object.defineProperty(video, "videoWidth", { configurable: true, value: 320 });
    const [id, tick] = Array.from(h.frames.entries())[0]; h.frames.delete(id);
    await act(async () => { tick(0); await Promise.resolve(); }); expect(h.detect).toHaveBeenCalledOnce();
    await click(button("從相簿選圖辨識")); await act(async () => pending.resolve([{ rawValue: pkg.trackingNumber, format: "code_128" }]));
    expect(h.frames.size).toBe(0); expect(document.querySelector('.warehouse-intake-dialog')).toBeNull(); expect(h.lookup).not.toHaveBeenCalled(); noWrite();
  });
  it("cancelling pending camera startup stops a late stream and allows reopen", async () => {
    const pending = deferred<any>(); h.media.mockReturnValueOnce(pending.promise); await mount(); await click(button("開啟相機掃描"));
    for (let i = 0; i < 20 && !h.media.mock.calls.length; i++) await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    await click(button("取消開啟相機")); const lateStop = vi.fn(); await act(async () => pending.resolve({ getTracks: () => [{ stop: lateStop }] }));
    expect(lateStop).toHaveBeenCalledOnce(); expect(document.querySelector('.warehouse-camera-overlay')).toBeNull(); noWrite(); await camera();
  });
  it("stopping bulk for album discards a pending bulk lookup instead of auto receiving", async () => {
    const pending = deferred<any>(); h.lookup.mockReturnValueOnce(pending.promise); await mount(); await click(document.querySelector('[role="switch"]')!); await manualQuery();
    expect(h.lookup).toHaveBeenCalledOnce(); await camera(); await click(button("從相簿選圖辨識")); await act(async () => pending.resolve(h.result)); noWrite();
  });
});

describe("1209 real ReactDOM optional shelf payload and truthful summaries", () => {
  it("normal confirmation initializes prior shelf, sends trim nonempty location and shows it in success", async () => {
    h.result.pkg.shelfLocation = "原A-01"; await mount(); await manualQuery(); expect(shelf().value).toBe("原A-01"); expect(shelf().placeholder).toBe("例如：A區-03"); expect(shelf().maxLength).toBe(160);
    await fill(shelf(), "  A區-03  "); expect(document.querySelector('.warehouse-shelf-summary')?.textContent).toContain("A區-03"); await click(button("確認入庫"));
    expect(h.receive).toHaveBeenCalledOnce(); const payload = h.receive.mock.calls[0][0]; expect(payload.shelfLocation).toBe("A區-03"); expect(payload.packageId).toBe(pkg.id); expect(h.create).not.toHaveBeenCalled();
    await act(async () => h.receiveOptions.onSuccess(intakeAck(payload), payload)); expect(h.successToast).toHaveBeenCalledWith("已入庫，貨架位置 A區-03 已保存"); expect(h.successToast).toHaveBeenCalledOnce(); expect(h.snapshot).toHaveBeenCalledOnce(); expect(document.querySelector('[data-intake-phase="confirmed"]')?.textContent).toContain("貨架位置 A區-03 已保存");
  });
  it.each([null, "原A-01"])("normal empty shelf omits property and preserves original %s", async original => {
    h.result.pkg.shelfLocation = original; await mount(); await manualQuery(); await fill(shelf(), "   "); await click(button("確認入庫")); expect(h.receive.mock.calls[0][0]).not.toHaveProperty("shelfLocation");
    if (original) expect(document.querySelector('.warehouse-shelf-summary')?.textContent).toContain(original);
  });
  it.each(["  B區-09  ", "   "])("unregistered arrival uses the same createAndScanIn, optional shelf %j, never user assignment", async value => {
    h.result = { found: false, pkg: null, message: "合成未預報" }; await mount(); await manualQuery(); await fill(shelf(), value); await click(button("登記到貨（待認領）"));
    expect(h.create).toHaveBeenCalledOnce(); const payload = h.create.mock.calls[0][0];
    if (value.trim()) expect(payload.shelfLocation).toBe("B區-09"); else expect(payload).not.toHaveProperty("shelfLocation");
    expect(payload).not.toHaveProperty("userId"); expect(payload.trackingNumber).toBe(pkg.trackingNumber); expect(h.receive).not.toHaveBeenCalled();
    await act(async () => h.createOptions.onSuccess({ success: true, message: "合成待認領保存" }, payload)); expect(h.infoToast).toHaveBeenCalledWith("伺服器已回覆到貨登記；包裹待認領，尚未入庫。貨架保存請查件確認，不可重送。"); expect(h.successToast).not.toHaveBeenCalled(); expect(h.snapshot).not.toHaveBeenCalled(); expect(document.querySelector('[data-intake-phase="confirmed"]')).toBeNull();
  });
  it("photo review initializes shelf, editing drops consent, trimmed shelf travels on original scanIn and appears in done summary", async () => {
    h.result.pkg.shelfLocation = "原A-01"; await mount(); await reviewPhoto(); expect(shelf().value).toBe("原A-01"); await checkPhoto(); await fill(shelf(), "  A區-03  ");
    expect(button("人工確認此包裹入庫").disabled).toBe(true); await checkPhoto(); await click(button("人工確認此包裹入庫"));
    expect(h.receiveAsync).toHaveBeenCalledOnce(); expect(h.receiveAsync).toHaveBeenCalledWith({ packageId: pkg.id, warehouseId: 19, shelfLocation: "A區-03" });
    expect(document.querySelector('.photo-review')?.textContent).toContain("貨架位置：A區-03"); expect(h.invalidate).toHaveBeenCalledOnce(); expect(h.upload).not.toHaveBeenCalled();
  });
  it("photo empty optional shelf omits field and keeps original in success", async () => {
    h.result.pkg.shelfLocation = "原A-01"; await mount(); await reviewPhoto(); await fill(shelf(), "   "); await checkPhoto(); await click(button("人工確認此包裹入庫"));
    expect(h.receiveAsync).toHaveBeenCalledWith({ packageId: pkg.id, warehouseId: 19 }); expect(document.querySelector('.photo-review')?.textContent).toContain("貨架位置：原A-01");
  });
  it("today history displays both recorded shelf and unfilled location", async () => {
    h.history = [{ ...pkg, updatedAt: new Date(), shelfLocation: "A區-03" }, { ...pkg, id: 83, trackingNumber: "SF123456789013", updatedAt: new Date(), shelfLocation: null }]; await mount();
    expect(document.querySelector('.warehouse-today-history')?.textContent).toContain("貨架位置：A區-03"); expect(document.querySelector('.warehouse-today-history')?.textContent).toContain("貨架位置：未填");
  });
  it("same-context rerenders do not wipe a typed shelf", async () => { await mount(); await reviewPhoto(); await fill(shelf(), "A區-03"); await mount(); expect(shelf().value).toBe("A區-03"); noWrite(); });
  it("photo length validation refuses a scripted 81-character shelf but accepts 80 after human review", async () => {
    await mount(); await reviewPhoto(); await fill(shelf(), "A".repeat(81)); expect(button("人工確認此包裹入庫").disabled).toBe(true); expect(host.textContent).toContain("貨架位置最多 80 個字元"); noWrite();
    await fill(shelf(), "A".repeat(80)); await checkPhoto(); await click(button("人工確認此包裹入庫")); expect(h.receiveAsync).toHaveBeenCalledWith({ packageId: pkg.id, warehouseId: 19, shelfLocation: "A".repeat(80) });
  });
  it("normal scripted overlength cannot send despite native maxlength, and whitespace remains optional", async () => {
    await mount(); await manualQuery(); await fill(shelf(), "A".repeat(81)); await click(button("確認入庫")); noWrite(); expect(h.errorToast).toHaveBeenCalledWith("貨架位置最多 80 個字元。");
    await fill(shelf(), "   "); await click(button("確認入庫")); expect(h.receive).toHaveBeenCalledOnce(); expect(h.receive.mock.calls[0][0]).not.toHaveProperty("shelfLocation");
  });
  it.each(["normal", "unregistered", "photo"])("%s shelf uses 80 Unicode code points, not UTF-16 units; 81 stays blocked", async mode => {
    if (mode === "unregistered") h.result = { found: false, pkg: null, message: "合成未預報" };
    await mount(); if (mode === "photo") await reviewPhoto(); else await manualQuery();
    expect(shelf().maxLength).toBe(160);
    const supplementary = String.fromCodePoint(0x20000);
    await fill(shelf(), supplementary.repeat(81));
    if (mode === "photo") expect(button("人工確認此包裹入庫").disabled).toBe(true);
    else await click(button(mode === "normal" ? "確認入庫" : "登記到貨（待認領）"));
    noWrite();
    await fill(shelf(), supplementary.repeat(80));
    if (mode === "photo") { await checkPhoto(); await click(button("人工確認此包裹入庫")); expect(h.receiveAsync).toHaveBeenCalledWith({ packageId: pkg.id, warehouseId: 19, shelfLocation: supplementary.repeat(80) }); }
    else { await click(button(mode === "normal" ? "確認入庫" : "登記到貨（待認領）")); const writer = mode === "normal" ? h.receive : h.create; expect(writer).toHaveBeenCalledOnce(); expect(writer.mock.calls[0][0].shelfLocation).toBe(supplementary.repeat(80)); }
    expect(h.upload).not.toHaveBeenCalled();
  });
  it("plain CSS supplies 44px, auto-height wrapping controls without text scaling hacks/clipping", async () => {
    await mount(); await manualQuery(); host.style.width = "240px"; host.style.fontSize = "200%";
    const css = readFileSync(new URL('../client/src/pages/admin/warehouse-intake-mobile.css', import.meta.url), 'utf8'); const photoCss = document.querySelector('.warehouse-photo-scan style')!.textContent!;
    for (const source of [css, photoCss]) { expect(source).toContain('min-height: 44px'); expect(source).toContain('height: auto'); expect(source).toContain('min-width: 0'); expect(source).not.toMatch(/overflow(?:-x)?\s*:\s*(?:hidden|clip)|text-size-adjust|textZoom|zoom\s*:/i); }
    expect(shelf().closest('.warehouse-shelf-field')).toBeTruthy(); noWrite();
  });
});

describe("1209 scope/warehouse and no-resend safety with real mounted UI", () => {
  it("photo warehouse change clears old shelf and consent while retaining cross-warehouse blocking", async () => {
    h.rows = [warehouse, second]; h.result.pkg.shelfLocation = "原A-01"; await mount(); await selectWarehouse("19"); await reviewPhoto(); await fill(shelf(), "A區-03"); await checkPhoto(); await selectWarehouse("43");
    expect(shelf().value).toBe(""); expect(document.querySelector('.photo-review')?.textContent).not.toContain("原A-01"); expect(button("人工確認此包裹入庫").disabled).toBe(true); expect(document.querySelector('[role="alert"]')?.textContent).toContain("禁止跨倉"); noWrite();
  });
  it("warehouse lookup error closes old normal form instead of carrying shelf into retry", async () => {
    await mount(); await manualQuery(); await fill(shelf(), "A區-03"); h.error = new Error("合成倉查詢失敗"); await mount();
    expect(document.querySelector('.warehouse-intake-dialog')).toBeNull(); expect((host.querySelector('#scan-operation-warehouse') as HTMLSelectElement).disabled).toBe(true); noWrite();
  });
  it("actual PageScope remount clears old shelf and ignores the previous account's async photo lookup", async () => {
    const pending = deferred<any>(); await mount(true); await reviewPhoto(); await fill(shelf(), "A區-03");
    h.lookup.mockReturnValueOnce(pending.promise); await fill(document.querySelector('#photo-manual-tracking')!, "SF123456789013"); await click(button("人工單號查詢（不入庫）"));
    h.scope = 2; await mount(true); expect(shelf()).toBeNull(); expect((document.querySelector('#photo-manual-tracking') as HTMLInputElement).value).toBe("");
    await act(async () => pending.resolve({ found: true, pkg: { ...pkg, shelfLocation: "舊帳戶位置" }, message: "late" })); expect(host.textContent).not.toContain("舊帳戶位置"); noWrite();
  });
  it("warehouse change ignores in-flight photo decode instead of reusing an old result", async () => {
    const pending = deferred<any>(); h.decode.mockReturnValueOnce(pending.promise); h.rows = [warehouse, second]; await mount(); await selectWarehouse("19"); await file(); await selectWarehouse("43"); await act(async () => pending.resolve(rasterResult));
    expect(host.textContent).not.toContain(pkg.trackingNumber + " · QR_CODE · 選此碼查詢"); expect(h.lookup).not.toHaveBeenCalled(); noWrite();
  });
  it("switching warehouse during receive discards late success and preserves no-resend after re-query", async () => {
    const pending = deferred<any>(); h.receiveAsync.mockReturnValueOnce(pending.promise); h.rows = [warehouse, second]; await mount(); await selectWarehouse("19"); await reviewPhoto(); await fill(shelf(), "A區-03"); await checkPhoto(); await click(button("人工確認此包裹入庫"));
    await selectWarehouse("43"); expect(host.textContent).toContain("上一筆送出結果未確認"); expect(shelf()).toBeNull(); await act(async () => pending.resolve({ success: true, message: "舊倉遲回成功" })); expect(host.textContent).not.toContain("舊倉遲回成功"); expect(h.invalidate).not.toHaveBeenCalled();
    await selectWarehouse("19"); await fill(document.querySelector('#photo-manual-tracking')!, pkg.trackingNumber); await click(button("人工單號查詢（不入庫）")); expect(button("人工確認此包裹入庫").disabled).toBe(true); expect(h.receiveAsync).toHaveBeenCalledOnce();
  });
  it("actual PageScope remount clears unregistered shelf and cannot pass it to the next account's create", async () => {
    h.result = { found: false, pkg: null, message: "合成未預報" }; await mount(true); await manualQuery(); await fill(shelf(), "A區-03"); h.scope = 2; await mount(true); expect(shelf()).toBeNull(); await manualQuery(); expect(shelf().value).toBe(""); await click(button("登記到貨（待認領）")); expect(h.create.mock.calls[0][0]).not.toHaveProperty("shelfLocation");
  });
  it("unknown photo submit cannot retry after reset and re-query, even with a new shelf", async () => {
    h.receiveAsync.mockResolvedValueOnce({ success: false, message: "unknown" }); await mount(); await reviewPhoto(); await fill(shelf(), "A區-03"); await checkPhoto(); await click(button("人工確認此包裹入庫"));
    expect(host.textContent).toContain("不可重送"); await click(button("清除本機辨識結果")); await fill(document.querySelector('#photo-manual-tracking')!, pkg.trackingNumber); await click(button("人工單號查詢（不入庫）"));
    await fill(shelf(), "新位置"); expect(button("人工確認此包裹入庫").disabled).toBe(true); expect(h.receiveAsync).toHaveBeenCalledOnce();
  });
  it.each([
    { status: "PENDING_REVIEW", userId: 9010, shipmentId: null },
    { status: "PENDING_INFO", userId: 9010, shipmentId: null },
    { status: "IN_TRANSIT", userId: 0, shipmentId: null },
    { status: "IN_TRANSIT", userId: 9010, shipmentId: 22 },
  ])("photo shelf cannot bypass original owner/status/shipment restrictions %j", async values => {
    h.result.pkg = { ...pkg, ...values }; await mount(); await reviewPhoto(); await fill(shelf(), "A區-03"); expect(button("人工確認此包裹入庫").disabled).toBe(true); await checkPhoto(); await click(button("人工確認此包裹入庫")); noWrite();
  });
});
