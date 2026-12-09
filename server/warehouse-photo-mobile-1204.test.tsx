import React, { act } from "react";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoScanResult } from "../client/src/lib/warehousePhotoScan";

// Use the dedicated DOM tool dependency without installing or changing web dependencies.
const { JSDOM } = createRequire(import.meta.url)(new URL("../../tools/warehouse-ui/node_modules/jsdom", import.meta.url).pathname);
const h = vi.hoisted(() => ({ scan: vi.fn(), lookup: vi.fn(), receive: vi.fn(), invalidate: vi.fn(), onStart: vi.fn(), snapshot: vi.fn(), cancel: vi.fn(), active: true }));
vi.mock("@/pages/admin/v402WA/core", () => ({ useWACurrent: () => () => h.active }));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ warehouse: { scanLookup: { fetch: (input: any, options: any) => {
    expect(input.warehouseId).toBe(props.warehouses.selectedWarehouseId); expect(options).toEqual({ staleTime: 0 });
    return h.lookup({ trackingNo: input.trackingNo });
  } }, intakeSnapshot: { fetch: h.snapshot, cancel: h.cancel }, todayHistory: { invalidate: h.invalidate } } }),
  warehouse: { scanIn: { useMutation: () => ({ mutateAsync: h.receive }) } },
} }));
// Only the device raster boundary is synthetic. Keep the actual controller, React hooks,
// ReactDOM events, brand Button and Card (no hand-written hook/element renderer).
vi.mock("../client/src/components/warehousePhotoScan/controller", async original => {
  const actual = await original<typeof import("../client/src/components/warehousePhotoScan/controller")>();
  return { ...actual, createPhotoScanController: (deps: Parameters<typeof actual.createPhotoScanController>[0]) => actual.createPhotoScanController({ ...deps, scan: file => h.scan(file) }) };
});
const trackingNo = "SF123456789012";
const pkg = { id: 9, trackingNumber: trackingNo, status: "IN_TRANSIT", warehouseId: 7, shipmentId: null, productName: "合成商品", quantity: 1, userName: "合成會員", userMemberNo: "QA9" };
const result = (tracking = trackingNo): PhotoScanResult => ({ metadata: { mime: "image/png", width: 330, height: 330, orientation: 1, bytes: 20 }, candidates: [{ trackingNo: tracking, format: "QR_CODE", source: "photo" }], rejectedCodes: 0 });
const deferred = <T,>() => { let resolve!: (v: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; };
let dom: any, root: any, host: HTMLDivElement, createRoot: any, Photo: any, submit: ReturnType<typeof vi.fn>;
let props: { warehouses: { ready: boolean; warehouseIds: number[]; selectedWarehouseId: number | null }; disabled: boolean; onStart: () => void };
const saved = new Map<string, PropertyDescriptor | undefined>();
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/synthetic-photo", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "HTMLButtonElement", "Element", "Node", "Event", "MouseEvent", "KeyboardEvent", "MutationObserver", "getComputedStyle", "IS_REACT_ACT_ENVIRONMENT"]) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : key === "getComputedStyle" ? dom.window.getComputedStyle.bind(dom.window) : dom.window[key] });
  }
  ({ createRoot } = await import("react-dom/client"));
  ({ WarehousePhotoScan: Photo } = await import("../client/src/components/warehousePhotoScan/WarehousePhotoScan"));
});
beforeEach(() => {
  for (const mock of [h.scan, h.lookup, h.receive, h.invalidate, h.onStart, h.snapshot, h.cancel]) mock.mockReset();
  h.active = true; h.scan.mockResolvedValue(result());
  h.lookup.mockImplementation(async ({ trackingNo: tracking }: { trackingNo: string }) => ({ found: true, pkg: { ...pkg, trackingNumber: tracking }, message: "已找到合成包裹，尚未入庫" }));
  const committedAt = "2026-12-09T01:00:00.000Z";
  h.receive.mockResolvedValue({ success: true, packageId: pkg.id, warehouseId: 7, shelfLocation: null, committedAt, message: "合成入庫成功" });
  h.cancel.mockResolvedValue(undefined);
  h.snapshot.mockImplementation(async (input, options) => {
    expect(input).toEqual({ packageId: pkg.id, warehouseId: 7, committedAt });
    expect(options).toEqual({ staleTime: 0 }); expect(h.cancel).toHaveBeenCalledWith(input);
    return { ...pkg, status: "RECEIVED", shelfLocation: null, sourceConfirmed: true, updatedAt: new Date(committedAt) };
  });
  props = { warehouses: { ready: true, warehouseIds: [7, 8], selectedWarehouseId: 7 }, disabled: false, onStart: h.onStart };
  submit = vi.fn(); host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("ALL_NETWORK_FORBIDDEN"); }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
afterAll(() => { dom.window.close(); for (const [key, descriptor] of Array.from(saved)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key]; } });
async function render() { await act(async () => root.render(<form onSubmit={event => { event.preventDefault(); submit(); }}><Photo {...props} /></form>)); }
const input = (kind: "camera" | "album") => document.getElementById(`photo-${kind}-file`) as HTMLInputElement;
const manual = () => document.getElementById("photo-manual-tracking") as HTMLInputElement;
const checkbox = () => document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
function button(label: string) { const el = Array.from(document.querySelectorAll("button")).find(el => el.textContent?.trim() === label); if (!el) throw Error("MISSING_BUTTON:" + label); return el as HTMLButtonElement; }
async function click(el: HTMLElement) { await act(async () => el.click()); }
async function select(kind: "camera" | "album", file = new File(["synthetic-raster-boundary"], "same.png", { type: "image/png" })) {
  const el = input(kind); let selectedValue = "C:\\fakepath\\" + file.name;
  Object.defineProperty(el, "files", { configurable: true, value: [file] });
  // Model a native chooser's nonempty value; JSDOM disallows assigning one directly.
  Object.defineProperty(el, "value", { configurable: true, get: () => selectedValue, set: v => { selectedValue = v; } });
  await act(async () => el.dispatchEvent(new dom.window.Event("change", { bubbles: true })));
  expect(el.value).toBe(""); return file;
}
async function fill(value: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(manual(), value); manual().dispatchEvent(new dom.window.Event("input", { bubbles: true })); });
}
async function key(el: HTMLElement, value: string, type = "keydown", isComposing = false) {
  let allowed = false;
  await act(async () => { allowed = el.dispatchEvent(new dom.window.KeyboardEvent(type, { key: value, code: value === " " ? "Space" : value, bubbles: true, cancelable: true, isComposing })); });
  return allowed;
}
async function keyboardActivate(el: HTMLElement, value: "Enter" | " ") {
  await act(async () => el.focus()); expect(document.activeElement).toBe(el);
  const down = await key(el, value), up = await key(el, value, "keyup");
  // JSDOM does not perform keyboard activation/Tab navigation. Model ONLY the
  // uncancelled native default click; this is not Android/browser keyboard coverage.
  if (down && up && !(el as HTMLButtonElement).disabled) await click(el);
}
async function review(kind: "camera" | "album" = "album") { await select(kind); await click(button(`${trackingNo} · QR_CODE · 選此碼查詢`)); }
const actions = () => [button("拍照辨識入庫"), button("上傳照片入庫")];
function expectBusy() {
  for (const el of [...actions(), input("camera"), input("album"), manual()]) expect(el.disabled).toBe(true);
  for (const el of actions()) expect(el.getAttribute("aria-busy")).toBe("true");
}

