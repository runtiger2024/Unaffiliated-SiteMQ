import React, { act } from "react";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicWarehouse } from "../shared/warehouse";

// Real ReactDOM/jsdom, real page, Picker, photo controller and Radix controls.
// Only external/session/data/media boundaries are mocked; no hook-position injection.
const h = vi.hoisted(() => ({
  rows: [] as any[], loading: false, fetching: false, placeholder: false, fetched: true, error: null as any, lookupResult: null as any,
  receive: vi.fn(), receiveAsync: vi.fn(), create: vi.fn(), upload: vi.fn(), lookupFetch: vi.fn(),
  query: vi.fn(), decode: vi.fn(), invalidate: vi.fn(), refetch: vi.fn(),
  getUserMedia: vi.fn(), stopTrack: vi.fn(), detect: vi.fn(), toastError: vi.fn(),
  snapshot: vi.fn(), snapshotCancel: vi.fn(), savedAck: null as any,
}));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: 9001, role: "warehouse", permissions: [] } }) }));
vi.mock("@/pages/admin/v402WA/core", () => ({ useWACurrent: () => () => true }));
vi.mock("@/pages/admin/v402WA/PageScope", () => ({ WAPageScope: ({ children }: any) => children }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("@/components/WarehouseExceptionPanel", () => ({ WarehouseExceptionPanel: () => <aside data-testid="exception-section">合成異常案件區</aside> }));
vi.mock("@/components/brand/FeatureArtwork", () => ({ FeatureEmpty: ({ children }: any) => <div>{children}</div> }));
vi.mock("@/components/warehouseOverview/WarehouseOverview", () => ({
  WarehouseOverview: ({ controlledWarehouseId }: { controlledWarehouseId: number | null }) => {
    expect([null, ...h.rows.map(row => row.id)]).toContain(controlledWarehouseId);
    if (h.loading || h.fetching || h.placeholder || !h.fetched || h.error) expect(controlledWarehouseId).toBeNull();
    return <aside data-testid="controlled-overview" data-warehouse-id={controlledWarehouseId ?? "none"} />;
  },
}));
vi.mock("sonner", () => ({ toast: { error: h.toastError, success: vi.fn(), info: vi.fn() } }));
vi.mock("barcode-detector/ponyfill", () => ({ BarcodeDetector: class { detect = h.detect; } }));
vi.mock("@/lib/warehousePhotoScan", async original => ({ ...await original<any>(), scanLocalPhoto: h.decode }));
vi.mock("@/lib/trpc", () => {
  const utils = { warehouse: { scanLookup: { fetch: (input: any, options?: any) => {
    expect(h.rows.map(row => row.id)).toContain(input.warehouseId);
    if (options) expect(options).toEqual({ staleTime: 0 });
    return h.lookupFetch({ trackingNo: input.trackingNo });
  } }, intakeSnapshot: { fetch: h.snapshot, cancel: h.snapshotCancel }, todayHistory: { invalidate: h.invalidate } } };
  const query = (route: string, input?: any, options?: any) => {
    if (route === "warehouse.scanLookup") {
      if (options?.enabled) expect(h.rows.map(row => row.id)).toContain(input.warehouseId);
      h.query(route, { trackingNo: input.trackingNo }, options);
    } else h.query(route, input, options);
    if (route === "warehouse.selectableWarehouses") return { data: h.rows, isLoading: h.loading, isFetching: h.fetching, isPlaceholderData: h.placeholder, isFetchedAfterMount: h.fetched, error: h.error, refetch: h.refetch };
    if (route === "warehouse.scanLookup") return { data: options?.enabled ? h.lookupResult : undefined, isLoading: false, error: null };
    if (route === "warehouse.todayHistory") return { data: { data: [], total: 0 }, isLoading: false };
    if (route === "warehouse.searchUsers") return { data: [], isLoading: false };
    throw Error("UNSCRIPTED_QUERY:" + route);
  };
  function api(parts: string[] = []): any {
    return new Proxy({}, { get(_target, key) {
      if (key === "useUtils") return () => utils;
      const route = parts.join(".");
      if (key === "useQuery") return (input?: any, options?: any) => query(route, input, options);
      if (key === "useMutation") return () => {
        if (route === "warehouse.scanIn") return { mutate: h.receive, mutateAsync: h.receiveAsync, isPending: false };
        if (route === "warehouse.createAndScanIn") return { mutate: h.create, isPending: false };
        if (route === "warehouse.uploadPhoto") return { mutate: h.upload, isPending: false };
        throw Error("UNSCRIPTED_MUTATION:" + route);
      };
      return api([...parts, String(key)]);
    } });
  }
  return { trpc: api() };
});

const tools = createRequire(path.resolve(import.meta.dirname, "../../tools/warehouse-ui/package.json"));
const { JSDOM } = tools("jsdom");
const warehouse: PublicWarehouse = { id: 19, code: "SYN-A", name: "合成作業 A 倉", recipient: "合成收件人", phone: "SYN_PHONE", postalCode: "", address: "不可擠入短 header 的完整合成地址 1204 號", isDefault: true };
const second: PublicWarehouse = { ...warehouse, id: 43, code: "SYN-B", name: "合成作業 B 倉", address: "合成 B 地址", isDefault: false };
const pkg = { id: 82, trackingNumber: "SF123456789012", productName: "合成家具", quantity: 1, status: "IN_TRANSIT", userId: 9010, userName: "合成會員", userMemberNo: "QA9010", warehouseId: 19, shipmentId: null, warehouseRemark: "" };
const intakeCss = readFileSync(new URL("../client/src/pages/admin/warehouse-intake-mobile.css", import.meta.url), "utf8");
let dom: any, root: any, host: HTMLDivElement, createRoot: any, Picker: any, Scan: any, FullScan: any, fields: any, payload: any;
const globals = new Map<string, PropertyDescriptor | undefined>();
const globalKeys = ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "HTMLButtonElement", "HTMLSelectElement", "HTMLVideoElement", "Element", "Node", "NodeFilter", "DocumentFragment", "Event", "MouseEvent", "KeyboardEvent", "CustomEvent", "MutationObserver", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "IS_REACT_ACT_ENVIRONMENT"];

beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/admin/warehouse-scan", pretendToBeVisual: true });
  for (const key of globalKeys) {
    globals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    const value = key === "IS_REACT_ACT_ENVIRONMENT" ? true : key === "requestAnimationFrame" ? (() => 1) : key === "cancelAnimationFrame" ? (() => {}) : key === "getComputedStyle" ? dom.window.getComputedStyle.bind(dom.window) : dom.window[key];
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  Object.defineProperty(dom.window.navigator, "mediaDevices", { configurable: true, value: { getUserMedia: h.getUserMedia } });
  dom.window.HTMLMediaElement.prototype.play = vi.fn(async () => {});
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLElement.prototype.hasPointerCapture = () => false;
  dom.window.HTMLElement.prototype.setPointerCapture = () => {};
  dom.window.HTMLElement.prototype.releasePointerCapture = () => {};
  ({ createRoot } = await import("react-dom/client"));
  ({ WarehouseOperationPicker: Picker, warehouseOperationFields: fields, warehouseOperationPayload: payload } = await import("../client/src/components/WarehouseOperationPicker"));
  ({ WarehouseScanContent: Scan, default: FullScan } = await import("../client/src/pages/admin/WarehouseScan"));
});
beforeEach(() => {
  vi.clearAllMocks(); h.rows = [{ ...warehouse }]; h.loading = false; h.fetching = false; h.placeholder = false; h.fetched = true; h.error = null;
  h.lookupResult = { found: true, pkg: { ...pkg }, message: "已找到合成包裹，請人工核對" };
  h.lookupFetch.mockImplementation(async () => h.lookupResult);
  h.savedAck = null;
  h.receiveAsync.mockImplementation(async input => h.savedAck = { success: true, packageId: input.packageId, warehouseId: input.warehouseId, shelfLocation: input.shelfLocation ?? null, committedAt: "2026-12-09T01:00:00.000Z", message: "合成入庫回應" });
  h.snapshotCancel.mockResolvedValue(undefined);
  h.snapshot.mockImplementation(async (input, options) => {
    expect(options).toEqual({ staleTime: 0 }); expect(h.snapshotCancel).toHaveBeenCalledWith(input);
    expect(input).toEqual({ packageId: h.savedAck.packageId, warehouseId: h.savedAck.warehouseId, committedAt: h.savedAck.committedAt });
    return { ...pkg, id: input.packageId, warehouseId: input.warehouseId, status: "RECEIVED", shelfLocation: h.savedAck.shelfLocation, updatedAt: new Date(input.committedAt), sourceConfirmed: true };
  });
  h.getUserMedia.mockResolvedValue({ getTracks: () => [{ stop: h.stopTrack }] });
  h.detect.mockResolvedValue([]);
  h.decode.mockResolvedValue({ metadata: { mime: "image/png", width: 320, height: 240, orientation: 1 }, candidates: [{ trackingNo: pkg.trackingNumber, format: "QR_CODE" }], rejectedCodes: 0 });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("REAL_NETWORK_FORBIDDEN"); }));
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove(); document.body.innerHTML = "";
  vi.unstubAllGlobals();
});
afterAll(() => {
  dom.window.close();
  for (const [key, descriptor] of Array.from(globals.entries())) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key];
  }
});
async function drain() { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); }
async function render(element: React.ReactNode) { await act(async () => root.render(element)); await drain(); }
const mount = () => render(<Scan />);
function button(label: string, scope: ParentNode = document): HTMLButtonElement {
  const el = Array.from(scope.querySelectorAll("button")).find(el => el.textContent?.trim() === label);
  if (!el) throw Error("BUTTON_NOT_FOUND:" + label);
  return el as HTMLButtonElement;
}
async function click(el: HTMLElement) { await act(async () => el.click()); await drain(); }
async function fill(el: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  }); await drain();
}
async function select(el: HTMLSelectElement, value: string) {
  await act(async () => { el.value = value; el.dispatchEvent(new dom.window.Event("change", { bubbles: true })); });
}
async function file(id: string) {
  const el = document.getElementById(id) as HTMLInputElement;
  const image = new dom.window.File(["synthetic-local-file"], "synthetic.png", { type: "image/png" });
  await act(async () => {
    Object.defineProperty(el, "files", { configurable: true, value: [image] });
    el.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  }); await drain();
}
function noReceive() { expect(h.receive).not.toHaveBeenCalled(); expect(h.receiveAsync).not.toHaveBeenCalled(); expect(h.create).not.toHaveBeenCalled(); expect(h.upload).not.toHaveBeenCalled(); }
async function queryManual() {
  await click(button("手動輸入"));
  await fill(document.querySelector('[aria-label="手動物流單號"]')!, pkg.trackingNumber);
  await click(button("查詢"));
}
function rule(selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = intakeCss.match(new RegExp("(?:^|[{}])\\s*" + escaped + "\\s*\\{([^}]+)\\}"));
  expect(match, "CSS rule " + selector).toBeTruthy(); return match![1];
}

