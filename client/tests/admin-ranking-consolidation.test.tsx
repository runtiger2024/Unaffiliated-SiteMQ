import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => ({ ranking: vi.fn(), ledger: vi.fn(), profile: vi.fn(), summary: vi.fn(), referrals: vi.fn(), mutations: vi.fn(), settings: [] as any[] }));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ client: { piggyCoins: { ranking: { query: rpc.ranking } }, admin: { settings: { starBossFeatures: { query: async () => ({}) } } } } }),
  adminRoles: { myPermissions: { useQuery: () => ({ data: ["settings"], isLoading: false, isError: false, isFetching: false }) } },
  admin: { settings: { list: { useQuery: () => ({ data: rpc.settings, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }) }, upsert: { useMutation: () => ({ mutate: rpc.mutations, isPending: false }) } } },
  piggyCoins: {
    ranking: { useQuery: rpc.ranking },
    ledger: { useQuery: rpc.ledger },
    summary: { useQuery: rpc.summary },
    referralProfile: { useQuery: rpc.profile },
    adminReferralSources: { useQuery: rpc.referrals },
    adminSaveRules: { useMutation: rpc.mutations },
    adminAllocateActivity: { useMutation: rpc.mutations },
  },
} }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: 11, role: "admin" }, loading: false, error: null }) }));
import AdminSettings from "../src/pages/admin/AdminSettings";
import { AdminCoinRankingPanel } from "../src/components/admin/AdminCoinRankingPanel";
import { CoinReadAdmin } from "../src/components/CoinOperationsAdmin";
import { adminRankingRequest, type AdminRankingRequest } from "../src/lib/adminCoinRanking";
import { resetWebSession } from "../src/lib/v402W0/session";
let root: Root, container: HTMLDivElement;
const text = () => container.textContent ?? "";
const flush = async () => { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); };
const mount = async (node: React.ReactNode) => { await act(async () => root.render(node)); await flush(); };
const button = (label: string) => [...container.querySelectorAll("button")].find(b => b.textContent?.trim() === label);
const click = async (label: string) => { const b = button(label); expect(b, label).toBeTruthy(); await act(async () => b!.click()); await flush(); };
const tab = async (label: string) => {
  const b = button(label); expect(b, label).toBeTruthy();
  await act(async () => { b!.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, button: 0 })); });
  await flush();
};
function result(request: AdminRankingRequest, total = 7) {
  const offset = 8 * 3600000;
  const month = request.month?.split("-").map(Number);
  const startAt = request.period === "week" ? new Date(Date.parse(request.week! + "T00:00:00Z") - offset).toISOString() : month ? new Date(Date.UTC(month[0], month[1] - 1, 1) - offset).toISOString() : null;
  const endAt = request.period === "week" ? new Date(Date.parse(startAt!) + 7 * 86400000).toISOString() : month ? new Date(Date.UTC(month[0], month[1], 1) - offset).toISOString() : null;
  return { ...request, month: request.month ?? null, week: request.week ?? null, timezone: "Asia/Taipei", startAt, endAt, automatic: true,
    valueBasis: request.kind === "ambassador" ? "QUALIFIED_DIRECT_BINDINGS" : request.period === "all" ? "AVAILABLE_BALANCE" : "PERIOD_NET_CREDITS", total,
    items: Array.from({ length: Math.min(request.pageSize, Math.max(0, total - (request.page - 1) * request.pageSize)) }, (_, index) => ({
      rank: (request.page - 1) * request.pageSize + index + 1, maskedMemberNo: "RP***11", coins: 120 - index, referrals: 10 - index,
      name: "不可公開姓名", memberNo: "RP000000011", avatarUrl: "https://unsafe.example/picture",
    })),
  };
}
const query = (data: unknown) => ({ data, error: null, isFetching: false, refetch: vi.fn(async () => ({ data, error: null })) });
function touch(node: Element, kind: string, y = 0) {
  const event = new window.Event(kind, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "touches", { value: kind === "touchend" || kind === "touchcancel" ? [] : [{ clientY: y }] });
  node.dispatchEvent(event);
}
const pull = async (node: Element, distance = 80, cancel = false) => {
  await act(async () => { touch(node, "touchstart", 100); touch(node, "touchmove", 100 + distance); touch(node, cancel ? "touchcancel" : "touchend"); });
  await flush();
};
const card = (title: string) => [...container.querySelectorAll('[data-slot="card"]')].find(e => e.textContent?.includes(title))!;
const deferred = <T,>() => { let resolve!: (value: T) => void, reject!: (error: Error) => void; const promise = new Promise<T>((r, j) => { resolve = r; reject = j; }); return { promise, resolve, reject }; };
beforeEach(async () => {
  vi.clearAllMocks(); await resetWebSession(11); window.scrollY = 0;
  rpc.ranking.mockImplementation(async (request: AdminRankingRequest) => result(request));
  rpc.ledger.mockReturnValue(query({ items: [] })); rpc.referrals.mockReturnValue(query({ items: [] })); rpc.summary.mockReturnValue(query({ balanceCoins: 0 })); rpc.profile.mockReturnValue(query({ code: "RP000011" }));
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
describe("單一 canonical 榜單與原 Card 刷新整合", () => {
  it("原榜單 Card 僅連到 settings#ranking，沒有第三份榜單或泛刷新", async () => {
    await mount(<CoinReadAdmin />);
    expect(container.querySelectorAll('[data-slot="card"]')).toHaveLength(3);
    const rankingCard = card("榜單查核"); expect(rankingCard).toBeTruthy();
    expect(rankingCard.querySelector('a[href="/admin/settings#ranking"]')).toBeTruthy();
    expect(rankingCard.querySelector("button, table, img")).toBeNull();
    expect(rpc.ranking).not.toHaveBeenCalled();
    expect(text()).not.toMatch(/重新讀取推薦資料|重新讀取本人流水|重新讀取榜單/);
    expect(rpc.mutations).not.toHaveBeenCalled();
  });
  it("canonical 真 DOM 不公开姓名完整 RP 或 unsafe avatar，保原安全投影", async () => {
    await mount(<AdminCoinRankingPanel />);
    expect(text()).toContain("RP***11"); expect(text()).not.toContain("不可公開姓名"); expect(text()).not.toContain("RP000000011");
    expect(container.querySelector('[src="https://unsafe.example/picture"]')).toBeNull();
    expect(container.querySelector('img[alt="小跑豬預設頭像"]')).toBeTruthy();
    expect(text()).not.toContain("重新讀取榜單"); expect(rpc.mutations).not.toHaveBeenCalled();
  });
  it("週／月／總榜、kind、page 真控件沿原 query 與台灣日期；切換回第一頁", async () => {
    await mount(<AdminCoinRankingPanel />);
    expect(rpc.ranking).toHaveBeenLastCalledWith(adminRankingRequest("wealth", "month", 1));
    await click("下一頁"); expect(rpc.ranking).toHaveBeenLastCalledWith(adminRankingRequest("wealth", "month", 2));
    await tab("本週榜"); expect(rpc.ranking).toHaveBeenLastCalledWith(adminRankingRequest("wealth", "week", 1));
    await tab("本月榜"); expect(rpc.ranking).toHaveBeenLastCalledWith(adminRankingRequest("wealth", "month", 1));
    await tab("總榜"); expect(rpc.ranking).toHaveBeenLastCalledWith({ kind: "wealth", period: "all", page: 1, pageSize: 6 });
    await tab("推廣大使排行"); expect(rpc.ranking).toHaveBeenLastCalledWith({ kind: "ambassador", period: "all", page: 1, pageSize: 6 });
    expect(rpc.mutations).not.toHaveBeenCalled();
  });
  it("真正下拉會 await 原榜單 query，pending 隱藏舊榜，失敗不當零；重拉恢復", async () => {
    await mount(<AdminCoinRankingPanel />);
    const wait = deferred<any>(); rpc.ranking.mockReturnValueOnce(wait.promise);
    await pull(card("榜單核對")); expect(rpc.ranking).toHaveBeenCalledTimes(2);
    expect(text()).not.toContain("RP***11"); expect(text()).toContain("讀取榜單中");
    await pull(card("榜單核對")); expect(rpc.ranking).toHaveBeenCalledTimes(2);
    await act(async () => wait.reject(Error("unavailable"))); await flush();
    expect(text()).toContain("讀取未確認"); expect(text()).not.toContain("RP***11"); expect(text()).not.toContain("目前沒有榜單紀錄");
    await pull(card("榜單核對")); expect(rpc.ranking).toHaveBeenCalledTimes(3); expect(text()).toContain("RP***11");
    expect(rpc.mutations).not.toHaveBeenCalled();
  });
  it("短拉、取消、非頂端不查詢，取消不能沿用前次距離", async () => {
    await mount(<AdminCoinRankingPanel />);
    await pull(card("榜單核對"), 30); await pull(card("榜單核對"), 80, true);
    window.scrollY = 25; await pull(card("榜單核對")); window.scrollY = 0;
    await act(async () => touch(card("榜單核對"), "touchend")); await flush();
    expect(rpc.ranking).toHaveBeenCalledTimes(1);
    await pull(card("榜單核對")); expect(rpc.ranking).toHaveBeenCalledTimes(2);
  });
  it("切週榜封鎖舊 late response；切帳清榜與 page，舊帳 late response 不入 DOM", async () => {
    const old = deferred<any>(); rpc.ranking.mockReturnValueOnce(old.promise);
    await mount(<AdminCoinRankingPanel />); const oldRequest = rpc.ranking.mock.calls[0][0];
    await tab("本週榜"); expect(text()).toContain("RP***11");
    await act(async () => old.resolve({ ...result(oldRequest), items: result(oldRequest).items.map(e => ({ ...e, maskedMemberNo: "RP***99" })) })); await flush();
    expect(text()).not.toContain("RP***99");
    await click("下一頁"); const previous = deferred<any>(); rpc.ranking.mockReturnValueOnce(previous.promise); await pull(card("榜單核對"));
    const previousRequest = rpc.ranking.mock.calls.at(-1)![0]; rpc.ranking.mockRejectedValueOnce(Error("unauthorized"));
    await act(async () => resetWebSession(12)); await flush();
    expect(rpc.ranking).toHaveBeenLastCalledWith(adminRankingRequest("wealth", "month", 1)); expect(text()).not.toContain("RP***11");
    await act(async () => previous.resolve(result(previousRequest))); await flush();
    expect(text()).not.toContain("RP***11"); expect(text()).toContain("讀取未確認"); expect(rpc.mutations).not.toHaveBeenCalled();
  });
  it("回傳週期／page 不匹配、完整會員碼皆封鎖，不顯示 stale 或假空", async () => {
    for (const corrupt of ["period", "page", "member"] as const) {
      rpc.ranking.mockImplementationOnce(async (request: AdminRankingRequest) => { const raw = result(request); if (corrupt === "period") raw.period = "week"; if (corrupt === "page") raw.page = 2; if (corrupt === "member") raw.items[0].maskedMemberNo = "RP000000011"; return raw; });
      await mount(<AdminCoinRankingPanel key={corrupt} />);
      expect(text()).toContain("讀取未確認"); expect(text()).not.toContain("RP***11"); expect(text()).not.toContain("RP000000011"); expect(text()).not.toContain("目前沒有榜單紀錄");
    }
  });
  it("本人與推薦 Card 下拉 await 全部原 refetch，不改筛選、不查榜或發 mutation", async () => {
    const ledger = query({ items: [] }), referrals = query({ items: [] }), profile = query({ code: "RP000011" }), summary = query({ balanceCoins: 0 });
    rpc.ledger.mockReturnValue(ledger); rpc.referrals.mockReturnValue(referrals); rpc.profile.mockReturnValue(profile); rpc.summary.mockReturnValue(summary);
    await mount(<CoinReadAdmin />); await click("收入"); await click("推薦已核實");
    const wait = deferred<any>(); ledger.refetch.mockReturnValueOnce(wait.promise);
    await pull(card("本人收支流水"));
    for (const q of [ledger, referrals, profile, summary]) expect(q.refetch).toHaveBeenCalledTimes(1);
    await pull(card("推薦獎勵查核")); expect(ledger.refetch).toHaveBeenCalledTimes(1);
    await act(async () => wait.resolve({ data: { items: [] }, error: null })); await flush();
    await pull(card("推薦獎勵查核"));
    for (const q of [ledger, referrals, profile, summary]) expect(q.refetch).toHaveBeenCalledTimes(2);
    expect(rpc.ledger).toHaveBeenLastCalledWith({ type: "income", limit: 100 }, expect.anything());
    expect(rpc.referrals).toHaveBeenLastCalledWith({ status: "AWARDED", limit: 100 }, expect.anything());
    expect(rpc.ranking).not.toHaveBeenCalled(); expect(rpc.mutations).not.toHaveBeenCalled();
  });
});

it("原 settings#ranking 主入口真 DOM 直接掛唯一完整 panel", async () => {
  window.history.replaceState(null, "", "/admin/settings#ranking");
  await mount(<AdminSettings />);
  expect(container.querySelectorAll("table")).toHaveLength(1);
  expect(text()).toContain("RP***11"); expect(text()).not.toContain("不可公開姓名"); expect(text()).not.toContain("RP000000011");
  expect(container.querySelector('[src="https://unsafe.example/picture"]')).toBeNull();
  expect(rpc.ranking).toHaveBeenLastCalledWith(adminRankingRequest("wealth", "month", 1));
  expect(button("重新讀取榜單")).toBeUndefined(); expect(rpc.mutations).not.toHaveBeenCalled();
});
it("滑鼠下拉保留 canonical kind／週期／page，nested scroll 不讀；有效空榜才顯示空", async () => {
  await mount(<AdminCoinRankingPanel />); await tab("本週榜"); await click("下一頁");
  const rankingCard = card("榜單核對");
  const pointer = (kind: string, y: number) => {
    const e = new window.MouseEvent(kind, { bubbles: true, clientY: y }); Object.defineProperty(e, "pointerType", { value: "mouse" }); rankingCard.dispatchEvent(e);
  };
  const count = rpc.ranking.mock.calls.length;
  container.scrollTop = 20; await pull(rankingCard); expect(rpc.ranking).toHaveBeenCalledTimes(count); container.scrollTop = 0;
  await act(async () => { pointer("pointerdown", 100); pointer("pointermove", 190); pointer("pointerup", 190); }); await flush();
  expect(rpc.ranking).toHaveBeenCalledTimes(count + 1); expect(rpc.ranking).toHaveBeenLastCalledWith(adminRankingRequest("wealth", "week", 2));
  await tab("本月榜"); rpc.ranking.mockImplementationOnce(async (request: AdminRankingRequest) => result(request, 0));
  await pull(card("榜單核對")); expect(text()).toContain("目前沒有榜單紀錄"); expect(text()).not.toContain("讀取未確認");
  expect(rpc.mutations).not.toHaveBeenCalled();
});
