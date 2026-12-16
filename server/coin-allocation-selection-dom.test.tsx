import React, { act } from "react";
import { createRequire } from "node:module";
import type { Root } from "react-dom/client";
import { beforeAll, beforeEach, afterAll, afterEach, describe, it, expect, vi } from "vitest";
vi.mock("../client/src/components/UiText", () => ({ UiText: ({ fallback }: { fallback: string }) => fallback }));
const { JSDOM } = createRequire(import.meta.url)("/home/ubuntu/reports/pkg-fix-20261130/tools/users-qa/node_modules/jsdom");
const h = vi.hoisted(() => ({ scope: { accountId: 11, epoch: 1 }, fetch: vi.fn(), sources: vi.fn(), accounts: vi.fn(), prepare: vi.fn(), sourceError: null as any }));
vi.mock("../client/src/lib/v402WH/useWHRead", () => ({ useWHSession: () => h.scope }));
vi.mock("../client/src/lib/v402W0/session", () => ({ isCurrentWebSession: (s: any) => s.accountId === h.scope.accountId && s.epoch === h.scope.epoch }));
const member = { id: 201, memberNo: "EXACT-201", name: "本人會員" };
const source = { basisReceiptId: "11111111-1111-4111-8111-111111111111", result: { sourceKey: "shipment:99", capCents: 50000, basis: { budgetMainCents: 2000000 } } };
vi.mock("../client/src/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ piggyCoins: { adminAccounts: { fetch: h.fetch } } }),
  piggyCoins: {
    adminAccounts: { useQuery: (input: any, options: any) => ({ data: options.enabled ? { items: [{ id: 201, memberNo: "EXACT-201", name: "本人會員" }] } : undefined, isFetching: false, refetch: h.accounts }) },
    adminDailySources: { useQuery: (input: any, options: any) => ({ data: options.enabled ? { items: [{ basisReceiptId: "11111111-1111-4111-8111-111111111111", result: { sourceKey: "shipment:99", capCents: 50000, basis: { budgetMainCents: 2000000 } } }] } : undefined, error: h.sourceError, isFetching: false, refetch: h.sources }) },
  },
} }));
let dom: any, root: Root, host: HTMLDivElement, createRoot: typeof import("react-dom/client").createRoot, Component: typeof import("../client/src/components/CoinOperationsAdmin").CoinActivityAllocationAdmin;
const saved = new Map<string, PropertyDescriptor | undefined>();
const activities: any[] = [{ id: "threads_post", title: "Threads 貼文", coins: 1000, periods: 3, enabled: true, verifiedEvent: "ADMIN_EXTERNAL_POST_VERIFIED", platform: "threads" }, { id: "academy", title: "學堂占位", coins: 2100, periods: 1, enabled: true, verifiedEvent: "INVENTED", platform: "manual" }];
const drain = async () => { await act(async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); }); };
const button = (label: string) => { const b = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find(b => b.textContent === label); expect(b, label).toBeTruthy(); return b!; };
const click = async (label: string) => { await act(async () => button(label).click()); await drain(); };
const render = async (disabled = false, evidence = "人工核實來源") => {
  await act(async () => root.render(<Component activities={activities} disabled={disabled} allocation={null} onAllocate={h.prepare} />)); await drain();
  const input = host.querySelector<HTMLTextAreaElement>("#coin-allocation-evidence")!;
  await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value")!.set!.call(input, evidence); input.dispatchEvent(new dom.window.Event("input", { bubbles: true })); }); await drain();
};
const fill = async (value: string) => { const n = host.querySelector<HTMLInputElement>("#coin-allocation-user")!; await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(n, value); n.dispatchEvent(new dom.window.Event("input", { bubbles: true })); }); await drain(); };
async function select() { await render(); await fill("EXACT-201"); await click("搜尋申請會員"); await click("選定會員：EXACT-201 · 本人會員（帳號 #201）"); await click("選擇原來源：shipment:99"); await click("預留活動：Threads 貼文"); }
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/admin/piggy-coins", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "Element", "Node", "Event", "MutationObserver", "IS_REACT_ACT_ENVIRONMENT"]) { saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : Reflect.get(dom.window, key) }); }
  ({ createRoot } = await import("react-dom/client")); ({ CoinActivityAllocationAdmin: Component } = await import("../client/src/components/CoinOperationsAdmin"));
});
beforeEach(() => { h.scope = { accountId: 11, epoch: 1 }; h.sourceError = null; h.prepare.mockReset(); h.sources.mockReset().mockResolvedValue({ data: { items: [source] } }); h.fetch.mockReset().mockResolvedValue({ items: [member] }); host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
afterAll(() => { for (const [k, d] of saved) if (d) Object.defineProperty(globalThis, k, d); else Reflect.deleteProperty(globalThis, k); dom.window.close(); });
describe("existing activity allocation member/source selection real DOM", () => {
  it("searches exact member and selects source without manual technical ID, placeholders excluded", async () => {
    await select(); expect(host.textContent).toContain("已選會員：EXACT-201 · 本人會員"); expect(host.querySelector("#coin-allocation-key")).toBeNull(); expect(host.textContent).not.toContain("學堂占位");
    await click("確認分配申請資格並預留成本"); expect(h.prepare).toHaveBeenCalledTimes(1);
    const payload = await h.prepare.mock.calls[0][0](); expect(payload).toMatchObject({ userId: 201, activityId: "threads_post", basisReceiptId: source.basisReceiptId, evidence: "人工核實來源" }); expect(payload.commitmentKey).toMatch(/^activity:[a-f0-9-]{36}$/); expect(h.fetch).toHaveBeenCalledWith({ search: "EXACT-201", limit: 20 }, { staleTime: 0 });
  });
  it("editing member clears selected source and cannot dispatch original prepare", async () => { await select(); await fill("另一會員"); expect(button("確認分配申請資格並預留成本").disabled).toBe(true); expect(host.textContent).not.toContain("已選會員"); expect(h.prepare).not.toHaveBeenCalled(); });
  it("disabled financial parent or blank/too-long evidence cannot allocate", async () => { await select(); for (const note of [" ", "字".repeat(4001)]) { await render(false, note); expect(button("確認分配申請資格並預留成本").disabled).toBe(true); } await render(true); expect(button("確認分配申請資格並預留成本").disabled).toBe(true); });
  it("changed source or member fails read-only prepare without another writer", async () => {
    await select(); await click("確認分配申請資格並預留成本"); h.sources.mockResolvedValue({ data: { items: [] } }); await expect(h.prepare.mock.calls[0][0]()).rejects.toThrow("原來源已變更"); h.sources.mockResolvedValue({ data: { items: [source] } }); h.fetch.mockResolvedValue({ items: [] }); await expect(h.prepare.mock.calls[0][0]()).rejects.toThrow("會員資料已變更");
  });
});
