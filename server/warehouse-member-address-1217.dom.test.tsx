import React, { act } from "react";
import { createRequire } from "node:module";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetWebSession } from "../client/src/lib/v402W0/session";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const { JSDOM } = createRequire(import.meta.url)("/home/ubuntu/reports/warehouse-recipient-20261204-1027/tools/warehouse-ui/node_modules/jsdom");
const h = vi.hoisted(() => ({ account: null as any, rows: [] as any[], query: null as any, list: vi.fn(), me: vi.fn(), write: vi.fn(), share: vi.fn(), utils: null as any }));
// Only the RPC/clipboard boundaries are synthetic: ReactDOM, auth, session, useWHRead,
// components, UI controls and member projection/serialization all remain real.
vi.mock("../client/src/lib/trpc", () => ({ trpc: {
  useUtils: () => h.utils,
  auth: { me: { useQuery: () => h.query }, logout: { useMutation: () => ({ isPending: false, error: null }) } },
  public: { uiText: { useQuery: () => ({ data: { entries: [] }, isError: false }) } },
} }));
const raw = Object.freeze({ id: 71, code: "SYN_ADDR", name: "合成寄倉", recipient: "小跑豬+[您的姓名]", phone: "020-SYN-001", postalCode: "SYN_POST", address: "合成路28號139鋪＋會員編號", isDefault: true });
let dom: any, root: any, host: HTMLDivElement, createRoot: any, Card: any, Picker: any;
let queryClient: QueryClient;
const saved = new Map<string, PropertyDescriptor | undefined>();
const deferred = () => { let resolve!: (v: any) => void; const promise = new Promise<any>(r => { resolve = r; }); return { promise, resolve }; };
async function drain() { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); }
async function render(memberNo = h.account?.memberNo, ready = true) { await act(async () => root.render(<Card memberNo={memberNo} memberReady={ready} />)); await drain(); }
const preview = () => host.querySelector('[aria-label="收件分享預覽"]')?.textContent ?? "";
function button(label: string) { const b = Array.from(host.querySelectorAll("button")).find(x => x.textContent?.trim() === label || x.getAttribute("aria-label") === label); if (!b) throw Error("Missing " + label); return b; }
async function click(label: string) { await act(async () => button(label).click()); await drain(); }
function account(id: number | null, memberNo?: string | null) { h.account = id ? { id, memberNo, name: "不可推算會員姓名" } : null; h.query = { data: h.account, isLoading: false, error: null, isPlaceholderData: false, refetch: vi.fn() }; }
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:4312/", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "DocumentFragment", "Event", "MouseEvent", "MutationObserver", "getComputedStyle", "IS_REACT_ACT_ENVIRONMENT"]) { saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : dom.window[key] }); }
  Object.defineProperty(dom.window.navigator, "clipboard", { configurable: true, value: { writeText: h.write } });
  Object.defineProperty(dom.window.navigator, "share", { configurable: true, value: h.share });
  ({ createRoot } = await import("react-dom/client")); ({ MemberWarehouseShareCard: Card } = await import("../client/src/components/MemberWarehouseShareCard")); ({ WarehousePicker: Picker } = await import("../client/src/components/WarehousePicker"));
});
beforeEach(async () => {
  vi.clearAllMocks(); account(701, "RP_SYN_A71"); h.rows = [raw];
  h.write.mockResolvedValue(undefined); h.share.mockResolvedValue(undefined); h.list.mockImplementation(async () => h.rows); h.me.mockImplementation(async () => h.account);
  h.utils = { client: { warehouses: { list: { query: h.list } }, auth: { me: { query: h.me } }, adminRoles: { myPermissions: { query: async () => [] } } } };
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await resetWebSession(701); host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("REAL_NETWORK_FORBIDDEN"); }));
});
afterEach(async () => { await act(async () => root.unmount()); queryClient.clear(); host.remove(); vi.unstubAllGlobals(); });
afterAll(() => { dom.window.close(); for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key]; } });
describe("1217 member warehouse address actual ReactDOM and clipboard", () => {
  it.each([["＋會員編號", "＋"], ["＋[套用會員編號]", "＋"], ["+[套用会员编号]", "+"]])("same trusted full member in preview, single/complete clipboard and share for %s; raw unchanged", async (suffix, plus) => {
    const selected = Object.freeze({ ...raw, address: `合成路28號139鋪${suffix}` }); h.rows = [selected];
    await render(); expect(React.useState).not.toHaveProperty("mock"); expect(preview()).toContain(`地址：合成路28號139鋪${plus}RP_SYN_A71`); expect(preview()).toContain("收件人：小跑豬+RP_SYN_A71");
    await click("複製地址"); expect(h.write).toHaveBeenLastCalledWith(`合成路28號139鋪${plus}RP_SYN_A71`);
    await click("複製已選欄位"); expect(h.write).toHaveBeenLastCalledWith(preview()); expect(h.me).toHaveBeenCalledOnce();
    await click("分享給廠商"); expect(h.share.mock.calls[0][0].text).toBe(preview()); expect(preview()).toContain(raw.phone); expect(preview()).toContain(raw.postalCode); expect(selected.address).toBe(`合成路28號139鋪${suffix}`);
  });
  it("A to B actual session reset removes A immediately and copies only B", async () => {
    await render(); account(702, "RP_SYN_B72"); await act(async () => resetWebSession(702)); await render();
    expect(host.textContent).not.toContain("RP_SYN_A71"); expect(preview()).toContain("合成路28號139鋪＋RP_SYN_B72"); await click("複製已選欄位"); expect(h.write.mock.calls[0][0]).toBe(preview());
  });
  it.each([null, "", "  ", "RP_BAD\nOTHER"])("missing/unsafe own member %s cannot expose or copy an address token", async member => {
    account(701, member); await render(); expect(preview()).not.toContain("合成路28號139鋪"); expect(button("複製地址").disabled).toBe(true); await click("複製已選欄位"); expect(h.write).not.toHaveBeenCalled();
  });
  it("stale other-account prop, unready identity and logout cannot copy previous personalized address", async () => {
    await render(); account(702, "RP_SYN_B72"); await act(async () => resetWebSession(702)); await render("RP_SYN_A71"); expect(preview()).not.toContain("RP_SYN_A71"); expect(button("複製地址").disabled).toBe(true);
    await render("RP_SYN_B72", false); expect(button("複製地址").disabled).toBe(true);
    account(null); await act(async () => resetWebSession()); await render("RP_SYN_A71", false); await click("複製已選欄位"); expect(h.write).not.toHaveBeenCalled(); expect(host.textContent).not.toContain("RP_SYN_A71");
  });
  it.each(["switch", "logout", "unmount"])("late me recheck after %s never writes clipboard", async action => {
    await render(); const late = deferred(); h.me.mockReturnValueOnce(late.promise); await click("複製已選欄位");
    if (action === "unmount") { await act(async () => root.unmount()); root = createRoot(host); }
    else { account(action === "switch" ? 702 : null, "RP_SYN_B72"); await act(async () => resetWebSession(action === "switch" ? 702 : null)); await render(undefined, action === "switch"); }
    late.resolve({ id: 701, memberNo: "RP_SYN_A71" }); await drain(); expect(h.write).not.toHaveBeenCalled(); expect(host.textContent).not.toContain("RP_SYN_A71");
  });
  it.each([{ id: 701, memberNo: null }, { id: 999, memberNo: "RP_OTHER" }, { id: 701, memberNo: "RP_CHANGED" }])("fresh me mismatch %j never copies cached values", async me => {
    await render(); h.me.mockResolvedValueOnce(me); await click("複製已選欄位"); expect(h.write).not.toHaveBeenCalled(); expect(host.textContent).toContain("收件資訊已更新");
  });
  it("warehouse changed during recheck requires review instead of copying old address", async () => {
    await render(); h.list.mockResolvedValueOnce([{ ...raw, address: "合成新路88號+[會員編號]" }]); await click("複製已選欄位"); expect(h.write).not.toHaveBeenCalled(); expect(preview()).toContain("合成新路88號+RP_SYN_A71"); expect(host.textContent).toContain("收件資訊已更新");
  });
  it("prealert picker projects the same address and retains no-selection behavior, raw phone and postal code", async () => {
    const props = { warehouses: [raw], value: 71, onChange: vi.fn() };
    await act(async () => root.render(<QueryClientProvider client={queryClient}><Picker {...props} memberNo="RP_SYN_A71" /></QueryClientProvider>)); expect(host.textContent).toContain("合成路28號139鋪＋RP_SYN_A71"); expect(host.textContent).toContain(raw.phone); expect(host.textContent).toContain(raw.postalCode);
    await act(async () => root.render(<QueryClientProvider client={queryClient}><Picker {...props} memberNo={null} /></QueryClientProvider>)); expect(host.textContent).not.toContain(raw.address); expect(host.textContent).toContain("會員編號待確認");
    await act(async () => root.render(<QueryClientProvider client={queryClient}><Picker {...props} value={null} memberNo="RP_SYN_A71" /></QueryClientProvider>)); expect(host.textContent).not.toContain("合成路28號139鋪");
  });
  it("literal token-free address is copied unchanged without adding a member suffix", async () => {
    h.rows = [{ ...raw, address: "合成固定路18號 RP_LITERAL" }]; await render(); await click("複製已選欄位"); expect(h.write.mock.calls[0][0]).toContain("地址：合成固定路18號 RP_LITERAL"); expect(h.write.mock.calls[0][0]).not.toContain("RP_LITERAL＋");
  });
});
