import React, { act } from "react";
import { createRequire } from "node:module";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Optional external test tooling lives in the report directory, never in the
// application's symlinked node_modules. No API, database or real identity is used.
const m = vi.hoisted(() => ({
  queries: {} as Record<string, any>, calls: [] as { route: string; payload: any }[],
  inputs: [] as { route: string; input: any }[], refetch: vi.fn(), confirm: vi.fn(),
}));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/trpc", () => {
  const proxy = (route = ""): any => new Proxy(() => {}, {
    get: (_, key) => {
      if (key === "useUtils") return () => proxy();
      if (key === "useQuery") return (input: any) => {
        m.inputs.push({ route, input });
        return { data: undefined, isLoading: false, isError: false, refetch: m.refetch, ...m.queries[route] };
      };
      if (key === "useMutation") return () => ({ isPending: false, mutate: (payload: any) => m.calls.push({ route, payload }) });
      if (key === "invalidate") return vi.fn();
      if (key === "fetch") return async () => { throw new Error("Synthetic fetch is not configured"); };
      return proxy(route ? `${route}.${String(key)}` : String(key));
    },
  });
  return { trpc: proxy() };
});

let root: any;
let host: HTMLDivElement;
let AdminUsers: any;
let ErrorBoundary: any;
let createRoot: any;
let dom: any;
let errors: string[] = [];
const user = { id: 900001, name: "合成會員", email: "synthetic@example.invalid", memberNo: "RP900001", phone: null, level: "basic", role: "user", isActive: true, createdAt: new Date("2026-01-01"), openId: "synthetic:900001" };

beforeAll(async () => {
  const requireTools = createRequire(path.resolve(process.env.ADMIN_USERS_QA_TOOLS || "../tools/users-qa", "package.json"));
  const { JSDOM } = requireTools("jsdom");
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "HTMLSelectElement", "Element", "Node", "NodeFilter", "DocumentFragment", "MutationObserver", "CustomEvent", "Event", "MouseEvent", "KeyboardEvent", "getComputedStyle"]) {
    Object.defineProperty(globalThis, key, { configurable: true, value: key === "getComputedStyle" ? dom.window.getComputedStyle.bind(dom.window) : dom.window[key] });
  }
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), ResizeObserver: class { observe() {} unobserve() {} disconnect() {} }, confirm: m.confirm });
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLElement.prototype.hasPointerCapture = () => false;
  dom.window.HTMLElement.prototype.setPointerCapture = () => {};
  dom.window.HTMLElement.prototype.releasePointerCapture = () => {};
  ({ createRoot } = await import("react-dom/client"));
  ({ default: AdminUsers } = await import("../client/src/pages/admin/AdminUsers"));
  ({ default: ErrorBoundary } = await import("../client/src/components/ErrorBoundary"));
});
beforeEach(() => {
  m.queries = {
    "admin.users.list": { data: { data: [user], total: 1 } },
    "memberLevels.adminList": { data: [{ code: "basic", name: "基本", isActive: true, color: null, icon: null }] },
    "adminRoles.list": { data: [] }, "adminRoles.getUserRoles": { data: [] }, "adminRoles.getUserPermissions": { data: [] },
  };
  m.calls = []; m.inputs = []; m.refetch.mockReset(); m.confirm.mockReset(); m.confirm.mockReturnValue(false);
  errors = [];
  vi.spyOn(console, "error").mockImplementation((...args) => { const text = args.map(arg => arg instanceof Error ? arg.stack : String(arg)).join(" "); errors.push(text); console.log("CAPTURED_REACT_ERROR:", text); });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });
