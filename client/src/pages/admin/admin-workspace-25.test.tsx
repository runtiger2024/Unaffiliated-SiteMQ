import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), invalidate: vi.fn() }));
function useSyntheticMutation(writer: (...args: any[]) => any, options: any) {
  const [isPending, setPending] = useState(false);
  return { isPending, mutate: (payload: any) => {
    setPending(true);
    Promise.resolve().then(() => writer(payload)).then(options.onSuccess, options.onError).finally(() => setPending(false));
  } };
}
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ client: { admin: { news: { list: { query: api.list } } } }, admin: { news: { list: { invalidate: api.invalidate } } } }),
  admin: { news: {
    list: { useQuery: (input: any, options: any) => useQuery({ queryKey: ["news-test-list", input], queryFn: () => api.list(input), retry: false, ...options }) },
    create: { useMutation: (options: any) => useSyntheticMutation(api.create, options) },
    update: { useMutation: (options: any) => useSyntheticMutation(api.update, options) },
    delete: { useMutation: (options: any) => useSyntheticMutation(api.delete, options) },
  } },
} }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import AdminNews, { completeNewsKey } from "./AdminNews";
import { isPrivateWebQuery } from "@/lib/v402W0/session";
import {
  createNewsPayload, filterNews, loadCompleteNews, newsDraft, newsDraftChanged,
  NewsPreview, updateNewsPayload, type NewsRecord,
} from "@/components/admin/workspace-25-news";

