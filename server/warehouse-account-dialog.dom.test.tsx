import React, { act } from "react";
import { createRequire } from "node:module";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({
  user: { id: 1, role: "admin" } as any, grants: [] as string[],
  authLoading: false, grantsLoading: false, grantsError: false, savePending: false,
  scopes: { data: [{ id: 1, code: "SYNTH", name: "合成倉", isActive: true }, { id: 2, code: "OFF", name: "停用倉", isActive: false }] as any, isLoading: false, isFetching: false, isError: false, error: null as any },
  lookup: vi.fn(), save: vi.fn(), seed: vi.fn(), success: vi.fn(), error: vi.fn(), invalidate: vi.fn(), refetch: vi.fn(),
  options: {} as Record<string, any>, users: [] as any[], roles: [] as any[],
}));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user, loading: h.authLoading }) }));
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("@/pages/admin/v402WA/PermissionMatrixPanel", () => ({ PermissionMatrixPanel: () => null }));
vi.mock("@/pages/admin/v402WA/core", () => ({ useWACurrent: () => () => true, useWASession: () => ({ epoch: 1 }), safeOperationError: () => "請確認權限後重試" }));
vi.mock("@/lib/trpc", () => {
  const utils = { admin: { users: { getByMemberNo: { fetch: h.lookup }, list: { invalidate: h.invalidate } } }, adminRoles: { list: { invalidate: h.invalidate } } };
  function api(parts: string[] = []): any {
    return new Proxy({}, { get(_target, key) {
      if (key === "useUtils") return () => utils;
      const route = parts.join(".");
      if (key === "useQuery") return () => {
        if (route === "adminRoles.myPermissions") return { data: h.grants, isLoading: h.grantsLoading, isError: h.grantsError };
        if (route === "adminRoles.warehouseScopeOptions") return { ...h.scopes, refetch: h.refetch };
        if (route === "adminRoles.list") return { data: h.roles, isLoading: false, isError: false, refetch: h.refetch };
        if (route === "admin.users.list") return { data: { data: h.users, total: h.users.length }, isLoading: false, isError: false, refetch: h.refetch };
        return { data: [], isLoading: false, isError: false, refetch: h.refetch };
      };
      if (key === "useMutation") return (options: any = {}) => { h.options[route] = options; return { isPending: route === "admin.users.provisionWarehouseAccount" && h.savePending, mutate: (input: any) => route === "admin.users.provisionWarehouseAccount" ? h.save(input) : route === "warehouse.seedWarehouseRole" ? h.seed(input) : undefined }; };
      return api([...parts, String(key)]);
    } });
  }
  return { trpc: api() };
});
const tools = createRequire(path.resolve(import.meta.dirname, "../../tools/warehouse-ui/package.json"));
const { JSDOM } = tools("jsdom");
let dom: any, root: any, host: HTMLDivElement, createRoot: any, AccountDialog: any, AdminRoles: any, AdminUsers: any;
const globals = new Map<string, PropertyDescriptor | undefined>();
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/admin/users", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "HTMLButtonElement", "HTMLSelectElement", "Element", "Node", "NodeFilter", "DocumentFragment", "Event", "MouseEvent", "KeyboardEvent", "CustomEvent", "MutationObserver", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"]) {
    globals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value: typeof dom.window[key] === "function" && ["getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"].includes(key) ? dom.window[key].bind(dom.window) : dom.window[key] });
  }
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLElement.prototype.hasPointerCapture = () => false;
  dom.window.HTMLElement.prototype.setPointerCapture = () => {};
  dom.window.HTMLElement.prototype.releasePointerCapture = () => {};
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  ({ createRoot } = await import("react-dom/client"));
  AccountDialog = (await import("../client/src/components/WarehouseAccountDialog")).default;
  AdminRoles = (await import("../client/src/pages/admin/AdminRoles")).default;
  AdminUsers = (await import("../client/src/pages/admin/AdminUsers")).default;
});
beforeEach(() => {
  vi.clearAllMocks(); h.user = { id: 1, role: "admin" }; h.grants = []; h.options = {}; h.users = []; h.roles = [];
  h.authLoading = false; h.grantsLoading = false; h.grantsError = false; h.savePending = false;
  h.scopes.isError = false; h.scopes.isLoading = false; h.scopes.isFetching = false; h.scopes.error = null;
  h.scopes.data = [{ id: 1, code: "SYNTH", name: "合成倉", isActive: true }, { id: 2, code: "OFF", name: "停用倉", isActive: false }];
  h.refetch.mockReset();
  h.lookup.mockResolvedValue({ id: 4, memberNo: "RP9000004", name: "原會員", role: "user", isActive: true });
});
afterEach(async () => { if (root) await act(async () => { root.unmount(); await new Promise(resolve => setTimeout(resolve, 20)); }); root = undefined; host?.remove(); document.body.innerHTML = ""; });
afterAll(() => { dom.window.close(); globals.forEach((descriptor, key) => { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key]; }); });
async function mount(Component = AccountDialog) { host = document.createElement("div"); document.body.append(host); root = createRoot(host); await act(async () => root.render(<Component />)); }
function button(text: string) { const value = Array.from(document.querySelectorAll("button")).find(el => el.textContent?.trim() === text); if (!value) throw Error("BUTTON_NOT_FOUND: " + text); return value; }
async function click(el: Element) { await act(async () => el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }))); }
async function tab(value: string) { const el = document.querySelector(`[role="tab"][data-state]${value === "reuse" ? ':last-child' : ':first-child'}`)!; await act(async () => { el.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, button: 0 })); el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true })); }); }
async function fill(id: string, value: string) { const el = document.getElementById(id)!; await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(el, value); el.dispatchEvent(new dom.window.Event("input", { bubbles: true })); }); }
async function open() { await mount(); await click(button("新增／沿用倉庫帳號")); }
async function completeForm() { await fill("warehouse-account", "Synthetic-Worker"); await fill("warehouse-name", "合成員工"); await fill("warehouse-new-password", "synthetic-secret-123456"); await click(document.querySelector('[role="checkbox"][aria-label="SYNTH · 合成倉"]')!); }
const saveButton = () => button("確認新增倉庫帳號");
const scopeCheckbox = () => document.querySelector('[role="checkbox"][aria-label="SYNTH · 合成倉"]') as HTMLButtonElement;
const inputValue = (id: string) => (document.getElementById(id) as HTMLInputElement).value;
async function rerender() { await act(async () => root.render(<AccountDialog />)); }
async function nativeClick(el: HTMLElement) { await act(async () => el.click()); }
async function pointerActivate(el: HTMLElement) {
  await act(async () => {
    const allowFocus = el.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    if (allowFocus) el.focus();
    el.dispatchEvent(new dom.window.MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
    el.click();
  });
}
async function key(el: HTMLElement, keyValue: string, code: string, type = "keydown") {
  let allowed = false;
  await act(async () => { allowed = el.dispatchEvent(new dom.window.KeyboardEvent(type, { key: keyValue, code, bubbles: true, cancelable: true })); });
  return allowed;
}
describe("actual React DOM + real Radix warehouse employee dialog", () => {
  it("new employee tab is explicit and default, no RP field or lookup; submits normalized account and selected scope", async () => {
    await open(); expect(Array.from(document.querySelectorAll('[role="tab"]')).map(el => el.textContent)).toEqual(["新增倉庫員工（不需會員編號）", "沿用現有會員"]);
    expect(document.getElementById("warehouse-existing")).toBeNull(); expect(document.body.textContent).toContain("系統會自動產生"); expect(saveButton().disabled).toBe(true);
    await completeForm(); expect(saveButton().disabled).toBe(false); expect(document.body.textContent).not.toContain("OFF · 停用倉");
    await click(saveButton()); expect(h.save).toHaveBeenCalledWith({ account: "synthetic-worker", name: "合成員工", password: "synthetic-secret-123456", warehouseIds: [1] }); expect(h.lookup).not.toHaveBeenCalled(); expect(h.save.mock.calls[0][0]).not.toHaveProperty("existingUserId");
    await click(saveButton()); expect(h.save).toHaveBeenCalledTimes(1); // same-flight replay blocked
  });
  it("reuse requires successful exact RP lookup, selection invalidates after editing; never silently creates", async () => {
    await open(); await tab("reuse"); await completeForm(); expect(button("確認設定原會員倉庫登入").disabled).toBe(true);
    await fill("warehouse-existing", "runpiggy"); expect(button("核對會員").disabled).toBe(true); await fill("warehouse-existing", " rp9000004 "); await click(button("核對會員"));
    expect(h.lookup).toHaveBeenCalledWith({ memberNo: "RP9000004" }); expect(button("確認設定原會員倉庫登入").disabled).toBe(false); expect(document.body.textContent).toContain("不會將原會員縮減為最小權限");
    await fill("warehouse-existing", "RP9000005"); expect(button("確認設定原會員倉庫登入").disabled).toBe(true); await click(button("確認設定原會員倉庫登入")); expect(h.save).not.toHaveBeenCalled();
    await fill("warehouse-existing", "RP9000004"); await click(button("核對會員")); await click(button("確認設定原會員倉庫登入")); expect(h.save.mock.calls[0][0].existingUserId).toBe(4);
  });
  it("failed RP lookup is useful and safe and never falls back to a new user", async () => {
    h.lookup.mockRejectedValue({ data: { code: "NOT_FOUND" }, message: "private SQL password=SECRET" }); await open(); await tab("reuse"); await completeForm(); await fill("warehouse-existing", "RP9999999"); await click(button("核對會員"));
    expect(document.querySelector('[role="alert"]')!.textContent).toContain("找不到此會員編號"); expect(document.body.textContent).not.toContain("SECRET"); expect(button("確認設定原會員倉庫登入").disabled).toBe(true); expect(h.save).not.toHaveBeenCalled();
  });
  it("late successful lookup cannot authorize edited RP or a switched flow", async () => {
    let resolve: any; h.lookup.mockImplementation(() => new Promise(r => { resolve = r; })); await open(); await tab("reuse"); await fill("warehouse-existing", "RP9000004"); await click(button("核對會員")); await fill("warehouse-existing", "RP9000005");
    await act(async () => resolve({ id: 4, memberNo: "RP9000004", name: "遲到會員", role: "user", isActive: true })); expect(document.body.textContent).not.toContain("將沿用原會員 RP9000004"); expect(button("確認設定原會員倉庫登入").disabled).toBe(true);
    await tab("new"); expect(document.getElementById("warehouse-existing")).toBeNull(); expect((document.getElementById("warehouse-new-password") as HTMLInputElement).value).toBe("");
  });
  it.each(["admin", "inactive", "mismatch"])("lookup rejects %s identity without granting reuse", async kind => {
    h.lookup.mockResolvedValue({ id: 4, memberNo: kind === "mismatch" ? "RP9000005" : "RP9000004", role: kind === "admin" ? "admin" : "user", isActive: kind !== "inactive" }); await open(); await tab("reuse"); await fill("warehouse-existing", "RP9000004"); await click(button("核對會員")); expect(document.querySelector('[role="alert"]')!.textContent).toContain("請選擇啟用的一般會員"); expect(button("確認設定原會員倉庫登入").disabled).toBe(true);
  });
  it("invalid account/name/password/scope cannot submit; scope errors are permission-specific", async () => {
    await open(); await completeForm(); await fill("warehouse-account", "中文 bad"); expect(saveButton().disabled).toBe(true); await fill("warehouse-account", "valid-worker"); await fill("warehouse-name", "   "); expect(saveButton().disabled).toBe(true); await fill("warehouse-name", "合成"); await fill("warehouse-new-password", "short"); expect(saveButton().disabled).toBe(true);
    h.scopes.isError = true; h.scopes.error = { data: { code: "FORBIDDEN" }, message: "sql-password-secret" }; await act(async () => root.render(<AccountDialog />)); expect(document.querySelector('[role="alert"]')!.textContent).toContain("沒有讀取倉庫範圍的權限"); expect(document.body.textContent).not.toContain("sql-password-secret"); expect(saveButton().disabled).toBe(true);
  });
  it("mutation permission denial clears password and shows useful authorization guidance not raw error", async () => {
    await open(); await completeForm(); await click(saveButton()); await act(async () => h.options["admin.users.provisionWarehouseAccount"].onError({ data: { code: "FORBIDDEN" }, message: "raw secret db" }));
    expect(document.querySelector('[role="alert"]')!.textContent).toContain("只有啟用的完整系統管理員"); expect((document.getElementById("warehouse-new-password") as HTMLInputElement).value).toBe(""); expect(document.body.textContent).not.toContain("raw secret db"); expect(JSON.stringify(h.error.mock.calls)).not.toContain("synthetic-secret-123456");
  });
  it("delegated users/roles cannot open provisioning, no global UI relaxation", async () => {
    h.user = { id: 3, role: "user" }; h.grants = ["users", "roles"]; await mount(); expect(button("新增／沿用倉庫帳號").disabled).toBe(true); await click(button("新增／沿用倉庫帳號")); expect(document.querySelector('[role="dialog"]')).toBeNull(); expect(h.save).not.toHaveBeenCalled();
  });
});
describe("actual roles and users page DOM integration", () => {
  it("role button explains minimal template and preserve-existing behavior; existing inactive result remains visible", async () => {
    await mount(AdminRoles); expect(document.body.textContent).toContain("新模板只包含到貨入庫、倉庫查件"); await click(button("建立倉庫員工角色")); expect(h.seed).toHaveBeenCalledTimes(1);
    await act(async () => h.options["warehouse.seedWarehouseRole"].onSuccess({ message: "已沿用既有倉庫員工角色（#2，已停用）；所有權限、倉庫範圍及啟停設定均未變更", created: false })); expect(document.querySelector('[role="status"]')!.textContent).toContain("已停用");
  });
  it("roles-only has a disabled seed button, full-only errors are useful and private SQL never displayed", async () => {
    h.user = { id: 3, role: "user" }; h.grants = ["roles"]; await mount(AdminRoles); expect(button("建立倉庫員工角色").disabled).toBe(true);
    await act(async () => h.options["warehouse.seedWarehouseRole"].onError({ data: { code: "FORBIDDEN" }, message: "raw_sql_password" })); expect(document.querySelector('[role="alert"]')!.textContent).toContain("用戶或角色管理權限不足"); expect(document.body.textContent).not.toContain("raw_sql_password");
  });
  it("users page includes new staff dialog while rendering legacy noRP account without automatic lookup or write", async () => {
    h.users = [{ id: 9, name: "runpiggy", piggyId: "runpiggy", memberNo: null, role: "user", loginMethod: "password", permissions: [], isActive: true, level: "", createdAt: new Date() }]; await mount(AdminUsers);
    expect(document.body.textContent).toContain("runpiggy"); expect(document.body.textContent).toContain("不會自動補號"); expect(button("新增／沿用倉庫帳號").disabled).toBe(false); expect(h.lookup).not.toHaveBeenCalled(); expect(h.save).not.toHaveBeenCalled();
  });
});

describe("targeted disabled-confirm diagnosis: real Radix and JSDOM", () => {
  it.each(["label region", "label text node", "checkbox button"])("%s activation toggles once each direction, not twice", async target => {
    await open(); await fill("warehouse-account", "randyrandy"); await fill("warehouse-name", "randy11111"); await fill("warehouse-new-password", "synthetic-12x");
    const checkbox = scopeCheckbox(); const label = checkbox.closest("label")!;
    let checkboxClicks = 0; checkbox.addEventListener("click", () => checkboxClicks++);
    const activate = async () => {
      if (target === "checkbox button") await nativeClick(checkbox);
      else if (target === "label region") await nativeClick(label);
      else {
        const text = Array.from(label.childNodes).find(node => node.nodeType === Node.TEXT_NODE && node.textContent?.includes("SYNTH"))!;
        expect(text).toBeTruthy();
        await act(async () => text.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true })));
      }
    };
    await activate(); expect(checkboxClicks).toBe(1); expect(checkbox.getAttribute("aria-checked")).toBe("true"); expect(saveButton().disabled).toBe(false);
    await activate(); expect(checkboxClicks).toBe(2); expect(checkbox.getAttribute("aria-checked")).toBe("false"); expect(saveButton().disabled).toBe(true);
    expect(h.save).not.toHaveBeenCalled(); expect(h.lookup).not.toHaveBeenCalled();
  });
  it("active new Tab full pointer click and Enter/Space preserve all fields and scope; different Tab clears", async () => {
    await open(); await completeForm();
    const currentTab = document.querySelector('[role="tab"][data-state="active"]') as HTMLButtonElement;
    await pointerActivate(currentTab);
    await key(currentTab, "Enter", "Enter"); await key(currentTab, "Enter", "Enter", "keyup");
    await key(currentTab, " ", "Space"); await key(currentTab, " ", "Space", "keyup");
    expect(inputValue("warehouse-account")).toBe("Synthetic-Worker"); expect(inputValue("warehouse-name")).toBe("合成員工"); expect(inputValue("warehouse-new-password")).toBe("synthetic-secret-123456");
    expect(scopeCheckbox().getAttribute("aria-checked")).toBe("true"); expect(saveButton().disabled).toBe(false);
    await pointerActivate(Array.from(document.querySelectorAll('[role="tab"]'))[1] as HTMLButtonElement);
    expect(inputValue("warehouse-account")).toBe(""); expect(inputValue("warehouse-name")).toBe(""); expect(inputValue("warehouse-new-password")).toBe(""); expect(scopeCheckbox().getAttribute("aria-checked")).toBe("false"); expect(button("確認設定原會員倉庫登入").disabled).toBe(true); expect(h.save).not.toHaveBeenCalled();
  });
  it("seven-character password disables; eight, nine and twelve enable with valid account/name/new mode and checked scope", async () => {
    await open(); await fill("warehouse-account", "randyrandy"); await fill("warehouse-name", "randy11111"); await nativeClick(scopeCheckbox());
    await fill("warehouse-new-password", "QA!2345"); expect(inputValue("warehouse-new-password").length).toBe(7); expect(saveButton().disabled).toBe(true);
    expect(document.getElementById("warehouse-submit-status")!.textContent).toContain("7 字元，至少需要 8 字元");
    await fill("warehouse-new-password", "QA!23456"); expect(inputValue("warehouse-new-password").length).toBe(8); expect(saveButton().disabled).toBe(false);
    expect(document.getElementById("warehouse-submit-status")!.textContent).toContain("資料已填齊");
    await fill("warehouse-new-password", "synthetic"); expect(inputValue("warehouse-new-password").length).toBe(9); expect(scopeCheckbox().getAttribute("aria-checked")).toBe("true"); expect(saveButton().disabled).toBe(false);
    await fill("warehouse-new-password", "synthetic-12x"); expect(inputValue("warehouse-new-password").length).toBe(13); expect(saveButton().disabled).toBe(false);
    await fill("warehouse-new-password", "synthetic12x"); expect(inputValue("warehouse-new-password").length).toBe(12); expect(saveButton().disabled).toBe(false); expect(h.save).not.toHaveBeenCalled();
  });
  it("Tab/Space with explicitly modeled browser defaults checks scope; input blur/composition retain eligibility", async () => {
    await open(); await completeForm(); await nativeClick(scopeCheckbox()); expect(saveButton().disabled).toBe(true);
    const password = document.getElementById("warehouse-new-password") as HTMLInputElement;
    await act(async () => password.focus()); const tabAllowed = await key(password, "Tab", "Tab");
    // JSDOM implements neither Tab focus navigation nor Space button activation.
    // Model only uncancelled browser default actions; do not claim native-browser coverage.
    if (tabAllowed) await act(async () => scopeCheckbox().focus());
    expect(document.activeElement).toBe(scopeCheckbox());
    const downAllowed = await key(scopeCheckbox(), " ", "Space"); const upAllowed = await key(scopeCheckbox(), " ", "Space", "keyup");
    if (downAllowed && upAllowed) await nativeClick(scopeCheckbox());
    expect(scopeCheckbox().getAttribute("aria-checked")).toBe("true"); expect(saveButton().disabled).toBe(false);
    const name = document.getElementById("warehouse-name") as HTMLInputElement;
    await fill("warehouse-name", ""); expect(saveButton().disabled).toBe(true);
    await act(async () => {
      name.focus(); name.dispatchEvent(new dom.window.CompositionEvent("compositionstart", { bubbles: true, data: "" }));
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(name, "合成員工");
      name.dispatchEvent(new dom.window.InputEvent("input", { bubbles: true, inputType: "insertCompositionText", data: "合成員工", isComposing: true }));
      name.dispatchEvent(new dom.window.CompositionEvent("compositionend", { bubbles: true, data: "合成員工" }));
      name.dispatchEvent(new dom.window.InputEvent("input", { bubbles: true, inputType: "insertText", data: "合成員工", isComposing: false })); name.blur(); password.focus(); password.blur();
    });
    expect(inputValue("warehouse-name")).toBe("合成員工"); expect(inputValue("warehouse-new-password")).toBe("synthetic-secret-123456"); expect(saveButton().disabled).toBe(false); expect(h.save).not.toHaveBeenCalled();
  });
  it("scope stale invalid/loading/error blocks, valid cached background refetch does not; mocked retry recovers", async () => {
    await open(); await completeForm();
    h.scopes.data = [{ id: 1, code: "SYNTH", name: "合成倉", isActive: false }]; await rerender(); expect(saveButton().disabled).toBe(true);
    h.scopes.data = [{ id: 1, code: "SYNTH", name: "合成倉", isActive: true }]; await rerender(); expect(scopeCheckbox().getAttribute("aria-checked")).toBe("true"); expect(saveButton().disabled).toBe(false);
    h.scopes.isLoading = true; await rerender(); expect(saveButton().disabled).toBe(true); expect(document.body.textContent).toContain("載入倉庫中");
    h.scopes.isLoading = false; h.scopes.isFetching = true; await rerender(); expect(saveButton().disabled).toBe(false);
    h.scopes.isError = true; h.scopes.error = { data: { code: "FORBIDDEN" } }; await rerender(); expect(saveButton().disabled).toBe(true);
    let resolve: any; h.refetch.mockImplementation(() => new Promise(r => { resolve = r; })); await nativeClick(button("重新讀取倉庫範圍")); expect(h.refetch).toHaveBeenCalledTimes(1); expect(saveButton().disabled).toBe(true);
    await act(async () => resolve({ data: h.scopes.data })); h.scopes.isError = false; h.scopes.error = null; h.scopes.isFetching = false; await rerender(); expect(saveButton().disabled).toBe(false); expect(h.save).not.toHaveBeenCalled();
  });
  it("admin grants pending retains eligibility; auth pending closes dialog; delegated super_admin grants pending closes dialog", async () => {
    await open(); await completeForm(); h.grantsLoading = true; await rerender(); expect(saveButton().disabled).toBe(false);
    h.authLoading = true; await rerender(); expect(document.querySelector('[role="dialog"]')).toBeNull(); expect(button("新增／沿用倉庫帳號").disabled).toBe(true);
    h.authLoading = false; h.grantsLoading = false; h.user = { id: 3, role: "user" }; h.grants = ["super_admin"]; await rerender(); await nativeClick(button("新增／沿用倉庫帳號")); await completeForm(); expect(saveButton().disabled).toBe(false);
    h.grantsLoading = true; await rerender(); expect(document.querySelector('[role="dialog"]')).toBeNull(); expect(button("新增／沿用倉庫帳號").disabled).toBe(true); expect(h.save).not.toHaveBeenCalled();
  });
});

