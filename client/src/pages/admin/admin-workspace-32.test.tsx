import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement, type ReactNode } from "react";
import fs from "node:fs";
import ts from "typescript";
import { SETTINGS32_ENTRIES, readSettings32Hash, settings32CanLeave, settings32Snapshot, Workspace32Provider, Workspace32Index, Workspace32Panel } from "@/components/admin/workspace-32-settings";
import { ADMIN_SETTINGS_TABS } from "@/lib/adminContentNavigation";

const spies = vi.hoisted(() => ({ mutate: vi.fn(), query: vi.fn() }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/UiText", () => ({ UiText: ({ fallback }: { fallback: string }) => fallback }));
vi.mock("@/components/ImageUpload", () => ({ ImageUpload: () => null }));
vi.mock("@/components/HomeAnnouncement", () => ({ HomeAnnouncementContent: () => null }));
vi.mock("@/components/admin/LogisticsTutorialEditor", () => ({ LogisticsTutorialEditor: () => <div>物流教學實例</div> }));
vi.mock("@/components/admin/AdminCoinRankingPanel", () => ({ AdminCoinRankingPanel: () => <div>唯讀榜單實例</div> }));
vi.mock("@/components/admin/AdminContentWorkIndex", () => ({ AdminContentWorkIndex: () => <nav>原內容來源索引</nav> }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: 32, role: "admin" }, loading: false, error: null }) }));
vi.mock("@/lib/v402WH/useWHRead", () => ({
  useWHSession: () => ({ accountId: 32, epoch: 1 }),
  useWHRead: () => ({ value: undefined, pending: false, hasConfirmedData: false, isCurrent: () => true, reload: spies.query }),
}));
vi.mock("@/lib/trpc", () => {
  const node: any = new Proxy(() => {}, {
    get(_target, property) {
      if (property === "useQuery") return () => ({ data: [], isLoading: false, isError: false, isFetching: false, refetch: spies.query });
      if (property === "useMutation") return () => ({ isPending: false, isSuccess: false, isError: false, mutate: spies.mutate, mutateAsync: spies.mutate });
      if (property === "query") return spies.query;
      if (property === "mutate") return spies.mutate;
      if (property === "invalidate") return vi.fn();
      if (property === "useUtils") return () => node;
      return node;
    },
  });
  return { trpc: node };
});
import AdminSettings from "./AdminSettings";