describe("1204 real ReactDOM operation Picker (not SSR or simulated hooks)", () => {
  it.each([null, 19])("confirmed sole warehouse value %s is compact truthful text, no select/address/onChange", async value => {
    const onChange = vi.fn();
    await render(<Picker warehouses={[warehouse]} value={value} onChange={onChange} />);
    expect(host.querySelector("select")).toBeNull();
    expect(host.querySelector('p[aria-label="目前作業倉庫"]')?.textContent).toBe("作業倉：" + warehouse.name);
    expect(host.textContent).not.toContain(warehouse.address);
    await render(<Picker warehouses={[warehouse]} value={value} onChange={onChange} />);
    expect(onChange).not.toHaveBeenCalled(); expect(fields([warehouse], value)).toEqual({ warehouseId: 19 });
  });
  it("invalid explicit sole selection remains visible select+alert and cannot be silently inferred", async () => {
    const onChange = vi.fn(); await render(<Picker warehouses={[warehouse]} value={43} onChange={onChange} />);
    expect(host.querySelector("select")?.value).toBe("");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("停用或不存在");
    expect(host.querySelector('[aria-label="目前作業倉庫"]')).toBeNull(); expect(onChange).not.toHaveBeenCalled();
    expect(() => fields([warehouse], 43)).toThrow("停用或不存在");
  });
  it.each([{ loading: true }, { error: true }, { loading: true, error: true }])("not-ready/error %j keeps the sole select disabled without onChange", async flags => {
    const onChange = vi.fn(); await render(<Picker warehouses={[warehouse]} value={null} onChange={onChange} {...flags} />);
    expect((host.querySelector("select") as HTMLSelectElement).disabled).toBe(true);
    expect(host.querySelector('[aria-label="目前作業倉庫"]')).toBeNull(); expect(onChange).not.toHaveBeenCalled();
    if (flags.error) expect(host.querySelector('[role="alert"]')?.textContent).toContain("讀取失敗");
    expect(() => fields([warehouse], null, undefined, false)).toThrow("尚未確認");
  });
  it("no confirmed warehouse keeps disabled select and a useful alert", async () => {
    await render(<Picker warehouses={[]} value={null} onChange={vi.fn()} />);
    expect((host.querySelector("select") as HTMLSelectElement).disabled).toBe(true);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("沒有可用");
  });
  it.each([null, 19])("autoSelectSole=false value %s preserves the explicit assignment selector", async value => {
    const onChange = vi.fn(); await render(<Picker warehouses={[warehouse]} value={value} onChange={onChange} autoSelectSole={false} />);
    expect(host.querySelector("select")?.value).toBe(value === null ? "" : "19");
    expect(host.querySelector('[aria-label="目前作業倉庫"]')).toBeNull(); expect(onChange).not.toHaveBeenCalled();
  });
  it("multi warehouses never guess first/default; real DOM change only reports explicit user selection", async () => {
    const onChange = vi.fn(); await render(<Picker warehouses={[warehouse, second]} value={null} onChange={onChange} />);
    const el = host.querySelector("select")!;
    expect(el.value).toBe(""); expect(el.disabled).toBe(false); expect(onChange).not.toHaveBeenCalled();
    expect(host.textContent).toContain("多倉不會自動"); expect(() => fields([warehouse, second], null)).toThrow("必須先選擇");
    await select(el, "43"); expect(onChange).toHaveBeenCalledOnce(); expect(onChange).toHaveBeenCalledWith(43);
    await render(<Picker warehouses={[warehouse, second]} value={43} onChange={onChange} />); expect(host.querySelector("select")?.value).toBe("43");
    expect(fields([warehouse, second], 43)).toEqual({ warehouseId: 43 });
  });
  it("same-warehouse payloads and legacy omitted-field compatibility remain unchanged", () => {
    const original = { packageId: 82, warehouseRemark: "保留備註", photoUrl: "existing-evidence" };
    expect(payload(original, [warehouse], null, [{ warehouseId: null }])).toEqual(original);
    expect(payload(original, [warehouse], 19, [{ warehouseId: null }])).not.toHaveProperty("warehouseId");
    expect(payload(original, [warehouse, second], 43, [{ warehouseId: 43 }, { warehouseId: 43 }])).toEqual({ ...original, warehouseId: 43 });
    expect(original).not.toHaveProperty("warehouseId");
  });
  it.each([
    { rows: [warehouse, second], value: 19, bindings: [{ warehouseId: null }], message: "管理員" },
    { rows: [warehouse], value: 19, bindings: [{ warehouseId: null }, { warehouseId: 19 }], message: "同倉" },
    { rows: [warehouse, second], value: 19, bindings: [{ warehouseId: 43 }], message: "不同" },
    { rows: [warehouse, second], value: 43, bindings: [{ warehouseId: 19 }, { warehouseId: 43 }], message: "不同" },
    { rows: [warehouse], value: null, bindings: [{ warehouseId: undefined }], message: "尚未確認" },
    { rows: [warehouse], value: null, bindings: [], message: "尚未確認" },
  ])("legacy/cross-warehouse/unconfirmed binding guard %# remains fail-closed", ({ rows, value, bindings, message }) => {
    expect(() => payload({ packageId: 82 }, rows, value, bindings)).toThrow(message);
  });
});