describe("1204 photo entries: actual ReactDOM and native DOM events (offline)", () => {
  it("puts wrapping brand actions first, album has no capture, camera requests environment, long help stays collapsed", async () => {
    await render(); const content = document.querySelector(".photo-content")!;
    expect(content.firstElementChild?.classList.contains("photo-entry-actions")).toBe(true);
    expect(Array.from(content.querySelectorAll("button")).slice(0, 2).map(el => el.textContent)).toEqual(["拍照辨識入庫", "上傳照片入庫"]);
    expect(input("camera").getAttribute("capture")).toBe("environment"); expect(input("album").hasAttribute("capture")).toBe(false);
    for (const el of [input("camera"), input("album")]) { expect(el.hidden).toBe(true); expect(el.tabIndex).toBe(-1); expect(el.getAttribute("accept")).toBe("image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"); expect(el.hasAttribute("multiple")).toBe(false); }
    for (const el of actions()) { expect(el.type).toBe("button"); expect(el.dataset.slot).toBe("button"); expect(el.getAttribute("aria-describedby")).toBe("photo-entry-safety"); expect(document.getElementById(el.getAttribute("aria-controls")!)?.getAttribute("type")).toBe("file"); }
    expect(document.querySelector("details")?.open).toBe(false);
    expect(document.querySelector("summary")?.textContent).toContain("進階說明");
    for (const text of ["10 MB", "2,400 萬像素", "HEIC／HEIF 不支援", "照片僅於本機記憶體處理", "不上傳、不保存", "與連續入庫模式無關", "絕不自動入庫", "結果未知時不可重送", "不是入庫證據"]) expect(content.textContent).toContain(text);
  });
  it("each real action clicks only its own hidden input; cancel never starts scan or submits a surrounding form", async () => {
    await render(); const cameraClick = vi.fn(), albumClick = vi.fn(); input("camera").addEventListener("click", cameraClick); input("album").addEventListener("click", albumClick);
    await click(button("拍照辨識入庫")); expect(cameraClick).toHaveBeenCalledTimes(1); expect(albumClick).not.toHaveBeenCalled();
    await click(button("上傳照片入庫")); expect(albumClick).toHaveBeenCalledTimes(1);
    Object.defineProperty(input("camera"), "files", { configurable: true, value: [] });
    await act(async () => input("camera").dispatchEvent(new dom.window.Event("change", { bubbles: true })));
    expect(h.onStart).not.toHaveBeenCalled(); expect(h.scan).not.toHaveBeenCalled(); expect(h.lookup).not.toHaveBeenCalled(); expect(h.receive).not.toHaveBeenCalled(); expect(submit).not.toHaveBeenCalled();
  });
  it.each(["camera", "album"] as const)("%s selection resets the value and reselects the exact same File without lookup or mutation", async kind => {
    await render(); const file = await select(kind); await select(kind, file);
    expect(h.scan).toHaveBeenCalledTimes(2); expect(h.scan).toHaveBeenNthCalledWith(1, file); expect(h.scan).toHaveBeenNthCalledWith(2, file); expect(h.onStart).toHaveBeenCalledTimes(2);
    expect(h.lookup).not.toHaveBeenCalled(); expect(h.receive).not.toHaveBeenCalled(); expect(submit).not.toHaveBeenCalled();
  });
  it.each(["camera", "album"] as const)("%s preserves actual controller choice + human acknowledgement + minimal single receive", async kind => {
    await render(); await select(kind); expect(h.lookup).not.toHaveBeenCalled(); expect(h.receive).not.toHaveBeenCalled();
    await click(button(`${trackingNo} · QR_CODE · 選此碼查詢`)); expect(h.lookup).toHaveBeenCalledWith({ trackingNo }); expect(button("人工確認此包裹入庫").disabled).toBe(true);
    await click(button("人工確認此包裹入庫")); expect(h.receive).not.toHaveBeenCalled();
    await click(checkbox().closest("label")!); expect(checkbox().checked).toBe(true); expect(button("人工確認此包裹入庫").disabled).toBe(false);
    const confirm = button("人工確認此包裹入庫"); await act(async () => { confirm.click(); confirm.click(); });
    expect(h.receive).toHaveBeenCalledTimes(1); expect(h.receive).toHaveBeenCalledWith({ packageId: 9, warehouseId: 7 }); expect(h.invalidate).toHaveBeenCalledTimes(1); expect(submit).not.toHaveBeenCalled();
  });
  it("real button focus and uncancelled Enter/Space defaults activate labelled entries, never a form submit", async () => {
    await render(); const cameraClick = vi.fn(), albumClick = vi.fn(); input("camera").addEventListener("click", cameraClick); input("album").addEventListener("click", albumClick);
    await keyboardActivate(button("拍照辨識入庫"), "Enter"); await keyboardActivate(button("上傳照片入庫"), " ");
    expect(cameraClick).toHaveBeenCalledTimes(1); expect(albumClick).toHaveBeenCalledTimes(1); expect(submit).not.toHaveBeenCalled();
  });
  it("checkbox label text toggles once each direction, Space works via modelled default, manual label associates its input", async () => {
    await render(); await review(); const box = checkbox(), label = box.closest("label")!;
    expect(box.labels?.[0]).toBe(label); expect(label.textContent).toContain("我已現場核對");
    await click(label.querySelector("span")!); expect(box.checked).toBe(true);
    await click(label); expect(box.checked).toBe(false);
    await keyboardActivate(box, " "); expect(box.checked).toBe(true);
    const manualLabel = document.querySelector<HTMLLabelElement>('label[for="photo-manual-tracking"]')!;
    expect(manual().labels?.[0]).toBe(manualLabel); expect(manualLabel.control).toBe(manual());
    expect(h.receive).not.toHaveBeenCalled();
  });
  it("external disabled blocks native buttons, both inputs, manual and scripted change without onStart", async () => {
    props.disabled = true; await render(); expectBusy(); const chooser = vi.spyOn(input("camera"), "click");
    await click(button("拍照辨識入庫")); await click(button("上傳照片入庫")); await select("camera"); await select("album");
    expect(chooser).not.toHaveBeenCalled(); expect(h.onStart).not.toHaveBeenCalled(); expect(h.scan).not.toHaveBeenCalled(); expect(submit).not.toHaveBeenCalled();
    props.disabled = false; await render(); expect(actions().every(el => !el.disabled)).toBe(true);
  });
  it("decoding disables both chooser routes, rejects synthetic disabled changes and resumes after success", async () => {
    const pending = deferred<PhotoScanResult>(); h.scan.mockReturnValueOnce(pending.promise); await render(); await select("camera"); expectBusy();
    expect(document.querySelector('[role="status"]')?.textContent).toContain("本機讀圖辨識中");
    await select("album"); expect(h.scan).toHaveBeenCalledTimes(1); expect(h.onStart).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve(result())); expect(actions().every(el => !el.disabled)).toBe(true); expect(h.receive).not.toHaveBeenCalled();
  });
  it("lookup and submitting lock both routes; unknown failure never retries even after reset and same-package query", async () => {
    const lookup = deferred<any>(), receive = deferred<any>(); h.lookup.mockReturnValueOnce(lookup.promise); h.receive.mockReturnValueOnce(receive.promise);
    await render(); await select("album"); await click(button(`${trackingNo} · QR_CODE · 選此碼查詢`)); expectBusy();
    await select("camera"); expect(h.scan).toHaveBeenCalledTimes(1);
    await act(async () => lookup.resolve({ found: true, pkg, message: "待核對" })); await click(checkbox());
    await click(button("人工確認此包裹入庫")); expectBusy(); await select("album"); expect(h.receive).toHaveBeenCalledTimes(1); expect(h.scan).toHaveBeenCalledTimes(1);
    await act(async () => receive.resolve({ success: false, message: "unknown" })); expect(document.querySelector('[role="status"]')?.textContent).toContain("不可重送"); expect(h.invalidate).not.toHaveBeenCalled();
    await click(button("清除本機辨識結果")); await fill(trackingNo); await click(button("人工單號查詢（不入庫）"));
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("本次已送出"); expect(checkbox().disabled).toBe(true); expect(button("人工確認此包裹入庫").disabled).toBe(true); expect(h.receive).toHaveBeenCalledTimes(1);
  });
  it("manual Enter queries only, prevents surrounding implicit submit and ignores composing Enter", async () => {
    h.scan.mockResolvedValue({ ...result(), candidates: [] }); await render(); await select("camera");
    expect(document.querySelector('[role="status"]')?.textContent).toContain("人工輸入單號"); await fill(trackingNo);
    expect(await key(manual(), "Enter", "keydown", true)).toBe(false); expect(h.lookup).not.toHaveBeenCalled();
    expect(await key(manual(), "Enter")).toBe(false); expect(h.lookup).toHaveBeenCalledTimes(1); expect(h.receive).not.toHaveBeenCalled(); expect(submit).not.toHaveBeenCalled();
  });
  it.each([
    ["cross warehouse", { ...pkg, warehouseId: 8 }, "禁止跨倉"],
    ["already received", { ...pkg, status: "RECEIVED" }, "禁止重複入庫"],
    ["unknown warehouse", { ...pkg, warehouseId: null }, "尚未定倉"],
    ["fuzzy match", { ...pkg, trackingNumber: "OTHER123456789" }, "模糊匹配"],
  ])("preserves %s guard in actual UI", async (_kind, returned, message) => {
    h.lookup.mockResolvedValue({ found: true, pkg: returned, message: "待核對" }); await render(); await review();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(message); expect(checkbox().disabled).toBe(true); await click(checkbox().closest("label")!); await click(button("人工確認此包裹入庫")); expect(h.receive).not.toHaveBeenCalled();
  });
  it("changing warehouse drops consent; missing lookup never exposes a create/confirm fallback", async () => {
    await render(); await review(); await click(checkbox()); expect(checkbox().checked).toBe(true);
    props.warehouses = { ...props.warehouses, selectedWarehouseId: 8 }; await render(); expect(checkbox().checked).toBe(false); expect(button("人工確認此包裹入庫").disabled).toBe(true);
    h.lookup.mockResolvedValue({ found: false, pkg: null, message: "沒有精確包裹" }); await fill(trackingNo); await click(button("人工單號查詢（不入庫）"));
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("不會建立"); expect(document.querySelector('input[type="checkbox"]')).toBeNull(); expect(Array.from(document.querySelectorAll("button")).some(el => el.textContent === "人工確認此包裹入庫")).toBe(false); expect(h.receive).not.toHaveBeenCalled();
  });
  it("decode errors remain retryable with same file and never upload or mutate", async () => {
    h.scan.mockRejectedValueOnce(new Error("單張掃碼圖片上限為 10 MB。")); await render(); const file = await select("album"); expect(document.querySelector('[role="status"]')?.textContent).toContain("10 MB");
    await select("album", file); expect(h.scan).toHaveBeenCalledTimes(2); expect(h.receive).not.toHaveBeenCalled(); expect(h.lookup).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
  });
  it("scoped CSS fallback supports narrow/large text, 80-character codes and checkbox/action shrink without clipping", async () => {
    const long = "SF" + "1234567890".repeat(7) + "12345678"; expect(long).toHaveLength(80); h.scan.mockResolvedValue(result(long));
    await render(); host.style.width = "240px"; host.style.fontSize = "200%"; await select("camera"); await click(button(`${long} · QR_CODE · 選此碼查詢`));
    expect(document.querySelector(".photo-review")?.textContent).toContain(long); expect(button(`${long} · QR_CODE · 選此碼查詢`).classList.contains("photo-candidate")).toBe(true);
    const style = document.querySelector(".warehouse-photo-scan > style")!.textContent!;
    for (const css of ["min-height: 44px", "height: auto", "white-space: normal", "overflow-wrap: anywhere", "flex-wrap: wrap", "min-inline-size: 0", "flex: 0 0 22px", "flex: 1 1 0%", ".photo-file-input[hidden] { display: none; }"]) expect(style).toContain(css);
    const rules = Array.from((document.querySelector(".warehouse-photo-scan > style") as HTMLStyleElement).sheet!.cssRules) as CSSStyleRule[];
    expect(rules.length).toBeGreaterThan(15); for (const rule of rules) expect(rule.selectorText.split(",").every(s => s.trim().startsWith(".warehouse-photo-scan"))).toBe(true);
    expect(getComputedStyle(button("拍照辨識入庫")).minHeight).toBe("44px"); expect(getComputedStyle(button("拍照辨識入庫")).whiteSpace).toBe("normal"); expect(getComputedStyle(input("camera")).display).toBe("none");
    expect(style).not.toMatch(/overflow(?:-x)?\s*:\s*(?:hidden|clip)|text-size-adjust|textZoom|zoom\s*:/i);
    const source = readFileSync(new URL("../client/src/components/warehousePhotoScan/WarehousePhotoScan.tsx", import.meta.url), "utf8");
    expect(source).not.toMatch(/uploadPhoto|warehouseImages|forceIn|photoUrl|createAndScanIn|bulkScanAndIn/); expect(h.receive).not.toHaveBeenCalled();
    // JSDOM does not implement layout: no scrollWidth/device/WebView assertion is made.
  });
});
