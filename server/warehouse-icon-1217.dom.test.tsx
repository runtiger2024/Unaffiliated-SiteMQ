import React, { act } from "react";
import { createRequire } from "node:module";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { WarehouseMark } from "../client/src/components/WarehouseMark";
import { ImageUpload } from "../client/src/components/ImageUpload";
import { validateWarehouseIcon, issueWarehouseIconReceipt, verifyWarehouseIconReceipt, safeWarehouseIconUrl } from "./services/warehouseIcons";
import { ENV } from "./_core/env";
const { JSDOM } = createRequire(import.meta.url)(process.env.WEB_WAREHOUSE_JSDOM || "/home/ubuntu/reports/warehouse-recipient-20261204-1027/tools/warehouse-ui/node_modules/jsdom");
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("../client/src/components/UiText", () => ({ UiText: ({ fallback }: any) => <>{fallback}</> }));
let dom: any, host: HTMLDivElement, root: any, createRoot: any;
const saved = new Map<string, PropertyDescriptor | undefined>();
const iconUrl = "https://res.cloudinary.com/test/image/upload/v1/warehouse-icons/30/abcdef.png";
const wh = { id: 7, code: "OLD", name: "歷史停用倉", iconUrl };
const wait = () => { let resolve!: (value: any) => void; return { promise: new Promise(r => { resolve = r; }), get resolve() { return resolve; } }; };
async function drain() { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); }
async function render(node: React.ReactNode) { await act(async () => root.render(node)); await drain(); }
async function file(mime = "image/png", name = "icon.png") {
  const input = host.querySelector('input[type="file"]')!;
  Object.defineProperty(input, "files", { configurable: true, value: [new dom.window.File(["synthetic"], name, { type: mime })] });
  await act(async () => input.dispatchEvent(new dom.window.Event("change", { bubbles: true }))); await drain();
}
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:4312/admin/warehouses", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event", "MouseEvent", "MutationObserver", "getComputedStyle", "FormData", "IS_REACT_ACT_ENVIRONMENT"]) { saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : dom.window[key] }); }
  ({ createRoot } = await import("react-dom/client")); ENV.cookieSecret = "synthetic-only-icon-secret";
});
beforeEach(() => { vi.clearAllMocks(); host = document.createElement("div"); document.body.append(host); root = createRoot(host); vi.stubGlobal("fetch", vi.fn(() => { throw Error("REAL_NETWORK_FORBIDDEN"); })); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
afterAll(() => { dom.window.close(); for (const [key, d] of Array.from(saved)) { if (d) Object.defineProperty(globalThis, key, d); else delete (globalThis as any)[key]; } });
describe("actual warehouse icon React DOM", () => {
  it("shows actual small identity, gracefully falls back on failed load, and unknown never borrows prior/default icon", async () => {
    await render(<WarehouseMark warehouse={wh} />); expect(host.textContent).toBe(wh.name); expect(host.querySelector("img")?.getAttribute("src")).toBe(iconUrl);
    await act(async () => host.querySelector("img")!.dispatchEvent(new dom.window.Event("error"))); expect(host.querySelector("img")).toBeNull(); expect(host.querySelector("svg")).not.toBeNull(); expect(host.textContent).toBe(wh.name);
    await render(<WarehouseMark warehouse={null} />); expect(host.textContent).toBe("倉庫未確認"); expect(host.querySelector("img")).toBeNull();
  });
  it("controlled upload needs confirmed URL and receipt, allows direct replacement and removal without implicit save", async () => {
    const upload = vi.fn(), changed = vi.fn(), busy = vi.fn();
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ url: iconUrl, iconUploadToken: "synthetic-receipt" }) } as any);
    await render(<ImageUpload value={[iconUrl]} onChange={changed} onUpload={upload} onBusyChange={busy} purpose="warehouse-icon" maxFiles={1} />);
    expect(host.textContent).toContain("更換圖片"); await file(); expect(upload).toHaveBeenCalledWith({ url: iconUrl, iconUploadToken: "synthetic-receipt" }); expect(changed).not.toHaveBeenCalled(); expect(busy.mock.calls.map(c => c[0])).toEqual([true,false]);
    expect((vi.mocked(fetch).mock.calls[0][1]?.body as FormData).get("purpose")).toBe("warehouse-icon");
    await act(async () => (host.querySelector('[aria-label="移除圖片"]') as HTMLButtonElement).click()); expect(changed).toHaveBeenCalledWith([]);
  });
  it("missing upload receipt and unknown provider/network outcome never changes draft or announces success", async () => {
    const upload = vi.fn(), changed = vi.fn(); await render(<ImageUpload value={[]} onChange={changed} onUpload={upload} purpose="warehouse-icon" maxFiles={1} />);
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ url: iconUrl }) } as any); await file(); expect(upload).not.toHaveBeenCalled(); expect(changed).not.toHaveBeenCalled(); expect(toast.success).not.toHaveBeenCalled();
    vi.mocked(fetch).mockRejectedValue(Error("UNKNOWN")); await file(); expect(upload).not.toHaveBeenCalled(); expect(toast.success).not.toHaveBeenCalled(); expect(toast.error).toHaveBeenCalled();
  });
  it("late upload after account/scope loss cannot set URL/receipt; disabled controls and SVG deny before network", async () => {
    const upload = vi.fn(), changed = vi.fn(); let current = true; const pending = wait(); vi.mocked(fetch).mockReturnValue(pending.promise as any);
    await render(<ImageUpload value={[]} onChange={changed} onUpload={upload} isCurrent={() => current} purpose="warehouse-icon" maxFiles={1} />); await file(); current = false;
    pending.resolve({ ok: true, json: async () => ({ url: iconUrl, iconUploadToken: "synthetic" }) }); await drain(); expect(upload).not.toHaveBeenCalled(); expect(changed).not.toHaveBeenCalled(); expect(toast.success).not.toHaveBeenCalled();
    current = true; vi.mocked(fetch).mockClear(); await file("image/svg+xml", "fake.svg"); expect(fetch).not.toHaveBeenCalled();
    await render(<ImageUpload value={[iconUrl]} disabled onChange={changed} onUpload={upload} purpose="warehouse-icon" maxFiles={1} />); expect(Array.from(host.querySelectorAll("button")).every(b => b.disabled)).toBe(true);
  });
});
describe("warehouse icon format, pixel and actor-bound source guards", () => {
  const png = (w = 32, h = 32) => { const b = Buffer.alloc(33); Buffer.from([137,80,78,71,13,10,26,10]).copy(b); b.write("IHDR",12); b.writeUInt32BE(w,16); b.writeUInt32BE(h,20); return b; };
  it("accepts strict PNG header dimensions for bounded provider decoding but denies SVG, fake MIME, extension mismatch and pixel bombs", () => {
    expect(validateWarehouseIcon(png(), "image/png", "valid.png")).toMatchObject({ width: 32, height: 32, format: "png" });
    for (const args of [[Buffer.from("<svg></svg>"),"image/png","fake.png"],[png(),"image/jpeg","fake.jpg"],[png(),"image/png","fake.svg"],[png(4096,4096),"image/png","bomb.png"],[png(5000,1),"image/png","huge.png"],[Buffer.alloc(2*1024*1024+1),"image/png","huge.png"]] as const) expect(() => validateWarehouseIcon(args[0], args[1], args[2])).toThrow();
  });
  it("only controlled Cloudinary artwork URL is valid; SSRF/arbitrary URL and tampered/cross-account/expired receipts deny", () => {
    const token = issueWarehouseIconReceipt(30,iconUrl); expect(() => verifyWarehouseIconReceipt(30,iconUrl,token)).not.toThrow();
    for (const u of ["http://127.0.0.1/private","https://res.cloudinary.com.evil.test/a.png","https://res.cloudinary.com/test/image/fetch/http://private/x.png",iconUrl+"?x=1","https://res.cloudinary.com/test/image/upload/v1/uploads/user/a.png"]) expect(safeWarehouseIconUrl(u)).toBe(false);
    expect(() => verifyWarehouseIconReceipt(31,iconUrl,token)).toThrow(); expect(() => verifyWarehouseIconReceipt(30,iconUrl,token+"x")).toThrow(); expect(() => verifyWarehouseIconReceipt(30,iconUrl,issueWarehouseIconReceipt(30,iconUrl,Date.now()-7200000))).toThrow();
  });
});