// Minimal DOM host for the installed ReactDOM renderer. No browser, no new dependencies.
class HostNode extends EventTarget {
  parentNode: HostNode | null = null;
  childNodes: HostNode[] = [];
  ownerDocument!: HostDocument;
  constructor(public nodeType: number, public nodeName: string, public nodeValue: string | null = null) { super(); }
  appendChild(node: HostNode) { node.parentNode?.removeChild(node); this.childNodes.push(node); node.parentNode = this; return node; }
  insertBefore(node: HostNode, before: HostNode | null) {
    if (!before) return this.appendChild(node);
    node.parentNode?.removeChild(node); this.childNodes.splice(this.childNodes.indexOf(before), 0, node); node.parentNode = this; return node;
  }
  removeChild(node: HostNode) { this.childNodes.splice(this.childNodes.indexOf(node), 1); node.parentNode = null; return node; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild(): HostNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): HostNode | null { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue ?? "" : this.childNodes.map(n => n.textContent).join(""); }
  set textContent(value: string) {
    this.childNodes = [];
    if (value) { const node = new HostNode(3, "#text", value); node.ownerDocument = this.ownerDocument; this.appendChild(node); }
  }
  contains(node: HostNode): boolean { return this === node || this.childNodes.some(child => child.contains(node)); }
}
class HostElement extends HostNode {
  attributes = new Map<string, string>();
  style = { setProperty() {} };
  private inputValue = "";
  checked = false; multiple = false; type = "";
  private optionSelected = false;
  get selected() { return this.optionSelected; }
  set selected(value: boolean) {
    if (value && this.parentNode instanceof HostElement && this.parentNode.tagName === "SELECT" && !this.parentNode.multiple) {
      this.parentNode.options.forEach(option => { if (option instanceof HostElement && option !== this) option.optionSelected = false; });
    }
    this.optionSelected = value;
  }
  get disabled() { return this.attributes.has("disabled"); }
  set disabled(value: boolean) { if (value) this.attributes.set("disabled", ""); else this.attributes.delete("disabled"); }
  get value(): string {
    if (this.tagName === "SELECT") return (this.options.find(option => option instanceof HostElement && option.selected) as HostElement | undefined)?.getAttribute("value") ?? "";
    if (this.tagName === "OPTION") return this.getAttribute("value") ?? this.textContent;
    return this.inputValue;
  }
  set value(value: string) { this.inputValue = value; }
  namespaceURI = "http://www.w3.org/1999/xhtml";
  constructor(public tagName: string) { super(1, tagName.toUpperCase()); this.tagName = tagName.toUpperCase(); }
  setAttribute(key: string, value: string) { this.attributes.set(key, String(value)); }
  getAttribute(key: string) { return this.attributes.get(key) ?? null; }
  removeAttribute(key: string) { this.attributes.delete(key); }
  get options() { return this.childNodes.filter(n => n instanceof HostElement && n.tagName === "OPTION"); }
  focus() {}
}
class HostDocument extends HostNode {
  documentElement: HostElement; body: HostElement; activeElement: HostElement; defaultView: unknown;
  constructor() { super(9, "#document"); this.ownerDocument = this; this.documentElement = this.createElement("html"); this.body = this.createElement("body"); this.activeElement = this.body; }
  createElement(name: string) { const el = new HostElement(name); el.ownerDocument = this; return el; }
  createElementNS(_ns: string, name: string) { return this.createElement(name); }
  createTextNode(value: string) { const el = new HostNode(3, "#text", value); el.ownerDocument = this; return el; }
}
let root: Root;
let container: HostElement;
let client: QueryClient;
let confirm: ReturnType<typeof vi.fn>;
const record = (id: number, published = true): NewsRecord => ({ id, title: `合成公告 ${id}`, content: `合成內容 ${id}`, isImportant: false, isPublished: published, createdAt: "2026-12-16T01:00:00Z" });
let records: NewsRecord[];
function nodes(parent: HostNode = container): HostElement[] {
  return parent.childNodes.flatMap(n => [...(n instanceof HostElement ? [n] : []), ...nodes(n)]);
}
function props(el: HostElement): any {
  const key = Object.keys(el).find(key => key.startsWith("__reactProps$"));
  if (!key) throw new Error("Not mounted by ReactDOM");
  return (el as any)[key];
}
function visible(el: HostElement): boolean {
  return !el.attributes.has("hidden") && !el.attributes.has("inert") && (!(el.parentNode instanceof HostElement) || visible(el.parentNode));
}
async function settle() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); }); }
async function mount() {
  await act(async () => { root.render(<QueryClientProvider client={client}><AdminNews /></QueryClientProvider>); });
  await settle();
}
async function invoke(el: HostElement, handler: string, event: any = {}) {
  if (props(el).disabled) throw new Error("Disabled control");
  await act(async () => { props(el)[handler](event); });
  await settle();
}
async function click(text: string) {
  const el = nodes().find(el => el.tagName === "BUTTON" && visible(el) && el.textContent === text);
  if (!el) throw new Error(`Missing button: ${text}`);
  await invoke(el, "onClick");
}
async function field(id: string, value: string) {
  const el = nodes().find(el => el.getAttribute("id") === id)!;
  await invoke(el, "onChange", { target: { value } });
}
async function check(name: string, checked: boolean) {
  const el = nodes().find(el => props(el).name === name)!;
  await invoke(el, "onChange", { target: { checked } });
}
async function submit() {
  const form = nodes().find(el => el.tagName === "FORM" && visible(el))!;
  await invoke(form, "onSubmit", { preventDefault() {} });
}
function writes() { return api.create.mock.calls.length + api.update.mock.calls.length + api.delete.mock.calls.length; }

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  records = Array.from({ length: 121 }, (_, index) => record(index + 1, index < 100));
  api.list.mockImplementation(async ({ page, limit }: any) => ({ data: records.slice((page - 1) * limit, page * limit), total: records.length }));
  api.create.mockResolvedValue({ id: 999 }); api.update.mockResolvedValue({ success: true }); api.delete.mockResolvedValue({ success: true });
  api.invalidate.mockResolvedValue(undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const document = new HostDocument();
  confirm = vi.fn(() => true);
  const window = { document, Node: HostNode, Element: HostElement, HTMLElement: HostElement, HTMLIFrameElement: class extends HostElement {}, addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({}), confirm };
  document.defaultView = window;
  vi.stubGlobal("window", window); vi.stubGlobal("document", document); vi.stubGlobal("HTMLElement", HostElement);
  vi.stubGlobal("confirm", confirm); vi.stubGlobal("fetch", () => { throw new Error("Network prohibited in focused test"); });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div"); root = createRoot(container as unknown as Element);
});
afterEach(async () => { await act(async () => root.unmount()); client.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("單元25：公告資料與純函式", () => {
  it("完整公告快取沿原admin私人命名空間，在登入隔離時會被清除", () => {
    expect(isPrivateWebQuery({ queryKey: completeNewsKey })).toBe(true);
  });
  it("跨頁讀取完整清單後才篩選，草稿位於第101筆仍可找到", async () => {
    const all = await loadCompleteNews(api.list);
    expect(api.list.mock.calls.map(call => call[0])).toEqual([{ page: 1, limit: 100 }, { page: 2, limit: 100 }]);
    expect(all).toHaveLength(121);
    expect(filterNews(all, "draft", "")).toHaveLength(21);
    expect(filterNews(all, "draft", "合成內容 121").map(item => item.id)).toEqual([121]);
  });
  it("清單中途失敗、不足、總數變更或重複ID不可回傳假全量", async () => {
    await expect(loadCompleteNews(vi.fn().mockResolvedValue({ data: [record(1)], total: 2 }))).rejects.toThrow("尚未完整");
    await expect(loadCompleteNews(vi.fn().mockResolvedValueOnce({ data: records.slice(0, 100), total: 121 }).mockRejectedValueOnce(new Error("synthetic read failure")))).rejects.toThrow("synthetic read failure");
    await expect(loadCompleteNews(vi.fn().mockResolvedValueOnce({ data: records.slice(0, 100), total: 121 }).mockResolvedValueOnce({ data: records.slice(100), total: 122 }))).rejects.toThrow("已變動");
    await expect(loadCompleteNews(vi.fn().mockResolvedValue({ data: [record(1), record(1)], total: 2 }))).rejects.toThrow("已變動");
  });
  it("查詢取消不繼續讀取，也不回傳局部結果", async () => {
    const controller = new AbortController(); controller.abort();
    await expect(loadCompleteNews(api.list, controller.signal)).rejects.toThrow();
    expect(api.list).not.toHaveBeenCalled();
  });
  it("新增始終直接發布，編輯保留原ID及全部欄位，dirty不憑預覽改變", () => {
    const original = newsDraft(record(25, false));
    expect(newsDraftChanged({ ...original }, original)).toBe(false);
    const draft = { ...original, title: "  新標題  ", isImportant: true };
    expect(newsDraftChanged(draft, original)).toBe(true);
    expect(createNewsPayload(draft)).toEqual({ title: "  新標題  ", content: original.content, isImportant: true, isPublished: true });
    expect(updateNewsPayload(25, draft)).toEqual({ id: 25, ...draft });
  });
  it("真正React輸出預覽會跳脫HTML，不注入腳本且保留換行文字", () => {
    const html = renderToStaticMarkup(<NewsPreview draft={{ title: "<script>x</script>", content: "一行\n<img src=x onerror=alert(1)>", isImportant: true, isPublished: false }} />);
    expect(html).not.toContain("<script>"); expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;"); expect(html).toContain("重要公告"); expect(html).toContain("草稿"); expect(html).toContain("一行\n");
  });
});

describe("單元25：真ReactDOM整頁接線", () => {
  it("清單第2頁進單案閱讀後返回，保留頁次且不增加確認或寫入", async () => {
    await mount(); await click("›");
    expect(api.list).toHaveBeenCalledWith({ page: 2, limit: 20 });
    await click("編輯"); await click("預覽公告"); await click("返回清單");
    expect(nodes().find(el => el.attributes.has("data-news-list"))!.textContent).toContain("第 2 / 7 頁");
    expect(confirm).not.toHaveBeenCalled(); expect(writes()).toBe(0);
  });
  it("預設20筆原清單，具名編輯刪除與重要公告，選擇篩選不做mutation", async () => {
    records[0].isImportant = true;
    await mount();
    expect(api.list).toHaveBeenCalledWith({ page: 1, limit: 20 });
    expect(nodes().filter(el => el.tagName === "BUTTON" && visible(el) && el.textContent === "編輯")).toHaveLength(20);
    expect(container.textContent).toContain("重要公告");
    await field("news-status", "draft");
    expect(api.list).toHaveBeenCalledWith({ page: 1, limit: 100 });
    expect(api.list).toHaveBeenCalledWith({ page: 2, limit: 100 });
    expect(nodes().filter(el => el.tagName === "BUTTON" && visible(el) && el.textContent === "編輯")).toHaveLength(20);
    expect(writes()).toBe(0); expect(confirm).not.toHaveBeenCalled();
  });
  it("整頁編輯與预覽切換不卸載輸入、切頁不保存，預覽可直接提交原payload", async () => {
    await mount(); await click("新增新聞");
    expect(nodes().some(el => el.getAttribute("role") === "dialog")).toBe(false);
    const list = nodes().find(el => el.attributes.has("data-news-list"))!;
    expect(list.attributes.has("hidden")).toBe(true); expect(list.attributes.has("inert")).toBe(true);
    await field("news-title", "新公告"); await field("news-content", "保留輸入\n第二行"); await check("isImportant", true);
    const textarea = nodes().find(el => el.getAttribute("id") === "news-content")!;
    await click("預覽公告");
    expect(nodes().find(el => el.getAttribute("id") === "news-content")).toBe(textarea);
    expect(visible(textarea)).toBe(false); expect(textarea.value).toBe("保留輸入\n第二行");
    expect(writes()).toBe(0); expect(confirm).not.toHaveBeenCalled();
    expect(nodes().find(el => el.getAttribute("aria-label") === "公告內容預覽")!.textContent).toContain("保留輸入\n第二行");
    await click("編輯內容"); expect(visible(textarea)).toBe(true); await click("預覽公告"); await submit();
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(api.create).toHaveBeenCalledWith({ title: "新公告", content: "保留輸入\n第二行", isImportant: true, isPublished: true });
    expect(list.attributes.has("hidden")).toBe(false); expect(container.textContent).toContain("新聞已建立並發布。");
  });
  it("既有草稿編輯保留發布選擇與ID，返回保留搜尋及分頁，不對純閱讀確認", async () => {
    await mount(); await field("news-status", "draft");
    await field("news-search", "合成公告 121");
    await click("編輯"); await click("預覽公告"); await click("返回清單");
    expect(confirm).not.toHaveBeenCalled();
    expect(nodes().find(el => el.getAttribute("id") === "news-search")!.value).toBe("合成公告 121");
    expect(nodes().find(el => el.getAttribute("id") === "news-status")!.value).toBe("draft");
    await click("編輯"); await field("news-title", "更新草稿"); await check("isImportant", true); await click("預覽公告"); await submit();
    expect(api.update).toHaveBeenCalledWith({ id: 121, title: "更新草稿", content: "合成內容 121", isImportant: true, isPublished: false });
    expect(api.create).not.toHaveBeenCalled();
  });
  it("未儲存返回須確認且拒絕後保留輸入，空欄位就近報錯不送出", async () => {
    await mount(); await click("新增新聞"); await field("news-title", "保留的未保存標題");
    confirm.mockReturnValue(false); await click("返回清單");
    expect(confirm).toHaveBeenCalledTimes(1); expect(nodes().find(el => el.getAttribute("id") === "news-title")!.value).toBe("保留的未保存標題");
    await click("預覽公告"); await submit();
    expect(container.textContent).toContain("請填寫標題與內容。"); expect(writes()).toBe(0);
  });
  it("保存中鎖定返回和主動作，不因預覽或切換重送；失敗保留草稿", async () => {
    let reject!: (error: Error) => void;
    api.update.mockImplementation(() => new Promise((_resolve, no) => { reject = no; }));
    await mount(); await click("編輯"); await field("news-title", "合成保存失敗草稿"); await submit();
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(nodes().find(el => el.tagName === "BUTTON" && el.textContent === "返回清單")!.disabled).toBe(true);
    expect(nodes().find(el => el.tagName === "BUTTON" && el.textContent === "儲存新聞")!.disabled).toBe(true);
    await act(async () => reject(new Error("合成權限錯誤"))); await settle();
    expect(nodes().find(el => el.getAttribute("id") === "news-title")!.value).toBe("合成保存失敗草稿");
    expect(container.textContent).toContain("合成權限錯誤"); expect(api.update).toHaveBeenCalledTimes(1);
  });
  it("完整篩選讀取中及失敗不可顯示局部清單", async () => {
    await mount();
    api.list.mockImplementation(async ({ page, limit }: any) => {
      if (page === 2 && limit === 100) throw new Error("合成第二頁錯誤");
      return { data: records.slice(0, limit), total: 121 };
    });
    await field("news-status", "draft");
    expect(container.textContent).toContain("目前不顯示不完整結果");
    expect(nodes().filter(el => el.tagName === "BUTTON" && visible(el) && el.textContent === "編輯")).toHaveLength(0);
    expect(writes()).toBe(0);
  });
  it("刪除保留短確認，拒絕不送、確認僅送選中ID", async () => {
    await mount(); confirm.mockReturnValue(false); await click("刪除");
    expect(api.delete).not.toHaveBeenCalled(); expect(confirm).toHaveBeenCalledWith("確定刪除「合成公告 1」？");
    confirm.mockReturnValue(true); await click("刪除");
    expect(api.delete).toHaveBeenCalledTimes(1); expect(api.delete).toHaveBeenCalledWith({ id: 1 });
  });
});
