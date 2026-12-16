import React, { act } from "react";
import { createRequire } from "node:module";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { WarehouseDTO } from "../shared/warehouse";
import { WAREHOUSE_RECIPIENT_RULE, WAREHOUSE_RECIPIENT_TEMPLATE, normalizeWarehouseRecipientTemplate, getWarehouseRecipient } from "../client/src/lib/warehouseRecipient";
import { buildWarehouse, warehouseDraft } from "../client/src/pages/admin/v394/helpers";
import { officialWarehouseAddress, warehouseUiMessage } from "../client/src/lib/warehouseUi";
const { JSDOM } = createRequire(import.meta.url)(process.env.WEB_WAREHOUSE_JSDOM || "/home/ubuntu/reports/warehouse-recipient-20261204-1027/tools/warehouse-ui/node_modules/jsdom");
const h = vi.hoisted(() => ({ rows: [] as WarehouseDTO[], current: true, pending: false, saveOptions: null as any, save: vi.fn(), active: vi.fn(), defaults: vi.fn(), assign: vi.fn(), refetch: vi.fn(), invalidate: vi.fn(), write: vi.fn(), success: vi.fn(), error: vi.fn(), confirm: vi.fn() }));
vi.mock("../client/src/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ warehouses: { invalidate: h.invalidate }, mallAdmin: { products: { invalidate: h.invalidate } }, admin: { packages: { list: { invalidate: h.invalidate } } }, warehouse: { scanLookup: { invalidate: h.invalidate } } }),
  warehouses: {
    adminList: { useQuery: () => ({ data: h.rows, isLoading: false, error: null, refetch: h.refetch }) },
    save: { useMutation: (options: any) => { h.saveOptions = options; return { mutate: h.save, isPending: h.pending }; } },
    setActive: { useMutation: () => ({ mutate: h.active, isPending: false }) },
    setDefault: { useMutation: () => ({ mutate: h.defaults, isPending: false }) },
    assignLegacyPackage: { useMutation: () => ({ mutate: h.assign, isPending: false }) },
  },
} }));
vi.mock("../client/src/components/UiText", () => ({ UiText: ({ fallback }: { fallback: React.ReactNode }) => <>{fallback}</> }));
vi.mock("../client/src/components/AdminDashboardLayout", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("../client/src/components/brand/FeatureArtwork", () => ({ FeatureHero: ({ title, description }: any) => <header><h1>{title}</h1><p>{description}</p></header>, FeatureEmpty: ({ children }: any) => <>{children}</> }));
vi.mock("../client/src/pages/admin/v402WA/core", () => ({ useWACurrent: () => () => h.current }));
vi.mock("../client/src/pages/admin/v402WA/PageScope", () => ({ WAPageScope: ({ children }: any) => <>{children}</> }));
vi.mock("../client/src/components/WarehouseExceptionPanel", () => ({ WarehouseExceptionPanel: () => <p>原異常包裹面板</p> }));
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));
const raw: WarehouseDTO = { id: 81, code: "SYN_RAW_81", name: "合成收件倉", recipient: "小跑豬+[您的姓名]", phone: "020-SYN-001", postalCode: "SYN000", address: "合成完整地址28號139鋪", isDefault: false, isActive: true, revision: 17, createdAt: "2026-12-16T00:00:00Z", updatedAt: "2026-12-16T00:00:00Z" };
let dom: any, host: HTMLDivElement, root: any, createRoot: any, Content: any;
const saved = new Map<string, PropertyDescriptor | undefined>();
const deferred = () => { let resolve!: (x: any) => void; const promise = new Promise<any>(r => { resolve = r; }); return { promise, resolve }; };
const text = () => host.textContent ?? "";
const panel = () => host.querySelector('[data-admin-work-panel="warehouses"]')!;
function button(label: string) { const el = Array.from(host.querySelectorAll("button")).find(b => b.textContent?.trim() === label); if (!el) throw Error("Missing button: " + label); return el as HTMLButtonElement; }
async function drain() { await act(async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); }); }
async function render() { await act(async () => root.render(<Content />)); await drain(); }
async function click(label: string) { await act(async () => button(label).click()); await drain(); }
function field(label: string) { const el = Array.from(panel().querySelectorAll("label")).find(x => x.textContent?.startsWith(label)); if (!el) throw Error("Missing field: " + label); return (el.getAttribute("for") ? document.getElementById(el.getAttribute("for")!) : el.querySelector("input,textarea")) as HTMLInputElement | HTMLTextAreaElement; }
async function fill(label: string, value: string) { const el = field(label); const proto = el.tagName === "TEXTAREA" ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype; await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value); el.dispatchEvent(new dom.window.Event("input", { bubbles: true })); }); await drain(); }
async function submit() { await act(async () => panel().querySelector("form")!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }))); await drain(); }
function noWrites() { for (const f of [h.save, h.active, h.defaults, h.assign]) expect(f).not.toHaveBeenCalled(); }
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:4312/admin/warehouses", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "DocumentFragment", "Event", "MouseEvent", "MutationObserver", "getComputedStyle", "IS_REACT_ACT_ENVIRONMENT"]) { saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : dom.window[key] }); }
  Object.defineProperty(dom.window.navigator, "clipboard", { configurable: true, value: { writeText: h.write } });
  ({ createRoot } = await import("react-dom/client")); ({ AdminWarehousesContent: Content } = await import("../client/src/pages/admin/AdminWarehouses"));
});
beforeEach(() => {
  vi.clearAllMocks(); h.rows = [{ ...raw }]; h.current = true; h.pending = false;
  h.refetch.mockImplementation(async () => ({ data: h.rows })); h.write.mockResolvedValue(undefined); h.invalidate.mockResolvedValue(undefined); h.confirm.mockReturnValue(false); dom.window.confirm = h.confirm;
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("REAL_NETWORK_FORBIDDEN"); }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
afterAll(() => { dom.window.close(); for (const [key, descriptor] of Array.from(saved)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key]; } });
describe("1217 warehouse admin actual ReactDOM (synthetic transport only)", () => {
  it("raw legacy card shows member-number rule, unchanged phone/address/code, and no implicit save", async () => {
    await render(); expect(text()).toContain(WAREHOUSE_RECIPIENT_RULE); expect(text()).not.toContain("[您的姓名]");
    for (const value of [raw.phone, raw.address, raw.code]) expect(text()).toContain(value);
    expect(h.rows[0].recipient).toBe(raw.recipient); expect(host.querySelectorAll("[data-admin-work-panel]")).toHaveLength(3); noWrites();
  });
  it("new warehouse fixed rule requires no template knowledge and sends original complete payload", async () => {
    await render(); await click("新增倉庫"); const fixed = field("倉庫收件人規則"); expect(fixed.value).toBe(WAREHOUSE_RECIPIENT_RULE); expect((fixed as HTMLInputElement).readOnly).toBe(true);
    for (const [name, value] of [["倉庫代碼", "syn_new"], ["倉庫名稱", "合成新倉"], ["倉庫收件電話", "SYN_PHONE_NEW"], ["郵遞區號", "SYN_POST"], ["客戶寄貨使用的完整倉址", "合成新完整倉址"]]) await fill(name, value);
    await submit(); expect(h.save).toHaveBeenCalledOnce(); expect(h.save.mock.calls[0][0]).toEqual({ code: "SYN_NEW", name: "合成新倉", recipient: WAREHOUSE_RECIPIENT_TEMPLATE, phone: "SYN_PHONE_NEW", postalCode: "SYN_POST", address: "合成新完整倉址", isActive: true });
    expect(h.active).not.toHaveBeenCalled(); expect(h.defaults).not.toHaveBeenCalled(); expect(h.assign).not.toHaveBeenCalled();
  });
  it("edit normalizes legacy only on explicit submit, preserving id, original revision and contact fields", async () => {
    await render(); await click("編輯"); noWrites(); expect(h.rows[0].recipient).toBe(raw.recipient); await submit();
    expect(h.save).toHaveBeenCalledWith({ id: raw.id, expectedRevision: raw.revision, code: raw.code, name: raw.name, recipient: WAREHOUSE_RECIPIENT_TEMPLATE, phone: raw.phone, postalCode: raw.postalCode, address: raw.address, isActive: true });
  });
  it("opening and canceling an untouched normalized edit never dirties or saves raw data", async () => {
    await render(); await click("編輯"); await click("取消編輯"); expect(h.confirm).not.toHaveBeenCalled(); expect(panel().querySelector("form")).toBeNull(); expect(h.rows[0]).toEqual(raw); noWrites();
  });
  it("dirty cancel can be denied then confirmed, without any write", async () => {
    await render(); await click("編輯"); await fill("倉庫名稱", "未保存名稱"); await click("取消編輯"); expect(h.confirm).toHaveBeenCalledOnce(); expect(field("倉庫名稱").value).toBe("未保存名稱");
    h.confirm.mockReturnValue(true); await click("取消編輯"); expect(panel().querySelector("form")).toBeNull(); noWrites();
  });
  it("dirty back/work switch and browser leave are guarded; allowed return retains draft", async () => {
    await render(); await click("編輯"); await fill("倉庫收件電話", "UNSAVED_PHONE");
    const event = new dom.window.Event("beforeunload", { cancelable: true }); dom.window.dispatchEvent(event); expect(event.defaultPrevented).toBe(true);
    await click("異常包裹"); expect(panel().hasAttribute("hidden")).toBe(false); h.confirm.mockReturnValue(true); await click("異常包裹"); expect(panel().hasAttribute("hidden")).toBe(true);
    await click("倉庫資料"); expect(field("倉庫收件電話").value).toBe("UNSAVED_PHONE"); noWrites();
  });
  it("pending original save blocks submit/cancel/back, retaining original CAS payload", async () => {
    await render(); await click("編輯"); h.pending = true; await render(); await submit(); await click("取消編輯"); await click("異常包裹");
    expect(panel().hasAttribute("hidden")).toBe(false); expect(field("倉庫名稱").value).toBe(raw.name); expect(button("取消編輯").disabled).toBe(true); noWrites();
  });
  it("official copy is only a labelled template; no admin RP or name, no saved mutation", async () => {
    await render(); await click("複製官方倉庫地址模板"); expect(h.write).toHaveBeenCalledOnce(); const copy = h.write.mock.calls[0][0]; expect(copy).toBe(officialWarehouseAddress(raw)); expect(copy).toContain("非客戶完整寄倉資料"); expect(copy).toContain("收件人規則：" + WAREHOUSE_RECIPIENT_RULE); expect(copy).not.toMatch(/您的姓名|RP\d/); expect(copy).toContain(raw.phone); expect(copy).toContain(raw.address); noWrites();
  });
  it("stale warehouse copy refuses changed raw fields and read errors", async () => {
    await render(); h.refetch.mockResolvedValue({ data: [{ ...raw, phone: "CHANGED" }] }); await click("複製官方倉庫地址模板"); expect(h.write).not.toHaveBeenCalled();
    h.refetch.mockResolvedValue({ data: [raw], error: Error("UNKNOWN") }); await click("複製官方倉庫地址模板"); expect(h.write).not.toHaveBeenCalled(); noWrites();
  });
  it("late copy after scope loss, and submit when no longer current, do nothing", async () => {
    await render(); const wait = deferred(); h.refetch.mockReturnValue(wait.promise); await click("複製官方倉庫地址模板"); h.current = false; wait.resolve({ data: [raw] }); await drain(); expect(h.write).not.toHaveBeenCalled();
    h.current = true; await click("編輯"); h.current = false; await submit(); noWrites();
  });
  it("UNKNOWN error is displayed safely and never triggers automatic resend or new default", async () => {
    await render(); await click("編輯"); await act(async () => h.saveOptions.onError(Error("UNKNOWN"))); await drain();
    expect(text()).toContain("結果不明時請勿重送"); expect(text()).not.toContain("UNKNOWN"); expect(field("倉庫名稱").value).toBe(raw.name); noWrites();
  });
});
describe("1217 template helpers preserve original contracts", () => {
  it("known legacy placeholder variants normalize but literal official values are preserved", () => {
    for (const value of ["小跑豬+[您的姓名]", "小跑豬＋［您的姓名］", "小跑豬+【姓名】"]) expect(normalizeWarehouseRecipientTemplate(value)).toBe(WAREHOUSE_RECIPIENT_TEMPLATE);
    for (const value of ["原倉收件人", "小跑豬", "小跑豬+RP_SYN_123", WAREHOUSE_RECIPIENT_TEMPLATE]) expect(normalizeWarehouseRecipientTemplate(value)).toBe(value);
    expect(buildWarehouse(warehouseDraft({ ...raw, recipient: "原倉收件人" })).recipient).toBe("原倉收件人");
  });
  it("new template is prefilled, while empty phone/address remain invalid and edit cannot omit CAS", () => {
    expect(warehouseDraft()).toMatchObject({ recipient: WAREHOUSE_RECIPIENT_TEMPLATE, phone: "", address: "" }); expect(() => buildWarehouse(warehouseDraft())).toThrow(); expect(() => buildWarehouse({ ...warehouseDraft(raw), expectedRevision: undefined })).toThrow();
  });
  it("legacy member helper retains trusted member number and never derives it from a name", () => {
    expect(getWarehouseRecipient(true, " RP_SYN_99 ")).toBe("小跑豬+RP_SYN_99"); expect(getWarehouseRecipient(false, "RP_SYN_99")).toBe("小跑豬+會員"); expect(warehouseUiMessage(Error("UNKNOWN"))).toContain("結果不明時請勿重送");
  });
});
