import React, { act } from "react";
import { createRequire } from "node:module";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  QueryClient,
  QueryClientProvider,
  focusManager,
} from "@tanstack/react-query";
import { observable } from "@trpc/server/observable";
import { TRPCClientError } from "@trpc/client";
import { trpc } from "../client/src/lib/trpc";
import { UiText, useUiTextValue } from "../client/src/components/UiText";
import { UiTextManager } from "../client/src/components/admin/UiTextManager";
import {
  ADMIN_STATIC_CONTENT_TABS,
  visibleAdminContentOwners,
} from "../client/src/lib/adminContentNavigation";

// Reuse an existing real jsdom installation; neither a fake DOM nor source-string assertions.
const { JSDOM } = createRequire(import.meta.url)(
  "/home/ubuntu/reports/admin-login-fix-20261128-2206/tools/warehouse-auth/node_modules/jsdom"
);
const auth = vi.hoisted(() => ({
  user: { id: 11, role: "admin", isActive: true } as any,
  scope: { accountId: 11, epoch: 1 } as {
    accountId: number | null;
    epoch: number;
  },
  error: null as unknown,
  loading: false,
}));
vi.mock("../client/src/_core/hooks/useAuth", () => ({
  useAuth: () => ({
    user: auth.user,
    sessionScope: auth.scope,
    error: auth.error,
    loading: auth.loading,
    isCurrentSession: (scope: any) =>
      scope.accountId === auth.scope.accountId &&
      scope.epoch === auth.scope.epoch,
  }),
}));

type Entry = {
  id: string;
  label: string;
  group: string;
  audience: string;
  mode: string;
  title: string;
  body: string;
  defaultTitle: string;
  defaultBody: string;
  customized: boolean;
  ownerPath?: string;
};
const entry = (id: string, patch: Partial<Entry> = {}): Entry => ({
  id,
  label: `說明 ${id}`,
  group: "會員頁面",
  audience: "client",
  mode: "editable",
  title: `標題 ${id}`,
  body: `原內容 ${id}`,
  defaultTitle: `標題 ${id}`,
  defaultBody: `原內容 ${id}`,
  customized: false,
  ...patch,
});
let dom: any,
  createRoot: any,
  root: any,
  host: HTMLDivElement,
  queryClient: QueryClient,
  rpc: any;
let revision: number,
  entries: Entry[],
  permissions: string[],
  reads: string[],
  saves: any[],
  failedList: boolean,
  failedPublic: boolean;