async function mount() { await act(async () => root.render(<ErrorBoundary><AdminUsers /></ErrorBoundary>)); }
async function click(textOrTitle: string) {
  const element = Array.from(document.querySelectorAll<HTMLElement>("button")).find(el => el.title === textOrTitle || el.textContent?.trim() === textOrTitle);
  expect(element, `button: ${textOrTitle}`).toBeTruthy();
  await act(async () => { if (element!.getAttribute("role") === "tab") element!.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, button: 0 })); element!.click(); });
}
async function fill(selector: string, value: string) {
  const el = document.querySelector<HTMLInputElement>(selector)!; expect(el).toBeTruthy();
  const proto = el.tagName === "TEXTAREA" ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value); el.dispatchEvent(new dom.window.Event("input", { bubbles: true })); });
}
function healthy() { expect(document.body.textContent).not.toContain("畫面暫時無法顯示"); expect(errors.filter(e => /TypeError|Select.Item/.test(e))).toEqual([]); }

describe("AdminUsers real React DOM / synthetic data only", () => {
  it("renders /admin/users without the global ErrorBoundary before any dialog opens", async () => { await mount(); healthy(); expect(host.textContent).toContain("合成會員"); expect(m.calls).toEqual([]); });
  it.each([undefined, null, { data: [], total: 0 }])("renders empty/unavailable data %j without dispatch", async data => {
    m.queries["admin.users.list"] = { data }; await mount(); healthy(); expect(host.textContent).toContain("暫無用戶"); expect(m.calls).toEqual([]);
  });
  it("renders nullable member fields and reopens/clears edit safely", async () => {
    m.queries["admin.users.list"].data.data = [{ ...user, name: null, phone: null, email: null, memberNo: null, level: null, openId: null, createdAt: null }];
    m.queries["memberLevels.adminList"].data = null;
    await mount(); healthy(); await click("編輯用戶"); healthy();
    expect(document.querySelector<HTMLInputElement>('[role="tabpanel"] input')!.value).toBe("");
    await click("取消"); healthy(); await click("編輯用戶"); healthy(); expect(m.calls).toEqual([]);
  });
  it("list query failure hides stale data and exposes only a retry, not member actions", async () => {
    m.queries["admin.users.list"] = { data: { data: [user], total: 1 }, isError: true, error: new Error("Synthetic query failure") };
    await mount(); healthy(); expect(host.textContent).toContain("無法載入會員列表"); expect(host.textContent).not.toContain(user.email);
    expect(host.querySelector('button[title="編輯用戶"]')).toBeNull(); await click("重新載入"); expect(m.refetch).toHaveBeenCalledOnce(); expect(m.calls).toEqual([]);
  });
  it("loading does not render selectable stale members", async () => {
    m.queries["admin.users.list"].isLoading = true; await mount(); healthy(); expect(host.querySelector("table")).toBeNull(); expect(m.calls).toEqual([]);
  });
  it("real Radix LINE options are legal and preserve boolean/undefined API filters", async () => {
    await mount();
    for (const [label, expected] of [["已綁定 LINE", true], ["未綁定 LINE", false], ["全部用戶", undefined]] as const) {
      const trigger = document.querySelector<HTMLButtonElement>('[aria-label="LINE 綁定狀態"]')!;
      await act(async () => trigger.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
      const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(e => e.textContent === label)!;
      expect(option).toBeTruthy(); await act(async () => option.click()); healthy();
      expect(m.inputs.filter(x => x.route === "admin.users.list").at(-1)?.input).toEqual({ page: 1, limit: 20, search: undefined, hasLine: expected });
    }
    expect(m.calls).toEqual([]);
  });
  it("edit basic data preserves update payload and role/active semantics", async () => {
    await mount(); await click("編輯用戶"); healthy();
    await fill('[role="tabpanel"] input', "修改合成姓名"); await click("更新");
    expect(m.calls).toEqual([{ route: "admin.users.update", payload: { id: user.id, name: "修改合成姓名", phone: undefined, role: undefined, level: "basic", isActive: true } }]);
  });
  it("impersonation preserves the selected user ID without any real session or navigation", async () => {
    await mount(); await click("模擬此用戶登入"); healthy();
    expect(m.calls).toEqual([{ route: "impersonate.start", payload: { userId: user.id } }]);
  });
  it("failed synthetic export does not delete the member or claim backup completed", async () => {
    await mount(); await click("刪除帳號"); await click("匯出集運單與交易記錄 CSV"); healthy();
    expect(document.body.textContent).not.toContain("資料已匯出完成，可安全刪除");
    expect(document.body.textContent).toContain("建議先備份資料"); expect(m.calls).toEqual([]);
  });
  it("warehouse identity retains role restriction rather than an admin select", async () => {
    m.queries["admin.users.list"].data.data = [{ ...user, loginMethod: "warehouse_password", openId: "warehouse:synthetic" }];
    await mount(); await click("編輯用戶"); healthy(); expect(document.querySelector('[role="tabpanel"]')!.textContent).toContain("用戶／倉庫人員");
    expect(document.querySelector('[role="tabpanel"] [role="combobox"]')).toBeNull(); expect(m.calls).toEqual([]);
  });
  it("all real Radix level options have valid non-empty codes and preserve level payloads", async () => {
    await mount(); await click("編輯用戶"); await click("會員等級");
    const trigger = document.querySelector<HTMLButtonElement>('[role="tabpanel"] [role="combobox"]')!;
    await act(async () => trigger.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
    expect(document.querySelector('[role="option"]')?.textContent).toContain("基本"); healthy();
    await act(async () => document.querySelector<HTMLElement>('[role="option"]')!.click());
    await click("手動指派等級"); await click("自動評估升級");
    expect(m.calls).toEqual([{ route: "memberLevels.setUserLevel", payload: { userId: user.id, levelCode: "basic" } }, { route: "memberLevels.evaluateUser", payload: { userId: user.id } }]);
  });
  it.each([undefined, [], null])("level query empty/failure %j does not crash or assign an empty code", async data => {
    m.queries["admin.users.list"].data.data = [{ ...user, level: null }];
    m.queries["memberLevels.adminList"] = { data, isError: true, error: new Error("Synthetic levels failure") };
    await mount(); await click("編輯用戶"); await click("會員等級"); healthy();
    await click("手動指派等級"); expect(m.calls).toEqual([]);
  });
  it("role assignment mounts only for a selected member and preserves assign/remove IDs", async () => {
    m.queries["adminRoles.list"].data = [{ id: 77, name: "合成倉庫職務", isActive: true, permissions: ["warehouse_receive"], description: null }];
    await mount(); expect(m.inputs.some(x => x.route === "adminRoles.getUserRoles")).toBe(false);
    await click("編輯用戶"); await click("管理角色"); healthy();
    const checkbox = document.querySelector<HTMLButtonElement>('[role="checkbox"]')!; await act(async () => checkbox.click());
    expect(m.calls).toEqual([{ route: "adminRoles.assign", payload: { userId: user.id, roleId: 77 } }]);
    m.queries["adminRoles.getUserRoles"].data = [{ id: 77 }]; await mount();
    await act(async () => document.querySelector<HTMLButtonElement>('[role="checkbox"]')!.click());
    expect(m.calls.at(-1)).toEqual({ route: "adminRoles.remove", payload: { userId: user.id, roleId: 77 } });
  });
  it("wallet removes arbitrary cash edits and links to original overpayment source verification without a financial mutation", async () => {
    await mount(); healthy();
    expect(host.querySelector('button[title="調整錢包餘額"]')).toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const sourceLink = host.querySelector<HTMLAnchorElement>('a[aria-label="溢繳來源核對"]');
    expect(sourceLink).toBeTruthy(); expect(sourceLink!.getAttribute("href")).toBe("/admin/wallet");
    expect(sourceLink!.getAttribute("title")).toBe("溢繳來源核對");
    expect(m.calls).toEqual([]); expect(m.calls.some(call => call.route === "admin.users.adjustWallet")).toBe(false);
  });
  it("delete and password reset still require their confirmation dialogs and retain IDs", async () => {
    await mount(); await click("刪除帳號"); healthy(); expect(m.calls).toEqual([]); expect(document.body.textContent).toContain("此操作無法復原");
    expect(document.body.textContent).toContain("匯出集運單與交易記錄 CSV"); await click("取消"); expect(m.calls).toEqual([]);
    await click("刪除帳號"); await click("直接刪除"); expect(m.calls).toEqual([{ route: "admin.users.delete", payload: { id: user.id } }]);
    await click("取消"); await click("重設隨機臨時密碼"); expect(document.body.textContent).toContain("不可預測的隨機臨時密碼");
    expect(document.body.textContent).not.toContain("8888"); await click("確認重設");
    expect(m.calls.at(-1)).toEqual({ route: "admin.users.resetPassword", payload: { id: user.id } }); healthy();
  });
  it("member number regeneration still honors browser confirmation", async () => {
    m.queries["admin.users.list"].data.data = [{ ...user, memberNo: null }]; await mount();
    const btn = document.querySelector<HTMLButtonElement>('[aria-label="重新產生會員編號"]')!;
    await act(async () => btn.click()); expect(m.calls).toEqual([]); expect(m.confirm).toHaveBeenCalledOnce();
    m.confirm.mockReturnValue(true); await act(async () => btn.click());
    expect(m.calls).toEqual([{ route: "admin.users.regenerateMemberNo", payload: { id: user.id } }]);
  });
  it("merge rejects same account and retains irreversible browser confirm + source/target payload", async () => {
    const target = { ...user, id: 900002, name: "合成目標", email: "target@example.invalid" };
    m.queries["admin.users.searchByKeyword"] = { data: [user, target] };
    await mount(); await click("帳號合併"); healthy(); await click("確認合併"); expect(m.calls).toEqual([]);
    const inputs = document.querySelectorAll<HTMLInputElement>('[role="dialog"] input');
    await fill('[role="dialog"] input', "合成");
    await act(async () => Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')).find(b => b.textContent?.includes(user.email))!.click());
    const targetInput = inputs[1]; await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(targetInput, "合成"); targetInput.dispatchEvent(new dom.window.Event("input", { bubbles: true })); });
    await act(async () => Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')).find(b => b.textContent?.includes(user.email))!.click());
    expect(document.body.textContent).toContain("來源帳號與目標帳號不能相同"); await click("確認合併"); expect(m.calls).toEqual([]);
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="清除目標帳號"]')!.click());
    await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(targetInput, "合成"); targetInput.dispatchEvent(new dom.window.Event("input", { bubbles: true })); });
    await act(async () => Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')).find(b => b.textContent?.includes(target.email))!.click());
    await click("確認合併"); expect(m.calls).toEqual([]); m.confirm.mockReturnValue(true); await click("確認合併");
    expect(m.calls).toEqual([{ route: "admin.users.mergeAccounts", payload: { sourceId: user.id, targetId: target.id } }]); healthy();
  });
  it("warehouse dialog and scope query failure remain guarded and never provision on render", async () => {
    // The dialog now checks the authenticated manager before opening. Supply a
    // real synthetic full-manager identity so this case still tests scope failure,
    // not an unrelated anonymous access rejection. Production authorization stays on.
    m.queries["auth.me"] = { data: { ...user, role: "admin" } };
    m.queries["adminRoles.myPermissions"] = { data: ["super_admin"] };
    m.queries["adminRoles.warehouseScopeOptions"] = { isError: true, error: new Error("Synthetic scope failure") };
    await mount(); await click("新增／沿用倉庫帳號"); healthy(); expect(document.body.textContent).toContain("僅完整系統管理員可操作");
    expect(document.body.textContent).toContain("倉庫範圍暫時無法讀取"); await click("確認新增倉庫帳號"); expect(m.calls).toEqual([]);
  });
});