function setHash(hash: string) {
  vi.stubGlobal("window", { location: { hash, pathname: "/admin/settings", search: "?keep=32" }, confirm: vi.fn(() => true) });
}
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("系統設定四分類工作區", () => {
  it("16 項原 key 完整保留且恰有四類，不合併 writer", () => {
    expect(SETTINGS32_ENTRIES.map(entry => entry.id).sort()).toEqual([...ADMIN_SETTINGS_TABS].sort());
    expect(new Set(SETTINGS32_ENTRIES.map(entry => entry.group)).size).toBe(4);
    expect(SETTINGS32_ENTRIES.every(entry => entry.scope.length > 0)).toBe(true);
    expect(SETTINGS32_ENTRIES.find(entry => entry.id === "procurement")).toMatchObject({ readonly: true });
    expect(SETTINGS32_ENTRIES.find(entry => entry.id === "ranking")).toMatchObject({ readonly: true });
  });
  it("原 hash 直達項目；無 hash 或未知內容只顯索引", () => {
    for (const id of ADMIN_SETTINGS_TABS) expect(readSettings32Hash("#" + id)).toBe(id);
    expect(readSettings32Hash("")).toBe("");
    expect(readSettings32Hash("#https://invalid.example")).toBe("");
  });
  it("純閱讀不要求確認；dirty 才確認；待確認不能離開", () => {
    const confirm = vi.fn(() => false);
    expect(settings32CanLeave(false, false, confirm)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(settings32CanLeave(true, false, confirm)).toBe(false);
    expect(confirm).toHaveBeenCalledOnce();
    confirm.mockClear();
    expect(settings32CanLeave(true, true, confirm)).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
  });
  it("真 React 首頁只掛索引，不掛編輯器；索引可搜尋且帶四分類", () => {
    setHash("");
    const markup = renderToStaticMarkup(<Workspace32Provider><Workspace32Index /><Workspace32Panel id="company"><input defaultValue="不應掛載" /></Workspace32Panel></Workspace32Provider>);
    expect(markup).toContain("搜尋設定");
    expect(markup).toContain("設定分類");
    expect(markup).not.toContain("不應掛載");
    for (const group of new Set(SETTINGS32_ENTRIES.map(entry => entry.group))) expect(markup).toContain(group);
  });
  it("真 React hash 只顯指定工作及範圍、返回；另一項尚未掛載", () => {
    setHash("#bank");
    const markup = renderToStaticMarkup(<Workspace32Provider><Workspace32Index /><Workspace32Panel id="bank"><input defaultValue="銀行草稿" /></Workspace32Panel><Workspace32Panel id="member"><input defaultValue="會員草稿" /></Workspace32Panel></Workspace32Provider>);
    expect(markup).toContain('data-setting-workspace="bank"');
    expect(markup).toContain("返回設定索引");
    expect(markup).toContain("銀行草稿");
    expect(markup).not.toContain("會員草稿");
    expect(markup).toContain("不變更付款開放狀態");
    expect(markup).toContain("hidden=\"\" inert=\"\"");
  });
  it("真正頁面初始索引不觸發資料 mutation 或測試通知", () => {
    setHash("");
    const markup = renderToStaticMarkup(createElement(AdminSettings));
    expect(markup).toContain("搜尋設定");
    expect(markup).not.toContain("儲存公司資訊");
    expect(markup).not.toContain("物流教學實例");
    expect(spies.mutate).not.toHaveBeenCalled();
  });
  it("真正頁面金流項目沒有綠界／藍新第二表單；保留豐收款原欄位與具名環境", () => {
    setHash("#payment_api");
    const markup = renderToStaticMarkup(createElement(AdminSettings));
    expect(markup).toContain('href="/admin/ecpay-settings"');
    expect(markup).toContain("維護綠界／藍新連線");
    expect(markup).toContain("儲存豐收款設定");
    expect(markup).toContain("豐收款環境");
    expect(markup).not.toContain("儲存綠界設定");
    expect(markup).not.toContain("儲存藍新設定");
    expect(spies.mutate).not.toHaveBeenCalled();
  });
  it("真正封存項只查閱歷史，沒有保存與重新開放動作", () => {
    setHash("#procurement");
    const markup = renderToStaticMarkup(createElement(AdminSettings));
    expect(markup).toContain("傢俱代購（歷史封存）");
    expect(markup).toContain('href="/admin/furniture"');
    expect(markup).toContain('fieldset disabled=""');
    expect(markup).not.toContain("儲存傢俱代購開關");
    expect(markup).not.toContain("儲存代購設定");
    expect(spies.mutate).not.toHaveBeenCalled();
  });
  it("16 個 hash 真正頁面均可渲染，只閱讀不送出動作", () => {
    for (const id of ADMIN_SETTINGS_TABS) {
      setHash("#" + id);
      const markup = renderToStaticMarkup(createElement(AdminSettings));
      expect(markup, id).toContain(`data-setting-workspace="${id}"`);
      expect(markup, id).toContain("返回設定索引");
    }
    expect(spies.mutate).not.toHaveBeenCalled();
  });
  it("草稿比較不因物件欄位順序誤報，保留陣列順序與真實輸入", () => {
    expect(settings32Snapshot({ title: "公告", enabled: true })).toBe(settings32Snapshot({ enabled: true, title: "公告" }));
    expect(settings32Snapshot({ rows: ["一", "二"] })).not.toBe(settings32Snapshot({ rows: ["二", "一"] }));
    expect(settings32Snapshot({ text: "草稿" })).not.toBe(settings32Snapshot({ text: "已保存" }));
  });
  it("專屬 TSX 全部可解析，沒有跨檔修改或全域 DOM 搬移", () => {
    for (const file of ["client/src/pages/admin/AdminSettings.tsx", "client/src/components/admin/workspace-32-settings.tsx", "client/src/components/admin/LogisticsTutorialEditor.tsx", "client/src/components/admin/AdminCoinRankingPanel.tsx"]) {
      const source = fs.readFileSync(file, "utf8");
      const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      expect((parsed as any).parseDiagnostics, file).toEqual([]);
      expect(source, file).not.toMatch(/querySelector|appendChild|innerHTML\s*=/);
    }
  });
});