let saveHandler: (input: any) => any;
const saved = new Map<string, PropertyDescriptor | undefined>();
const deferred = <T,>() => {
  let resolve!: (value: T) => void, reject!: (reason: unknown) => void;
  const promise = new Promise<T>((r, j) => {
    resolve = r;
    reject = j;
  });
  return { promise, resolve, reject };
};
const text = () => host.textContent ?? "";
function button(label: string) {
  const node = Array.from(host.querySelectorAll("button")).find(
    item => item.textContent === label
  );
  expect(node, `Missing ${label}: ${text()}`).toBeTruthy();
  return node!;
}
async function settle() {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 30));
  });
}
let view: React.ReactNode;
function freshView(node: React.ReactNode): React.ReactNode {
  if (!React.isValidElement(node)) return node;
  const children = (node.props as { children?: React.ReactNode }).children;
  return children === undefined
    ? React.cloneElement(node)
    : React.cloneElement(
        node,
        {},
        ...React.Children.toArray(children).map(freshView)
      );
}
async function draw(next: React.ReactNode = view) {
  view = next;
  await act(async () =>
    root.render(
      <trpc.Provider client={rpc} queryClient={queryClient}>
        <QueryClientProvider client={queryClient}>
          {freshView(view)}
        </QueryClientProvider>
      </trpc.Provider>
    )
  );
  await settle();
}
async function click(label: string) {
  await act(async () => button(label).click());
  await settle();
}
async function choose(id = "one") {
  await act(async () =>
    host
      .querySelector<HTMLButtonElement>(`[aria-label="選擇 說明 ${id}"]`)!
      .click()
  );
  await settle();
}
async function fill(label: string, value: string) {
  const node = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    `[aria-label="${label}"]`
  )!;
  expect(node).toBeTruthy();
  await act(async () => {
    const prototype =
      node instanceof dom.window.HTMLTextAreaElement
        ? dom.window.HTMLTextAreaElement.prototype
        : dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(node, value);
    node.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  await settle();
}
const body = () =>
  host.querySelector<HTMLTextAreaElement>('[aria-label="文字內容"]')?.value;

beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/admin/static-content#ui_text",
    pretendToBeVisual: true,
  });
  for (const key of [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "HTMLInputElement",
    "HTMLTextAreaElement",
    "Element",
    "Node",
    "Event",
    "MouseEvent",
    "MutationObserver",
    "getComputedStyle",
    "IS_REACT_ACT_ENVIRONMENT",
  ]) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : dom.window[key],
    });
  }
  ({ createRoot } = await import("react-dom/client"));
});
beforeEach(() => {
  auth.user = { id: 11, role: "admin", isActive: true };
  auth.scope = { accountId: 11, epoch: 1 };
  auth.error = null;
  auth.loading = false;
  revision = 1;
  entries = [
    entry("one"),
    entry("two"),
    entry("rates", {
      group: "原設定",
      mode: "linked",
      ownerPath: "/admin/rates",
      audience: "admin",
    }),
  ];
  permissions = [];
  reads = [];
  saves = [];
  failedList = false;
  failedPublic = false;
  saveHandler = input => {
    const old = entries.find(item => item.id === input.id)!;
    const updated = {
      ...old,
      title: input.title,
      body: input.body,
      customized: !input.restoreDefault,
    };
    entries = entries.map(item => (item.id === input.id ? updated : item));
    revision = 2;
    return { revision, entry: updated };
  };
  queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  rpc = trpc.createClient({
    links: [
      () =>
        ({ op }: any) =>
          observable(observer => {
            const dispatch = async () => {
              if (op.path === "admin.uiText.save") {
                saves.push(op.input);
                return await saveHandler(op.input);
              }
              reads.push(op.path);
              if (op.path === "adminRoles.myPermissions") return permissions;
              if (op.path === "admin.uiText.list") {
                if (failedList) throw new Error("synthetic list failure");
                return {
                  revision,
                  entries: entries.map(item => ({ ...item })),
                };
              }
              if (op.path === "public.uiText") {
                if (failedPublic) throw new Error("synthetic public failure");
                return {
                  revision,
                  entries: entries
                    .filter(
                      item =>
                        item.audience !== "admin" && item.mode !== "linked"
                    )
                    .map(({ id, title, body }) => ({ id, title, body })),
                };
              }
              throw new Error(`Unexpected procedure ${op.path}`);
            };
            void dispatch()
              .then(data => {
                observer.next({ result: { data } });
                observer.complete();
              })
              .catch(error => observer.error(TRPCClientError.from(error)));
          }),
    ],
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  window.history.replaceState(null, "", "/admin/static-content#ui_text");
  vi.spyOn(window, "confirm").mockReturnValue(false);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  queryClient.clear();
  focusManager.setFocused(undefined);
  vi.restoreAllMocks();
});
afterAll(() => {
  dom.window.close();
  for (const [key, value] of Array.from(saved.entries())) {
    if (value) Object.defineProperty(globalThis, key, value);
    else Reflect.deleteProperty(globalThis, key);
  }
});

describe("UiTextManager real React DOM with actual tRPC and React Query hooks", () => {
  it("keeps original four tabs and adds the settings-only employee work entry", () => {
    expect(ADMIN_STATIC_CONTENT_TABS).toEqual([
      "about",
      "contact",
      "shipping_guide",
      "terms",
      "ui_text",
    ]);
    expect(
      visibleAdminContentOwners(["settings"]).find(
        item => item.key === "ui_text"
      )?.path
    ).toBe("/admin/static-content#ui_text");
    expect(
      visibleAdminContentOwners(["warehouse_find"]).some(
        item => item.key === "ui_text"
      )
    ).toBe(false);
  });
  it("selects only one item for editing; preview escapes HTML and saves one exact CAS request", async () => {
    await draw(<UiTextManager />);
    expect(host.querySelector("textarea")).toBeNull();
    expect(reads).toEqual(["admin.uiText.list"]);
    await choose();
    expect(host.querySelector('[aria-label="文字項目清單"]')).toBeNull();
    expect(host.querySelectorAll('[aria-label^="選擇 "]')).toHaveLength(0);
    expect(host.querySelector('[aria-label="搜尋文字"]')).toBeNull();
    expect(host.querySelector('[aria-label="文字分類"]')).toBeNull();
    expect(button("返回文字清單").disabled).toBe(false);
    await fill("文字標題", "新標題");
    await fill("文字內容", '<img src=x onerror="alert(1)">\n新內容');
    expect(host.querySelector('[aria-label="文字預覽"] img')).toBeNull();
    expect(text()).toContain('<img src=x onerror="alert(1)">');
    expect(button("儲存文字").disabled).toBe(true);
    expect(text()).toContain("請使用純文字");
    await fill("文字內容", "純文字新內容");
    await click("儲存文字");
    expect(saves).toEqual([
      { id: "one", expectedRevision: 1, title: "新標題", body: "純文字新內容" },
    ]);
    expect(text()).toContain("文字已儲存。");
    expect(text()).toContain("已修改");
    expect(button("儲存文字").disabled).toBe(true);
  });
  it("client-side search, category and 20-item paging never perform per-entry reads", async () => {
    entries = Array.from({ length: 45 }, (_, i) =>
      entry(String(i + 1), { group: i < 30 ? "會員頁面" : "管理頁面" })
    );
    await draw(<UiTextManager />);
    expect(host.querySelectorAll('[aria-label^="選擇 "]')).toHaveLength(20);
    await click("下一頁文字");
    expect(text()).toContain("第 2 / 3 頁");
    await fill("搜尋文字", "說明 45");
    expect(host.querySelectorAll('[aria-label^="選擇 "]')).toHaveLength(1);
    const group = host.querySelector<HTMLSelectElement>(
      '[aria-label="文字分類"]'
    )!;
    await act(async () => {
      group.value = "會員頁面";
      group.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    });
    expect(text()).toContain("沒有符合條件的文字");
    expect(reads).toEqual(["admin.uiText.list"]);
  });
  it("return restores search, category and page without showing the list above the editor", async () => {
    entries = Array.from({ length: 45 }, (_, i) =>
      entry(String(i + 1), { group: i < 30 ? "會員頁面" : "管理頁面" })
    );
    await draw(<UiTextManager />);
    await fill("搜尋文字", "說明");
    const group = host.querySelector<HTMLSelectElement>(
      '[aria-label="文字分類"]'
    )!;
    await act(async () => {
      group.value = "會員頁面";
      group.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    });
    await click("下一頁文字");
    expect(text()).toContain("第 2 / 2 頁");
    expect(host.querySelectorAll('[aria-label^="選擇 "]')).toHaveLength(10);
    await choose("21");
    expect(body()).toBe("原內容 21");
    expect(host.querySelector('[aria-label="文字項目清單"]')).toBeNull();
    expect(text()).not.toContain("下一頁文字");
    await click("返回文字清單");
    expect(body()).toBeUndefined();
    expect(
      host.querySelector<HTMLInputElement>('[aria-label="搜尋文字"]')?.value
    ).toBe("說明");
    expect(
      host.querySelector<HTMLSelectElement>('[aria-label="文字分類"]')?.value
    ).toBe("會員頁面");
    expect(text()).toContain("第 2 / 2 頁");
    expect(host.querySelectorAll('[aria-label^="選擇 "]')).toHaveLength(10);
    expect(window.confirm).not.toHaveBeenCalled();
    await choose("22");
    expect(body()).toBe("原內容 22");
    expect(reads).toEqual(["admin.uiText.list"]);
    expect(saves).toHaveLength(0);
  });
  it("linked items show a definite original setting link with no editable controls or save", async () => {
    await draw(<UiTextManager />);
    expect(
      host.querySelector('[aria-label="選擇 說明 rates"]')?.textContent
    ).toContain("原設定管理");
    await choose("rates");
    expect(host.querySelector('a[href="/admin/rates"]')?.textContent).toBe(
      "前往原設定"
    );
    expect(host.querySelector("textarea")).toBeNull();
    expect(text()).toContain("不能在這裡改文字代替修改費率");
    expect(saves).toHaveLength(0);
  });
  it("linked items without an owner path are fixed read-only rules, never a fictional editable setting", async () => {
    entries.push(
      entry("fixed", { mode: "linked", group: "操作規則", audience: "admin" })
    );
    await draw(<UiTextManager />);
    expect(
      host.querySelector('[aria-label="選擇 說明 fixed"]')?.textContent
    ).toContain("固定操作規則");
    await choose("fixed");
    expect(text()).toContain("固定操作規則");
    expect(text()).toContain("目前沒有可前往的原設定頁");
    expect(text()).not.toContain("請到對應業務設定頁修改");
    expect(
      host.querySelector('[aria-label="固定規則原文"]')?.textContent
    ).toContain("原內容 fixed");
    expect(host.querySelector("a")).toBeNull();
    expect(host.querySelector("textarea")).toBeNull();
    expect(text()).not.toContain("前往原設定");
    expect(text()).not.toContain("儲存文字");
    expect(text()).not.toContain("恢復預設");
    await click("返回文字清單");
    expect(host.querySelector('[aria-label="文字項目清單"]')).not.toBeNull();
    expect(saves).toHaveLength(0);
  });
  it("default restore requires confirmation and sends defaults only after approval", async () => {
    entries[0] = entry("one", {
      title: "自訂標題",
      body: "自訂內容",
      customized: true,
    });
    await draw(<UiTextManager />);
    await choose();
    await fill("文字內容", "未存草稿");
    await click("恢復預設");
    expect(saves).toHaveLength(0);
    expect(body()).toBe("未存草稿");
    vi.mocked(window.confirm).mockReturnValue(true);
    await click("恢復預設");
    expect(saves[0]).toEqual({
      id: "one",
      expectedRevision: 1,
      title: "標題 one",
      body: "原內容 one",
      restoreDefault: true,
    });
    expect(body()).toBe("原內容 one");
    expect(text()).toContain("已恢復預設文字");
  });
  it("a synchronous double click sends once, while pending locks editing", async () => {
    const d = deferred<any>();
    saveHandler = () => d.promise;
    await draw(<UiTextManager />);
    await choose();
    await fill("文字內容", "草稿");
    await act(async () => {
      button("儲存文字").click();
      button("儲存文字").click();
    });
    await settle();
    expect(saves).toHaveLength(1);
    expect(host.querySelector<HTMLTextAreaElement>("textarea")!.disabled).toBe(
      true
    );
    expect(button("返回文字清單").disabled).toBe(true);
    vi.mocked(window.confirm).mockReturnValue(true);
    await click("返回文字清單");
    expect(body()).toBe("草稿");
    expect(host.querySelector('[aria-label="文字項目清單"]')).toBeNull();
    expect(window.confirm).not.toHaveBeenCalled();
    await act(async () =>
      d.resolve({
        revision: 2,
        entry: { ...entries[0], body: "草稿", customized: true },
      })
    );
    await settle();
    expect(text()).toContain("文字已儲存");
  });
  it("CAS conflict keeps draft, compares fresh version and does not silently advance revision", async () => {
    saveHandler = () => {
      entries[0] = { ...entries[0], body: "同事改的最新內容" };
      revision = 3;
      throw Object.assign(new Error("synthetic conflict"), {
        data: { code: "CONFLICT" },
      });
    };
    await draw(<UiTextManager />);
    await choose();
    await fill("文字內容", "我的草稿");
    await click("儲存文字");
    expect(body()).toBe("我的草稿");
    expect(text()).toContain("同事改的最新內容");
    expect(button("儲存文字").disabled).toBe(true);
    expect(saves).toHaveLength(1);
    await click("採用最新版本並保留草稿");
    expect(body()).toBe("我的草稿");
    expect(button("儲存文字").disabled).toBe(false);
    saveHandler = input => ({
      revision: 4,
      entry: { ...entries[0], ...input, customized: true },
    });
    await click("儲存文字");
    expect(saves[1].expectedRevision).toBe(3);
  });
  it("failed write plus failed fresh read cannot appear successful or unlock save", async () => {
    saveHandler = () => {
      failedList = true;
      throw new Error("synthetic lost reply");
    };
    await draw(<UiTextManager />);
    await choose();
    await fill("文字內容", "不丟失的草稿");
    await click("儲存文字");
    expect(body()).toBe("不丟失的草稿");
    expect(text()).toContain("最新資料仍未確認");
    expect(text()).not.toContain("文字已儲存。");
    expect(button("儲存文字").disabled).toBe(true);
    expect(saves).toHaveLength(1);
    failedList = false;
    revision = 5;
    await click("查詢最新資料");
    expect(body()).toBe("不丟失的草稿");
    expect(button("儲存文字").disabled).toBe(false);
    expect(saves).toHaveLength(1);
    saveHandler = input => ({
      revision: 6,
      entry: { ...entries[0], ...input, customized: true },
    });
    await click("儲存文字");
    expect(saves[1].expectedRevision).toBe(5);
  });
  it("lost reply with exact fresh matching content preserves draft without claiming save success", async () => {
    saveHandler = input => {
      entries[0] = { ...entries[0], ...input };
      revision = 7;
      throw new Error("synthetic lost response");
    };
    await draw(<UiTextManager />);
    await choose();
    await fill("文字內容", "精確草稿");
    await click("儲存文字");
    expect(text()).toContain("本次回應未確認");
    expect(text()).not.toContain("文字已儲存。");
    expect(body()).toBe("精確草稿");
    expect(saves).toHaveLength(1);
  });
  it("malformed success is treated as unconfirmed, never as successful save", async () => {
    saveHandler = () => ({ revision: 2, entry: { ...entries[0], id: "two" } });
    await draw(<UiTextManager />);
    await choose();
    await fill("文字內容", "草稿");
    await click("儲存文字");
    expect(text()).not.toContain("文字已儲存。");
    expect(text()).toContain("儲存回應未確認");
    expect(body()).toBe("草稿");
    expect(saves).toHaveLength(1);
  });
  it("an unknown restore reply guards return even when the draft itself is unchanged", async () => {
    entries[0] = entry("one", { customized: true });
    saveHandler = () => {
      throw new Error("synthetic lost restore reply");
    };
    await draw(<UiTextManager />);
    await choose();
    vi.mocked(window.confirm).mockReturnValue(true);
    await click("恢復預設");
    expect(saves).toEqual([
      {
        id: "one",
        expectedRevision: 1,
        title: "標題 one",
        body: "原內容 one",
        restoreDefault: true,
      },
    ]);
    expect(text()).toContain("儲存回應未確認");
    expect(text()).toContain("目前沒有未儲存變更");
    expect(text()).not.toContain("已恢復預設文字");
    vi.mocked(window.confirm).mockClear().mockReturnValue(false);
    await click("返回文字清單");
    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(body()).toBe("原內容 one");
    expect(text()).toContain("儲存回應未確認");
    expect(host.querySelector('[aria-label="文字項目清單"]')).toBeNull();
    const unload = new dom.window.Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    vi.mocked(window.confirm).mockReturnValue(true);
    await click("返回文字清單");
    expect(host.querySelector('[aria-label="文字項目清單"]')).not.toBeNull();
    expect(body()).toBeUndefined();
    expect(saves).toHaveLength(1);
  });
  it("background focus refresh preserves draft and original expected CAS revision", async () => {
    await draw(<UiTextManager />);
    await choose();
    await fill("文字內容", "持續編輯");
    entries[1] = { ...entries[1], body: "同事改另一項" };
    revision = 8;
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await settle();
    expect(body()).toBe("持續編輯");
    await click("儲存文字");
    expect(saves[0].expectedRevision).toBe(1);
  });
  it("switch and leave guards preserve draft when cancelled", async () => {
    await draw(<UiTextManager />);
    await choose();
    await fill("文字內容", "不能丟失");
    await click("返回文字清單");
    expect(body()).toBe("不能丟失");
    expect(window.confirm).toHaveBeenCalled();
    expect(host.querySelector('[aria-label="選擇 說明 two"]')).toBeNull();
    expect(host.querySelector('[aria-label="文字項目清單"]')).toBeNull();
    const unload = new dom.window.Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    const link = document.createElement("a");
    link.href = "/admin/settings";
    document.body.append(link);
    const event = new dom.window.MouseEvent("click", {
      bubbles: true,
      cancelable: true,
    });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    link.remove();
    await act(async () => {
      window.history.replaceState(null, "", "/admin/static-content#about");
      window.dispatchEvent(new dom.window.Event("popstate"));
    });
    expect(window.location.hash).toBe("#ui_text");
    await act(async () => {
      window.history.replaceState(null, "", "/admin/static-content#contact");
      window.dispatchEvent(new dom.window.Event("hashchange"));
    });
    expect(window.location.hash).toBe("#ui_text");
    vi.mocked(window.confirm).mockReturnValue(true);
    await click("返回文字清單");
    expect(body()).toBeUndefined();
    expect(host.querySelector('[aria-label="文字項目清單"]')).not.toBeNull();
    await choose("two");
    expect(body()).toBe("原內容 two");
    expect(saves).toHaveLength(0);
  });
  it("computed permission changes reset a pending draft and private cache while settings remains granted", async () => {
    auth.user = { id: 11, role: "user", isActive: true, permissions: [] };
    permissions = ["settings", "warehouse_find"];
    entries.push(entry("private", { audience: "admin", body: "先前私有文字" }));
    const d = deferred<any>();
    saveHandler = () => d.promise;
    await draw(
      <>
        <UiTextManager />
        <output aria-label="私有文字">
          <UiText id="private" fallback="安全原文" />
        </output>
      </>
    );
    expect(host.querySelector('[aria-label="私有文字"]')?.textContent).toBe(
      "先前私有文字"
    );
    const privateQueries = () =>
      queryClient
        .getQueryCache()
        .findAll({ queryKey: [["admin", "uiText", "list"]] })
        .filter(query => query.state.status === "success");
    const oldKey = privateQueries()[0].queryKey;
    expect(privateQueries()).toHaveLength(1);
    await choose("private");
    await fill("文字內容", "權限變更前私人草稿");
    await click("儲存文字");
    expect(button("返回文字清單").disabled).toBe(true);
    permissions = ["settings", "faq"];
    entries[3] = { ...entries[3], body: "新權限讀取的私有文字" };
    revision = 9;
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: [["adminRoles", "myPermissions"]],
      });
    });
    await settle();
    expect(auth.scope).toEqual({ accountId: 11, epoch: 1 });
    expect(auth.user.permissions).toEqual([]);
    expect(body()).toBeUndefined();
    expect(text()).not.toContain("權限變更前私人草稿");
    expect(text()).not.toContain("請使用有系統設定權限");
    expect(host.querySelector('[aria-label="文字項目清單"]')).not.toBeNull();
    expect(host.querySelector('[aria-label="私有文字"]')?.textContent).toBe(
      "新權限讀取的私有文字"
    );
    expect(privateQueries()).toHaveLength(2);
    expect(privateQueries()[1].queryKey).not.toEqual(oldKey);
    expect(reads.filter(path => path === "admin.uiText.list")).toHaveLength(2);
    expect(
      queryClient
        .getQueryData<any>(oldKey)
        .entries.find((item: Entry) => item.id === "private").body
    ).toBe("先前私有文字");
    await act(async () =>
      d.resolve({
        revision: 2,
        entry: entry("private", {
          audience: "admin",
          body: "權限變更前私人草稿",
          customized: true,
        }),
      })
    );
    await settle();
    expect(text()).not.toContain("文字已儲存。");
    expect(text()).not.toContain("權限變更前私人草稿");
    expect(saves).toEqual([
      {
        id: "private",
        expectedRevision: 1,
        title: "標題 private",
        body: "權限變更前私人草稿",
      },
    ]);
    await choose("private");
    expect(body()).toBe("新權限讀取的私有文字");
  });
  it.each(["epoch", "actor", "role", "logout", "error"])(
    "%s change clears draft and discards late save result",
    async mode => {
      const d = deferred<any>();
      saveHandler = () => d.promise;
      await draw(<UiTextManager />);
      await choose();
      await fill("文字內容", "私人草稿");
      await click("儲存文字");
      if (mode === "epoch") auth.scope = { ...auth.scope, epoch: 2 };
      if (mode === "actor") {
        auth.user = { ...auth.user, id: 12 };
        auth.scope = { accountId: 12, epoch: 2 };
      }
      if (mode === "role")
        auth.user = {
          ...auth.user,
          role: "user",
          permissions: ["warehouse_find"],
        };
      if (mode === "logout") {
        auth.user = null;
        auth.scope = { accountId: null, epoch: 2 };
      }
      if (mode === "error") auth.error = new Error("session unavailable");
      await draw();
      expect(body()).toBeUndefined();
      expect(text()).not.toContain("私人草稿");
      await act(async () =>
        d.resolve({
          revision: 2,
          entry: { ...entries[0], body: "私人草稿", customized: true },
        })
      );
      await settle();
      expect(text()).not.toContain("文字已儲存。");
      expect(text()).not.toContain("私人草稿");
      expect(saves).toHaveLength(1);
    }
  );
});