describe("1204 real mounted WarehouseScanContent mobile intake", () => {
  it("photo intake content precedes the outer exception list in the real page DOM", async () => {
    await render(<FullScan />);
    const photo = host.querySelector(".warehouse-photo-scan")!, exceptions = host.querySelector('[data-testid="exception-section"]')!;
    expect(photo).toBeTruthy(); expect(exceptions).toBeTruthy();
    expect(photo.compareDocumentPosition(exceptions) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(); noReceive();
  });
  it.each(["fetching", "placeholder", "not-fetched"])("cached sole warehouse %s never becomes confirmed operation context", async state => {
    h.fetching = state === "fetching"; h.placeholder = state === "placeholder"; h.fetched = state !== "not-fetched";
    await mount(); const select = host.querySelector("#scan-operation-warehouse") as HTMLSelectElement;
    expect(select?.disabled).toBe(true); expect(host.querySelector('[aria-label="目前作業倉庫"]')).toBeNull();
    expect(h.query).toHaveBeenCalledWith("warehouse.selectableWarehouses", undefined, { staleTime: 0, retry: false }); noReceive();
  });
  it("compact sole-warehouse header and camera controls precede photo card in actual DOM", async () => {
    await mount(); const page = host.querySelector(".warehouse-intake-page")!;
    expect(page.querySelector("header h1")?.textContent).toBe("到貨入庫");
    expect(page.querySelector('header')?.textContent).not.toContain(warehouse.address);
    expect(page.querySelector('[aria-label="目前作業倉庫"]')?.textContent).toContain(warehouse.name);
    expect(page.querySelector("select")).toBeNull();
    const photo = page.querySelector(".warehouse-photo-scan")!;
    expect(photo).toBeTruthy(); expect(button("開啟相機掃描").compareDocumentPosition(photo) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("false");
    expect(h.getUserMedia).not.toHaveBeenCalled(); noReceive();
  });
  it("two actual entry buttons activate distinct local inputs, rear capture only for camera", async () => {
    await mount(); const photo = host.querySelector(".warehouse-photo-scan")!;
    const album = photo.querySelector("#photo-album-file") as HTMLInputElement;
    const camera = photo.querySelector("#photo-camera-file") as HTMLInputElement;
    expect(album.type).toBe("file"); expect(camera.type).toBe("file"); expect(album.hidden && camera.hidden).toBe(true);
    expect(album.getAttribute("capture")).toBeNull(); expect(camera.getAttribute("capture")).toBe("environment");
    const albumClick = vi.spyOn(album, "click").mockImplementation(() => {}), cameraClick = vi.spyOn(camera, "click").mockImplementation(() => {});
    await click(button("拍照辨識入庫", photo)); expect(cameraClick).toHaveBeenCalledOnce(); expect(albumClick).not.toHaveBeenCalled();
    await click(button("上傳照片入庫", photo)); expect(albumClick).toHaveBeenCalledOnce(); expect(cameraClick).toHaveBeenCalledOnce();
    expect(button("拍照辨識入庫", photo).getAttribute("aria-controls")).toBe(camera.id);
    expect(button("上傳照片入庫", photo).getAttribute("aria-controls")).toBe(album.id);
    expect(photo.textContent).toContain("不上傳、不保存"); expect(h.decode).not.toHaveBeenCalled(); expect(h.lookupFetch).not.toHaveBeenCalled(); noReceive();
  });
  it.each(["photo-camera-file", "photo-album-file"])("real file change %s gives candidates, never lookup/auto receive", async id => {
    await mount(); await file(id);
    expect(h.decode).toHaveBeenCalledOnce(); expect(button(pkg.trackingNumber + " · QR_CODE · 選此碼查詢")).toBeTruthy();
    expect(h.lookupFetch).not.toHaveBeenCalled(); noReceive();
    expect(document.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("false");
  });
  it("photo lookup requires checkbox AND explicit confirmation before exactly one same-warehouse receive", async () => {
    await mount(); await file("photo-album-file"); await click(button(pkg.trackingNumber + " · QR_CODE · 選此碼查詢"));
    expect(h.lookupFetch).toHaveBeenCalledOnce(); expect(h.lookupFetch).toHaveBeenCalledWith({ trackingNo: pkg.trackingNumber });
    expect(document.querySelector('[aria-label="選圖包裹核對"]')?.textContent).toContain("合成會員");
    expect(button("人工確認此包裹入庫").disabled).toBe(true); await click(button("人工確認此包裹入庫")); noReceive();
    await click(document.querySelector('.photo-consent input[type="checkbox"]')!);
    expect(button("人工確認此包裹入庫").disabled).toBe(false); noReceive();
    await click(button("人工確認此包裹入庫")); expect(h.receiveAsync).toHaveBeenCalledOnce(); expect(h.receiveAsync).toHaveBeenCalledWith({ packageId: 82, warehouseId: 19 });
    expect(h.receive).not.toHaveBeenCalled(); expect(h.create).not.toHaveBeenCalled(); expect(h.upload).not.toHaveBeenCalled();
    expect(h.invalidate).toHaveBeenCalledOnce();
  });
  it("starting photo work explicitly turns bulk back off and cannot enter bulk auto-scanIn", async () => {
    await mount(); await click(document.querySelector('[role="switch"]')!);
    expect(document.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("true");
    await file("photo-camera-file"); expect(document.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("false");
    await click(button(pkg.trackingNumber + " · QR_CODE · 選此碼查詢")); noReceive();
    expect(button("人工確認此包裹入庫").disabled).toBe(true);
  });
  it("normal manual lookup mounts real scoped confirmation dialog, no auto receive; box list and controls remain structural", async () => {
    await mount(); await queryManual(); const dialog = document.querySelector('[role="dialog"].warehouse-intake-dialog')!;
    expect(dialog).toBeTruthy(); expect(dialog.textContent).toContain("包裹確認"); expect(dialog.textContent).toContain(pkg.trackingNumber);
    expect(h.query).toHaveBeenCalledWith("warehouse.scanLookup", { trackingNo: pkg.trackingNumber }, expect.objectContaining({ enabled: true })); noReceive();
    const boxes = dialog.querySelector(".warehouse-box-list")!; expect(boxes).toBeTruthy();
    expect(boxes.querySelectorAll('input[type="number"]').length).toBeGreaterThanOrEqual(4);
    expect(boxes.querySelector('[class*="grid-cols-2"]')).toBeTruthy();
    expect(rule(".warehouse-intake-dialog .warehouse-box-list")).toMatch(/max-height:\s*none/);
    expect(rule(".warehouse-intake-dialog .warehouse-box-list")).toMatch(/overflow:\s*visible/);
    expect(intakeCss).toContain("repeat(auto-fit, minmax(min(100%, 8rem), 1fr))");
    expect(rule(".warehouse-intake-dialog")).toMatch(/overflow-y:\s*auto/);
    expect(rule(".warehouse-intake-dialog")).toContain("max-height:");
  });
  it("unregistered manual lookup uses the other real scoped dialog and does not silently create/receive", async () => {
    h.lookupResult = { found: false, pkg: null, message: "合成未預報" }; await mount(); await queryManual();
    const dialog = document.querySelector('[role="dialog"].warehouse-intake-dialog')!;
    expect(dialog).toBeTruthy(); expect(dialog.textContent).toContain("未預報到貨／待認領");
    expect(dialog.textContent).toContain("不會直接指定會員"); expect(dialog.querySelector(".warehouse-box-list")).toBeTruthy(); noReceive();
  });
  it("real opened camera overlay keeps close/header/footer in DOM with scrollable normal-flow CSS", async () => {
    await mount(); await click(button("開啟相機掃描"));
    for (let attempt = 0; attempt < 20 && !document.querySelector(".warehouse-camera-overlay"); attempt++) {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
    }
    const overlay = document.querySelector('[role="dialog"][aria-label="物流條碼相機掃描"]')!;
    expect(overlay?.classList.contains("warehouse-camera-overlay"), host.textContent ?? "camera overlay").toBe(true);
    const header = overlay.querySelector(".warehouse-camera-header")!, footer = overlay.querySelector(".warehouse-camera-footer")!;
    const close = overlay.querySelector('[aria-label="關閉相機掃描"]')!;
    expect(header.contains(close)).toBe(true); expect(footer.contains(button("改用手動輸入"))).toBe(true);
    expect(header.compareDocumentPosition(footer) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(rule(".warehouse-camera-overlay")).toMatch(/overflow-y:\s*auto/);
    for (const selector of [".warehouse-camera-overlay .warehouse-camera-header", ".warehouse-camera-overlay .warehouse-camera-footer"]) {
      expect(rule(selector)).toMatch(/position:\s*relative/); expect(rule(selector)).toMatch(/flex-shrink:\s*0/);
    }
    expect(rule(".warehouse-camera-overlay .warehouse-camera-close")).toMatch(/44px/);
    noReceive(); await click(close as HTMLElement); expect(document.querySelector(".warehouse-camera-overlay")).toBeNull(); expect(h.stopTrack).toHaveBeenCalledOnce();
  });
  it.each(["loading", "error"])("page %s preserves disabled warehouse selector rather than compact confirmed text", async state => {
    h.loading = state === "loading"; h.error = state === "error" ? { message: "合成讀取失敗" } : null;
    await mount(); const el = host.querySelector("#scan-operation-warehouse") as HTMLSelectElement;
    expect(el?.disabled).toBe(true); expect(host.querySelector('[aria-label="目前作業倉庫"]')).toBeNull(); noReceive();
  });
  it("actual DOM scopes match fallback CSS without disabling text zoom or clipping the page", async () => {
    await mount(); expect(host.querySelector(".warehouse-intake-page .warehouse-photo-scan .photo-entry-actions")).toBeTruthy();
    const photo = host.querySelector(".warehouse-photo-scan")!, styles = photo.querySelector("style")!.textContent!;
    expect(styles).toContain(".warehouse-photo-scan .photo-entry-actions"); expect(styles).toMatch(/flex-wrap:\s*wrap/);
    expect(styles).toMatch(/min-height:\s*44px/); expect(styles).toMatch(/white-space:\s*normal/);
    expect(intakeCss).toContain("@media (max-width: 600px)");
    for (const css of [intakeCss, styles]) {
      expect(css).not.toMatch(/(?:-webkit-)?text-size-adjust\s*:\s*(?:100%|none)/i);
      expect(css).not.toMatch(/textZoom\s*[:=(]\s*100/i);
      expect(css).not.toMatch(/overflow(?:-x)?\s*:\s*hidden/i);
    }
    noReceive();
    // jsdom has no mobile layout engine: these are scope/structure/source contracts,
    // not visual overflow, device camera, font scaling, or real pixel measurements.
  });
});
