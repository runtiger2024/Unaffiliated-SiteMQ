vi.mock("../client/src/components/UiText", () => ({ UiText: ({ fallback }: { fallback: string }) => fallback }));
import React, { act } from "react";
import { createRequire } from "node:module";
import type { Root } from "react-dom/client";
import { beforeAll, afterAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { coinReviewPayload, coinReviewDue, coinReviewGroupFromHash, coinReviewPath, type CoinReviewTask } from "../client/src/lib/coinAdminReview";
import { groupAdminNavigation, adminNavigationMatches } from "../client/src/lib/adminNavigationV22";
const { JSDOM } = createRequire(import.meta.url)("/home/ubuntu/reports/pkg-fix-20261130/tools/users-qa/node_modules/jsdom");
const h = vi.hoisted(() => ({
  user: { id: 11, role: "admin", isActive: true } as any, scope: { accountId: 11, epoch: 1 }, loading: false, error: null as any,
  items: [] as any[], queries: [] as any[], mutations: [] as any[], taskError: null as any, fetching: false,
  me: vi.fn(), fetch: vi.fn(), review: vi.fn(), verify: vi.fn(), receipt: vi.fn(), navigate: vi.fn(), cancel: vi.fn(), remove: vi.fn(), scroll: vi.fn(), refetch: vi.fn(),
}));
vi.mock("../client/src/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user, sessionScope: h.scope, loading: h.loading, error: h.error, refresh: h.me }) }));
vi.mock("../client/src/lib/v402W0/session", () => ({ getWebSession: () => ({ ...h.scope }), isCurrentWebSession: (s: any) => s.accountId === h.scope.accountId && s.epoch === h.scope.epoch }));
vi.mock("../client/src/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => <div>{children}</div> }));
vi.mock("../client/src/components/CoinProgramAdmin", () => ({ CoinProgramAdmin: () => null }));
vi.mock("../client/src/components/CoinManualAdjustmentAdmin", () => ({ CoinManualAdjustmentAdmin: () => null }));
vi.mock("../client/src/components/CoinOperationsAdmin", () => ({ CoinReadAdmin: () => null, CoinActivityAllocationAdmin: () => null, useCoinAdminPullRefresh: () => ({ handlers: {} }) }));
vi.mock("@tanstack/react-query", () => { const client = { cancelQueries: h.cancel, removeQueries: h.remove }; return { useQueryClient: () => client }; });
vi.mock("wouter", () => ({ useLocation: () => ["/admin/piggy-coins", h.navigate] }));
vi.mock("../client/src/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ piggyCoins: { task: { fetch: h.fetch } } }),
  piggyCoins: {
    task: { useQuery: (input: any, options: any) => {
      h.queries.push({ input, options });
      if (input.requestId) return { refetch: h.receipt };
      const items = h.items.filter(r => input.group === "ambassador" ? r.activityId === "ambassador_launch" : r.activityId !== "ambassador_launch").filter(r => !input.status || r.status === input.status);
      return { data: { items, total: items.length, page: input.page, pageSize: 30, hasMore: false }, error: h.taskError, isFetching: h.fetching, isLoading: false, refetch: h.refetch };
    } },
    rules: { useQuery: () => ({ data: { revision: 3, enabled: false, effectiveAt: null, activities: [{ id: "threads_post", title: "Threads 原正式活動名稱" }], ambassador: { enabled: true, effectiveAt: "2026-12-15T09:23:00Z" } }, refetch: h.refetch, isFetching: false }) },
    shop: { useQuery: () => ({ data: { items: [] }, refetch: h.refetch, isFetching: false }) },
    adminReview: { useMutation: (o: any) => { h.mutations.push(o); return { mutateAsync: h.review, isPending: false }; } },
    adminVerifyDue: { useMutation: (o: any) => { h.mutations.push(o); return { mutateAsync: h.verify, isPending: false }; } },
    adminSaveRules: { useMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) },
    adminAllocateActivity: { useMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) },
  },
} }));
const ordinary: CoinReviewTask = { id: "11111111-1111-4111-8111-111111111111", activityId: "threads_post", userId: 201, memberNo: "EXACT-201", memberName: "本人申請會員", status: "PENDING", url: "https://www.threads.net/@qa/post/abc", evidence: "本人原創作品說明", periods: 3, periodsPaid: 0, nextDueAt: null, lastPaidAt: null };
const ambassador: CoinReviewTask = { ...ordinary, id: "22222222-2222-4222-8222-222222222222", activityId: "ambassador_launch", userId: 202, memberNo: "EXACT-202", status: "PENDING", phrase: "MYWORD", durationSeconds: 180, periods: 1 };
let dom: any, root: Root, host: HTMLDivElement;
let createRoot: typeof import("react-dom/client").createRoot, Component: typeof import("../client/src/pages/admin/AdminPiggyCoins").default;
const saved = new Map<string, PropertyDescriptor | undefined>();
const visible = (node: Element) => !node.closest("[hidden], [inert]");
const text = () => { const clone = host.cloneNode(true) as HTMLElement; clone.querySelectorAll("[hidden], [inert]").forEach(node => node.remove()); return clone.textContent ?? ""; };
const button = (label: string) => { const b = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find(b => visible(b) && b.textContent === label); expect(b, `${label}: ${text()}`).toBeTruthy(); return b!; };
const drain = async () => { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); };
const render = async () => { await act(async () => root.render(<Component />)); await drain(); };
const click = async (label: string) => { await act(async () => button(label).click()); await drain(); };
const open = () => click("查看並核對申請");
async function fill(value: string) {
  const n = Array.from(host.querySelectorAll<HTMLTextAreaElement>('textarea[id^="coin-evidence-"]')).find(visible)!;
  expect(n).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value")!.set!.call(n, value); n.dispatchEvent(new dom.window.Event("input", { bubbles: true })); }); await drain();
}
function deferred() { let resolve!: (v: any) => void, reject!: (e: Error) => void; const promise = new Promise<any>((r, j) => { resolve = r; reject = j; }); return { promise, resolve, reject }; }
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/admin/piggy-coins", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "DocumentFragment", "HTMLElement", "HTMLInputElement", "HTMLButtonElement", "HTMLTextAreaElement", "Element", "Node", "Event", "MouseEvent", "CustomEvent", "MutationObserver", "getComputedStyle", "sessionStorage", "IS_REACT_ACT_ENVIRONMENT"]) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : Reflect.get(dom.window, key) });
  }
  dom.window.HTMLElement.prototype.scrollIntoView = h.scroll;
  ({ createRoot } = await import("react-dom/client")); ({ default: Component } = await import("../client/src/pages/admin/AdminPiggyCoins"));
});
beforeEach(() => {
  window.sessionStorage.clear(); window.history.replaceState({}, "", "/admin/piggy-coins");
  h.user = { id: 11, role: "admin", isActive: true }; h.scope = { accountId: 11, epoch: 1 }; h.loading = false; h.error = null;
  h.items = [structuredClone(ordinary), structuredClone(ambassador)]; h.queries = []; h.mutations = []; h.taskError = null; h.fetching = false;
  window.confirm = vi.fn(() => true);
  h.scroll.mockClear(); h.navigate.mockReset().mockImplementation((url: string) => { window.history.pushState({}, "", url); window.dispatchEvent(new dom.window.Event("pushState")); });
  h.me.mockReset().mockImplementation(async () => ({ data: h.user })); h.fetch.mockReset().mockImplementation(async (input: any) => ({ items: h.items.filter(r => r.id === input.id) }));
  h.review.mockReset().mockResolvedValue({ state: "CONFIRMED", receiptId: "original-receipt" }); h.verify.mockReset().mockResolvedValue({ state: "CONFIRMED", receiptId: "original-receipt" });
  h.receipt.mockReset().mockResolvedValue({ data: { state: "UNKNOWN" } }); h.refetch.mockReset().mockResolvedValue({ data: { items: [] } });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
afterAll(() => { for (const [key, d] of saved) if (d) Object.defineProperty(globalThis, key, d); else Reflect.deleteProperty(globalThis, key); dom.window.close(); });
describe("original promotion review page real DOM", () => {
  it("renders formal activity/status and exact owner identity with no raw activity code", async () => { await render(); expect(text()).toContain("Threads 原正式活動名稱 · 待審核"); expect(text()).toContain("申請會員：EXACT-201 · 本人申請會員（帳號 #201）"); expect(text()).not.toContain("threads_post · PENDING"); expect(text()).not.toContain("EXACT-202"); expect(text()).not.toContain("核實通過／發首期"); await open(); expect(button("核實通過／發首期").disabled).toBe(true); });
  it.each(["#coin-application-review", "#ambassador-review", "#ambassador"])("initial hash %s selects the original group and exact application without forced scrolling", async hash => { window.history.replaceState({}, "", "/admin/piggy-coins" + hash); await render(); expect(button(hash === "#coin-application-review" ? "活動審核" : "大使申請").getAttribute("aria-pressed")).toBe("true"); expect(h.scroll).not.toHaveBeenCalled(); expect(text()).toContain(hash === "#coin-application-review" ? "EXACT-201" : "EXACT-202"); });
  it("switch group retains each original draft, queries group before limit and returns to the same list", async () => {
    await render(); await open(); await fill("第一組證據"); await click("大使申請");
    expect(window.location.hash).toBe("#ambassador-review"); expect(text()).toContain("EXACT-202"); expect(text()).not.toContain("EXACT-201");
    await open(); expect(Array.from(host.querySelectorAll<HTMLTextAreaElement>('textarea[id^="coin-evidence-"]')).find(visible)!.value).toBe("");
    expect(h.queries.some(q => q.input.admin === true && q.input.group === "ambassador" && q.input.pageSize === 30)).toBe(true);
    await click("活動審核"); expect(Array.from(host.querySelectorAll<HTMLTextAreaElement>('textarea[id^="coin-evidence-"]')).find(visible)!.value).toBe("第一組證據");
    expect(window.confirm).toHaveBeenCalledWith("尚有未儲存內容，確定離開？");
    await click("返回清單"); expect(text()).toContain("EXACT-201"); expect(text()).not.toContain("核實通過／發首期");
    expect(h.navigate).toHaveBeenLastCalledWith(coinReviewPath("activities")); expect(h.review).not.toHaveBeenCalled();
  });
  it("hashchange and popstate reselect group without mutation", async () => { await render(); await act(async () => { window.history.replaceState({}, "", "/admin/piggy-coins#ambassador-review"); window.dispatchEvent(new dom.window.Event("hashchange")); }); await drain(); expect(text()).toContain("EXACT-202"); await act(async () => { window.history.replaceState({}, "", "/admin/piggy-coins#coin-application-review"); window.dispatchEvent(new dom.window.Event("popstate")); }); await drain(); expect(text()).toContain("EXACT-201"); expect(h.review).not.toHaveBeenCalled(); });
  it("fresh original id read precedes exactly one review and persists actor receipt lock before mutation", async () => {
    await render(); await open(); await fill("  人工核實作品有效  ");
    h.review.mockImplementation(async (input: any) => { expect(JSON.parse(window.sessionStorage.getItem("runpiggy_coin_admin_receipt_v1_11")!)).toMatchObject({ accountId: 11, kind: "adminReview", requestId: input.requestId }); return { state: "CONFIRMED", receiptId: "original-receipt" }; });
    const b = button("核實通過／發首期"); await act(async () => { b.click(); b.click(); }); await drain();
    expect(h.fetch).toHaveBeenCalledWith({ admin: true, id: ordinary.id, group: "activities" }, { staleTime: 0 });
    expect(h.review).toHaveBeenCalledTimes(1); expect(h.review.mock.calls[0][0]).toMatchObject({ submissionId: ordinary.id, decision: "APPROVE", evidence: "人工核實作品有效" }); expect(window.sessionStorage.length).toBe(0); expect(h.mutations.every(o => o.retry === false)).toBe(true);
  });
  it("changed status or original work on fresh read never writes/persists", async () => { await render(); await open(); await fill("人工核實作品"); h.fetch.mockResolvedValue({ items: [{ ...ordinary, url: "https://www.threads.net/@qa/post/changed" }] }); await click("核實通過／發首期"); expect(h.review).not.toHaveBeenCalled(); expect(window.sessionStorage.length).toBe(0); });
  it("delayed fresh read blocks group changes and an expired actor never reviews the old group", async () => {
    const d = deferred(); h.fetch.mockReturnValue(d.promise); await render(); await open(); await fill("一般活動證據");
    await click("核實通過／發首期"); expect(button("大使申請").disabled).toBe(true); await click("大使申請");
    expect(button("活動審核").getAttribute("aria-pressed")).toBe("true");
    h.scope = { accountId: 11, epoch: 2 }; await act(async () => d.resolve({ items: [ordinary] })); await drain();
    expect(h.review).not.toHaveBeenCalled(); expect(window.sessionStorage.length).toBe(0);
  });
  it("UNKNOWN retains the original request, blocks switching, queries only the original receipt and never resends", async () => {
    await render(); await open(); await fill("人工核實作品"); h.review.mockRejectedValue(new Error("response lost")); await click("核實通過／發首期");
    const old = window.sessionStorage.getItem("runpiggy_coin_admin_receipt_v1_11"); expect(old).toBeTruthy();
    expect(button("大使申請").disabled).toBe(true); await click("大使申請"); expect(button("活動審核").getAttribute("aria-pressed")).toBe("true");
    expect(button("核實通過／發首期").disabled).toBe(true); await click("查詢原請求收據");
    expect(h.receipt).toHaveBeenCalledTimes(1); expect(window.sessionStorage.getItem("runpiggy_coin_admin_receipt_v1_11")).toBe(old); expect(h.review).toHaveBeenCalledTimes(1);
  });
  it("active current-month and malformed due dates do not enable financial button; STOP retains original verify writer", async () => {
    h.items = [{ ...ordinary, status: "ACTIVE", periodsPaid: 1, nextDueAt: "2000-01-01T00:00:00Z", lastPaidAt: new Date().toISOString() }]; await render(); await open(); await fill("本期人工核實"); expect(button("本期重新核實並發放").disabled).toBe(true); expect(button("已刪文／停止後續").disabled).toBe(false); await click("已刪文／停止後續"); expect(h.verify.mock.calls[0][0]).toMatchObject({ submissionId: ordinary.id, valid: false });
  });
  it("failed/refreshing/malformed read never yields an empty fact or financial action", async () => { h.taskError = new Error("read failed"); await render(); expect(text()).toContain("不代表沒有申請"); expect(text()).not.toContain("此分組及狀態目前沒有申請"); expect(host.querySelectorAll("button").length).toBeGreaterThan(0); expect(text()).not.toContain("EXACT-201"); });
  it.each(["user", "warehouse", "inactive", "loading", "error"])("%s cannot mount private admin queries or writer", async mode => { if (mode === "user" || mode === "warehouse") h.user.role = "user"; if (mode === "inactive") h.user.isActive = false; if (mode === "loading") h.loading = true; if (mode === "error") h.error = new Error("auth failed"); await render(); expect(h.queries).toEqual([]); expect(h.review).not.toHaveBeenCalled(); });
  it("pure production payload/due/hash/navigation helpers deny wrong group, state, invalid date and arbitrary hashes", () => {
    expect(coinReviewGroupFromHash("#ambassador")).toBe("ambassador"); expect(coinReviewGroupFromHash("#anything")).toBeNull(); expect(coinReviewPath("activities")).toBe("/admin/piggy-coins#coin-application-review");
    for (const patch of [{ userId: 202 }, { status: "REJECTED" }, { url: "changed" }, { periodsPaid: 1 }]) expect(() => coinReviewPayload(ordinary, { ...ordinary, ...patch }, "activities", "APPROVE", "人工核實")).toThrow();
    expect(() => coinReviewPayload(ordinary, ordinary, "ambassador", "APPROVE", "人工核實")).toThrow(); expect(() => coinReviewPayload(ordinary, ordinary, "activities", "APPROVE", "  ")).toThrow(); expect(() => coinReviewPayload(ordinary, ordinary, "activities", "APPROVE", "字".repeat(4001))).toThrow();
    expect(coinReviewDue({ ...ordinary, status: "ACTIVE", nextDueAt: "invalid" })).toBe(false);
    const entry = { path: coinReviewPath("ambassador"), label: "推廣大使申請審核" }; expect(groupAdminNavigation([entry]).find(g => g.id === "members")!.items).toEqual([entry]); expect(adminNavigationMatches(entry, "審核")).toBe(true);
  });
});