describe("UiText pure-string React output and permission-separated caches", () => {
  it("many observers share exactly one minute timer and one list request", async () => {
    auth.user = null;
    auth.scope = { accountId: null, epoch: 2 };
    const intervals = vi.spyOn(globalThis, "setInterval");
    await draw(
      <>
        {Array.from({ length: 40 }, (_, i) => (
          <UiText key={i} id="one" fallback="原文" />
        ))}
      </>
    );
    expect(
      intervals.mock.calls.filter(call => call[1] === 60_000)
    ).toHaveLength(1);
    expect(reads.filter(path => path === "public.uiText")).toHaveLength(1);
    entries[0] = { ...entries[0], body: "計時更新內容" };
    const tick = intervals.mock.calls.find(
      call => call[1] === 60_000
    )![0] as () => void;
    await act(async () => tick());
    await settle();
    expect(reads.filter(path => path === "public.uiText")).toHaveLength(2);
    expect(reads).not.toContain("admin.uiText.list");
    expect(text()).toBe("計時更新內容".repeat(40));
  });
  it("shared value hook uses the same lists and remount does not issue per-item requests", async () => {
    function HookProbe() {
      return useUiTextValue({ id: "one", fallback: "原文" });
    }
    await draw(
      <>
        <HookProbe />
        <UiText id="two" fallback="原文" />
      </>
    );
    expect(text()).toBe("原內容 one原內容 two");
    expect(reads.filter(path => path === "admin.uiText.list")).toHaveLength(1);
    expect(reads.filter(path => path === "public.uiText")).toHaveLength(1);
    await draw(null);
    await draw(<UiText id="two" fallback="原文" />);
    expect(text()).toBe("原內容 two");
    expect(reads.filter(path => path === "admin.uiText.list")).toHaveLength(1);
    expect(reads.filter(path => path === "public.uiText")).toHaveLength(1);
  });
  it("public users see public copy but never admin-only entries or admin list requests", async () => {
    auth.user = null;
    auth.scope = { accountId: null, epoch: 2 };
    entries.push(entry("private", { audience: "admin", body: "私人管理文字" }));
    await draw(
      <>
        <UiText id="one" fallback="原文" />
        <UiText id="private" fallback="安全原文" />
      </>
    );
    expect(text()).toBe("原內容 one安全原文");
    expect(host.children).toHaveLength(0);
    expect(reads).toEqual(["public.uiText"]);
  });
  it("warehouse-only authenticated users never request the admin uiText endpoint", async () => {
    auth.user = {
      id: 11,
      role: "user",
      isActive: true,
      permissions: ["warehouse_find"],
    };
    await draw(<UiText id="one" fallback="原文" />);
    expect(text()).toBe("原內容 one");
    expect(reads).toEqual(["adminRoles.myPermissions", "public.uiText"]);
  });
  it("unknown user permissions are confirmed through the protected permission read, never guessed", async () => {
    auth.user = { id: 11, role: "user", isActive: true };
    permissions = ["warehouse_find"];
    await draw(<UiText id="private" fallback="安全原文" />);
    expect(reads).toContain("adminRoles.myPermissions");
    expect(reads).not.toContain("admin.uiText.list");
    expect(text()).toBe("安全原文");
  });
  it("settings permission users read private editable copy, deduplicate both lists and return plain strings", async () => {
    auth.user = {
      id: 11,
      role: "user",
      isActive: true,
      permissions: ["settings"],
    };
    permissions = ["settings"];
    entries.push(
      entry("private", {
        audience: "admin",
        title: "私有標題",
        body: "管理專用文字",
      })
    );
    await draw(
      <>
        <UiText id="private" fallback="原文" />
        <UiText id="private" fallback="原文" part="title" />
        <UiText id="one" fallback="原文" />
      </>
    );
    expect(text()).toBe("管理專用文字私有標題原內容 one");
    expect(host.children).toHaveLength(0);
    expect(reads.filter(path => path === "admin.uiText.list")).toHaveLength(1);
    expect(reads.filter(path => path === "public.uiText")).toHaveLength(1);
    const publicData = queryClient.getQueryData<any>([
      ["public", "uiText"],
      { type: "query" },
    ]);
    expect(publicData?.entries.some((item: any) => item.id === "private")).toBe(
      false
    );
  });
  it("raw empty permissions still use assigned settings authority", async () => {
    auth.user = { id: 11, role: "user", isActive: true, permissions: [] };
    permissions = ["settings"];
    entries.push(entry("private", { audience: "admin", body: "職務內容" }));
    await draw(<UiText id="private" fallback="原文" />);
    expect(text()).toBe("職務內容");
    expect(
      reads.filter(path => path === "adminRoles.myPermissions")
    ).toHaveLength(1);
    expect(reads.filter(path => path === "admin.uiText.list")).toHaveLength(1);
  });
  it("raw settings permission never overrides revoked computed authority", async () => {
    auth.user = {
      id: 11,
      role: "user",
      isActive: true,
      permissions: ["settings"],
    };
    permissions = [];
    entries.push(entry("private", { audience: "admin", body: "私人內容" }));
    await draw(<UiText id="private" fallback="安全原文" />);
    expect(text()).toBe("安全原文");
    expect(reads).toContain("adminRoles.myPermissions");
    expect(reads).not.toContain("admin.uiText.list");
  });
  it("public errors fall back to original literals rather than stale cached copy", async () => {
    auth.user = null;
    auth.scope = { accountId: null, epoch: 2 };
    await draw(<UiText id="one" fallback="保留原文字" />);
    expect(text()).toBe("原內容 one");
    failedPublic = true;
    await act(async () => {
      await queryClient.invalidateQueries();
    });
    await settle();
    expect(text()).toBe("保留原文字");
  });
  it("focus reads updated content and admin cache is hidden immediately on permission/session changes", async () => {
    entries.push(entry("private", { audience: "admin", body: "管理專用文字" }));
    await draw(
      <>
        <UiText id="one" fallback="原文" />
        <UiText id="private" fallback="安全原文" />
      </>
    );
    entries[0] = { ...entries[0], body: "更新公開文字" };
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await settle();
    expect(text()).toBe("更新公開文字管理專用文字");
    auth.user = {
      id: 11,
      role: "user",
      isActive: true,
      permissions: ["warehouse_find"],
    };
    auth.scope = { accountId: 11, epoch: 2 };
    const before = reads.filter(path => path === "admin.uiText.list").length;
    await draw();
    expect(text()).toBe("更新公開文字安全原文");
    expect(reads.filter(path => path === "admin.uiText.list")).toHaveLength(
      before
    );
  });
  it("missing IDs and linked private entries stay literal; there is no markup injection", async () => {
    await draw(
      <>
        <UiText id="missing" fallback="<b>安全原文</b>" />
        <UiText id="rates" fallback="原費率規則" />
      </>
    );
    expect(text()).toBe("<b>安全原文</b>原費率規則");
    expect(host.children).toHaveLength(0);
  });
});