describe("eight-character submit feedback and unchanged guards", () => {
  it("all empty gates have visible reasons; no secret value is displayed", async () => {
    await open(); const status = () => document.getElementById("warehouse-submit-status")!.textContent!;
    expect(status()).toContain("登入帳號須為"); expect(status()).toContain("請填寫員工姓名"); expect(status()).toContain("0 字元，至少需要 8 字元"); expect(status()).toContain("沒有讀到已選倉庫");
    await completeForm(); await fill("warehouse-new-password", "QA!23456"); expect(saveButton().disabled).toBe(false); expect(status()).toContain("資料已填齊"); expect(status()).not.toContain("QA!23456");
    await fill("warehouse-new-password", "x".repeat(129)); expect(saveButton().disabled).toBe(true); expect(status()).toContain("密碼不可超過 128 字元");
    await fill("warehouse-new-password", "x".repeat(128)); expect(saveButton().disabled).toBe(false);
  });
  it("reuse accepts eight only after exact identity lookup and submits original identity", async () => {
    await open(); await tab("reuse"); await completeForm(); await fill("warehouse-new-password", "QA!23456");
    expect(button("確認設定原會員倉庫登入").disabled).toBe(true); expect(document.getElementById("warehouse-submit-status")!.textContent).toContain("核對會員");
    await fill("warehouse-existing", "RP9000004"); await click(button("核對會員")); expect(button("確認設定原會員倉庫登入").disabled).toBe(false);
    await click(button("確認設定原會員倉庫登入")); expect(h.save).toHaveBeenCalledWith({existingUserId:4, account:"synthetic-worker", name:"原會員", password:"QA!23456", warehouseIds:[1]});
    await click(button("確認設定原會員倉庫登入")); expect(h.save).toHaveBeenCalledTimes(1);
  });
});
