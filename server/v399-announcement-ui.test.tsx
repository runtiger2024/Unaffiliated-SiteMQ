import { createRWFRequire, RWFSourceHooks } from "./RWFH-test-helper";
import React, { act, createElement } from "react";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
const require = createRequire(import.meta.url);
const { createRoot } = require("react-dom/client");
class HostNode {
  nodeType: number; nodeName: string; tagName: string; namespaceURI = "http://www.w3.org/1999/xhtml";
  ownerDocument: any; parentNode: HostNode | null = null; childNodes: HostNode[] = [];
  attributes: Record<string, string> = {}; style: any = { setProperty() {}, removeProperty() {} };
  nodeValue: string | null = null;
  constructor(name: string, type: number, document: any) { this.nodeType = type; this.nodeName = name.toUpperCase(); this.tagName = this.nodeName; this.ownerDocument = document; }
  focus() { this.ownerDocument.activeElement = this; }
  get options() { return this.childNodes.filter(node => node.nodeName === "OPTION"); }
  get value() { return this.getAttribute("value") ?? this.textContent; }
  set value(value: string) { this.setAttribute("value", value); }
  get firstChild(): HostNode | null { return this.childNodes[0] ?? null; }
  get lastChild(): HostNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): HostNode | null { const siblings = this.parentNode?.childNodes ?? []; return siblings[siblings.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue ?? "" : this.childNodes.map(child => child.textContent).join(""); }
  set textContent(value: string) { this.childNodes.forEach(child => { child.parentNode = null; }); this.childNodes = []; if (value) this.appendChild(this.ownerDocument.createTextNode(value)); }
  appendChild(child: HostNode) { child.parentNode?.removeChild(child); child.parentNode = this; this.childNodes.push(child); return child; }
  removeChild(child: HostNode) { this.childNodes.splice(this.childNodes.indexOf(child), 1); child.parentNode = null; return child; }
  insertBefore(child: HostNode, before: HostNode) { child.parentNode?.removeChild(child); child.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(before), 0, child); return child; }
  setAttribute(name: string, value: any) { this.attributes[name] = String(value); }
  removeAttribute(name: string) { delete this.attributes[name]; }
  getAttribute(name: string) { return this.attributes[name] ?? null; }
  addEventListener() {} removeEventListener() {}
  contains(node: HostNode): boolean { return node === this || this.childNodes.some(child => child.contains(node)); }
  getRootNode(): HostNode { return this.parentNode?.getRootNode() ?? this; }
}
const document: any = {
  nodeType: 9, addEventListener() {}, removeEventListener() {}, activeElement: null,
  createElement: (name: string) => new HostNode(name, 1, document),
  createElementNS: (_namespace: string, name: string) => new HostNode(name, 1, document),
  createTextNode: (value: string) => { const node = new HostNode("#text", 3, document); node.nodeValue = value; return node; },
};
document.documentElement = document.createElement("html");
document.body = document.createElement("body");
document.documentElement.appendChild(document.body);
const window: any = { document, HTMLIFrameElement: class {}, HTMLElement: HostNode, Node: HostNode, addEventListener() {}, removeEventListener() {} };
document.defaultView = window;
vi.stubGlobal("window", window); vi.stubGlobal("document", document); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);


function load(path: string, imports: Record<string, unknown>) {
  const sourceRequire = createRWFRequire(imports, { window, document });
  const module = { exports: {} as any };
  const output = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
  runInNewContext(output, { module, exports: module.exports, React, Date, URL, console, window, document, process: { env: {} }, fetch: () => { throw new Error("V399_ANN_NETWORK_FORBIDDEN"); }, require: (id: string) => { if (Object.hasOwn(imports, id)) return imports[id]; return sourceRequire(id); } });
  return module.exports;
}
const mounted: any[] = [];
afterEach(async () => { for (const root of mounted.splice(0)) await act(async () => root.unmount()); vi.useRealTimers(); });
async function mount(Component: any, initialProps = {}) {
  const container = document.createElement("div"); document.body.appendChild(container);
  const root = createRoot(container); mounted.push(root);
  const drain = async () => { for (let index = 0; index < 30; index++) await Promise.resolve(); };
  const render = async (props = initialProps) => act(async () => { root.render(createElement(Component, props)); await drain(); });
  await render();
  const nodes = (node: HostNode = container): HostNode[] => [node, ...node.childNodes.flatMap(child => nodes(child))];
  const props = (node: HostNode) => (node as any)[Object.keys(node).find(key => key.startsWith("__reactProps$"))!];
  const button = (label: string) => { const node = nodes().find(node => node.nodeName === "BUTTON" && (node.textContent === label || node.getAttribute("aria-label") === label)); if (!node) throw new Error(`V399_ANN_BUTTON_MISSING:${label}`); return props(node); };
  const press = async (label: string) => act(async () => { await button(label).onClick(); await drain(); });
  const flush = async (fn?: () => void) => act(async () => { fn?.(); await drain(); });
  return { nodes, props, button, press, flush, render, text: () => container.textContent };
}
import * as rules from "../shared/homeAnnouncement";
import * as service from "./services/homeAnnouncement";
import { BRAND_PALETTE } from "../shared/brandVisuals";
const rootPath = "/home/ubuntu/piggy-code-review";
const fixture = () => service.toPublicHomeAnnouncement({ enabled: true, text: "", color: "info", imageUrl: "https://cdn.example.test/qa.png", schemaVersion: 2, title: "服務提醒", summary: "短摘要", body: [{ type: "paragraph", runs: [{ text: "完整長文正文", size: 18, bold: false, color: "neutral" }] }, { type: "important", runs: [{ text: "必要重點", size: 20, bold: true, color: "blue" }] }], imageAlt: "公告照片", imageCaption: "照片說明", imageFallbackText: "圖片失敗仍可閱讀必要事項" });
function web(storageOptions: { value?: string | null; readFailure?: boolean; writeFailure?: boolean } = {}) {
  let stored = storageOptions.value ?? null;
  const storage = { getItem: vi.fn(() => { if (storageOptions.readFailure) throw new Error("read failed"); return stored; }), setItem: vi.fn((_key, value) => { if (storageOptions.writeFailure) throw new Error("write failed"); stored = value; }) };
  window.localStorage = storage;
  const store = load(`${rootPath}/client/src/lib/homeAnnouncementStore.ts`, { "@shared/homeAnnouncement": rules });
  const Dialog = ({ open, children }: any) => open ? createElement("section", { "data-dialog": "open" }, children) : null;
  const box = ({ children, ...props }: any) => createElement("div", props, children);
  const Button = ({ children, variant, ...props }: any) => createElement("button", props, children);
  const components = load(`${rootPath}/client/src/components/HomeAnnouncement.tsx`, { react: React, "@shared/homeAnnouncement": rules, "@shared/brandVisuals": { BRAND_PALETTE }, "@/lib/homeAnnouncementStore": store, "@/components/ui/dialog": { Dialog, DialogContent: box, DialogDescription: box, DialogTitle: box }, "@/components/ui/button": { Button } });
  return { ...components, storage, stored: () => stored };
}
describe("V399 網站公告真 React UI（Dialog host邊界mock，零網路）", () => {
  it("entry autoDialog/ordinary close does not snooze; rerender no repopup; manual full remains reachable", async () => {
    const f = web(); const value = fixture(); const h = await mount(f.HomeAnnouncement, { value });
    expect(h.text()).toContain("必要重點"); expect(h.text()).not.toContain("完整長文正文");
    await h.press("知道了"); expect(f.storage.setItem).not.toHaveBeenCalled();
    await h.render({ value: { ...value } }); expect(h.text()).not.toContain("知道了"); expect(f.storage.getItem).toHaveBeenCalledOnce();
    await h.press("查看公告"); await h.press("閱讀全文"); expect(h.text()).toContain("完整長文正文");
  });
  it("sameversion72h suppressed / manual reopening ignores snooze / style version breaks suppression", async () => {
    const value = fixture(); const a = rules.normalizeHomeAnnouncement(value)!;
    const f = web({ value: JSON.stringify(rules.createHomeAnnouncementSnooze(a)) }); const h = await mount(f.HomeAnnouncement, { value });
    expect(h.text()).not.toContain("知道了"); await h.press("查看公告"); await h.press("三天內不再顯示");
    expect(f.storage.setItem).toHaveBeenCalledWith("runpiggy_home_announcement_snooze_v1", expect.any(String));
    const changed: any = { ...value, body: value.body?.map((block: any, index) => index === 0 ? { ...block, runs: block.runs.map((run: any) => ({ ...run, bold: true })) } : block) };
    await h.render({ value: service.toPublicHomeAnnouncement(changed) }); expect(h.text()).toContain("知道了");
  });
  it("storage read/write failure closes only this dialog and never blocks reading", async () => {
    const f = web({ readFailure: true, writeFailure: true }); const h = await mount(f.HomeAnnouncement, { value: fixture() });
    expect(h.text()).toContain("知道了"); await h.press("三天內不再顯示"); expect(h.text()).toContain("知道了"); expect(h.text()).toContain("暫時"); await h.press("知道了"); expect(h.text()).not.toContain("知道了");
    await h.press("查看公告"); expect(h.text()).toContain("知道了");
  });
  it("caption/alt/zoom and independent image errors retain text and return affordance", async () => {
    const f = web(); const h = await mount(f.HomeAnnouncementContent, { announcement: rules.normalizeHomeAnnouncement(fixture()), summary: false });
    expect(h.text()).toContain("照片說明"); expect(h.text()).toContain("完整長文正文");
    await h.press("放大公告圖片：公告照片"); const images = h.nodes().filter(node => node.nodeName === "IMG");
    await h.flush(() => h.props(images.at(-1)!).onError()); expect(h.text()).toContain("較大照片暫時無法載入，請閱讀公告文字。"); expect(h.text()).toContain("完整長文正文");
    await h.press("返回公告"); await h.flush(() => h.props(h.nodes().find(node => node.nodeName === "IMG")!).onError()); expect(h.text()).toContain("完整長文正文"); expect(h.text()).toContain("圖片失敗仍可閱讀必要事項");
  });
  it("uses real accessible Radix dialog wrapper preserving IME/Escape and explicit focus return", () => {
    const source = readFileSync(`${rootPath}/client/src/components/HomeAnnouncement.tsx`, "utf8"); const dialog = readFileSync(`${rootPath}/client/src/components/ui/dialog.tsx`, "utf8");
    expect(source).toContain("onOpenAutoFocus"); expect(source).toContain("onCloseAutoFocus"); expect(source).toContain("entry.current?.focus()"); expect(dialog).toContain("onEscapeKeyDown={handleEscapeKeyDown}"); expect(dialog).toContain("isComposing"); expect(source).not.toContain("dangerouslySetInnerHTML");
  });
  it("actual DialogContent blocks IME Escape and passes normal Escape; explicit focus returns", async () => {
    const Primitive = ({ children, ...props }: any) => createElement("div", props, children);
    const radix = Object.fromEntries(["Root", "Trigger", "Portal", "Close", "Overlay", "Content", "Title", "Description"].map(name => [name, Primitive]));
    const dialog = load(`${rootPath}/client/src/components/ui/dialog.tsx`, { react: React, "@/lib/utils": { cn: (...values: any[]) => values.filter(Boolean).join(" ") }, "@radix-ui/react-dialog": radix, "lucide-react": { XIcon: () => null } });
    const escaped = vi.fn();
    const h = await mount(() => createElement(dialog.Dialog, { open: true }, createElement(dialog.DialogContent, { showCloseButton: false, onEscapeKeyDown: escaped }, "服務公告")));
    const node = h.nodes().find(node => typeof h.props(node)?.onEscapeKeyDown === "function")!;
    const preventDefault = vi.fn();
    await h.flush(() => h.props(node).onEscapeKeyDown({ isComposing: true, preventDefault }));
    expect(preventDefault).toHaveBeenCalledOnce(); expect(escaped).not.toHaveBeenCalled();
    await h.flush(() => h.props(node).onEscapeKeyDown({ isComposing: false, preventDefault })); expect(escaped).toHaveBeenCalledOnce();
    const f = web(); const announcement = await mount(f.HomeAnnouncement, { value: fixture() });
    const content = announcement.nodes().find(node => typeof announcement.props(node)?.onCloseAutoFocus === "function")!;
    await announcement.flush(() => announcement.props(content).onOpenAutoFocus({ preventDefault })); expect(document.activeElement?.textContent).toBe("知道了");
    await announcement.flush(() => announcement.props(content).onCloseAutoFocus({ preventDefault })); expect(document.activeElement?.textContent).toBe("查看公告");
  });
  it("actual AdminSettings announcement toolbar edits selected block and style templates never rewrite entered operations", async () => {
    const f = web(); const stored = fixture(); const mutate = vi.fn(async (_input: { key: "announcement"; value: rules.HomeAnnouncementSetting; category: "display" }) => ({success:true})); const toast = { success: vi.fn(), error: vi.fn() };
    const settingsData = [{ key: "announcement", value: stored }];
    const passthrough = ({ children }: any) => createElement("div", null, children);
    const control = (tag: string) => ({ children, ...props }: any) => createElement(tag, props, children);
    const imports: Record<string, unknown> = {
      "@/components/AdminDashboardLayout": { default: passthrough }, "@/lib/trpc": { trpc: { useUtils: () => ({ client: { admin: { settings: { upsert: { mutate }, get: { query: async () => ({value:stored}) } } } }, admin: { settings: { list: { invalidate: vi.fn() } } } }), admin: { settings: { list: { useQuery: () => ({ data: settingsData, isLoading: false }) }, upsert: { useMutation: () => ({ mutate, isPending: false }) } } } } },
      "@/components/ui/card": Object.fromEntries(["Card", "CardContent", "CardHeader", "CardTitle", "CardDescription"].map(name => [name, passthrough])),
      "@/components/ui/button": { Button: control("button") }, "@/components/ui/input": { Input: control("input") }, "@/components/ui/label": { Label: passthrough }, "@/components/ui/textarea": { Textarea: control("textarea") }, "@/components/ui/switch": { Switch: () => null },
      "@/components/ui/tabs": { Tabs: passthrough, TabsContent: ({ value, children }: any) => value === "announcement" ? createElement("div", null, children) : null, TabsList: () => null, TabsTrigger: () => null },
      "lucide-react": new Proxy({}, { get: (_target, key) => key === "__esModule" ? true : () => null }), "@/components/ui/badge": { Badge: passthrough }, "@/components/ui/separator": { Separator: () => null }, "@/components/ImageUpload": { ImageUpload: ({ maxFiles }: any) => createElement("div", { "data-max-files": maxFiles }, "單圖上傳") }, react: React, sonner: { toast }, "@shared/homeAnnouncement": rules, "@/components/HomeAnnouncement": f,
    };
    const Admin = load(`${rootPath}/client/src/pages/admin/AdminSettings.tsx`, imports).default;
    const h = await mount(Admin);
    const field = () => h.nodes().find(node => node.nodeName === "TEXTAREA" && node.getAttribute("aria-label") === "公告區塊1項目1文字1")!;
    await h.flush(() => h.props(field()).onFocus());
    const size = h.nodes().find(node => node.getAttribute("aria-label") === "公告文字字級")!;
    await h.flush(() => h.props(size).onChange({ target: { value: "20" } }));
    await h.press("粗體");
    const color = h.nodes().find(node => node.getAttribute("aria-label") === "公告文字顏色")!;
    await h.flush(() => h.props(color).onChange({ target: { value: "blue" } }));
    await h.press("儲存公告設定");
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ key: "announcement", value: expect.objectContaining({ body: expect.arrayContaining([expect.objectContaining({ type: "paragraph", runs: [{ text: "完整長文正文", size: 20, bold: true, color: "blue" }] })]) }) }));
    const plainBefore = mutate.mock.calls.at(-1)![0].value.text;
    await h.press("重要樣式"); await h.press("一般樣式"); await h.press("儲存公告設定");
    expect(mutate.mock.calls.at(-1)![0].value.text).toContain("完整長文正文");
    expect(mutate.mock.calls.at(-1)![0].value.text.replaceAll("重要提醒：", "")).toBe(plainBefore.replaceAll("重要提醒：", ""));
    expect(h.text()).toContain("App 大小即時預覽"); expect(h.nodes().some(node => node.getAttribute("data-max-files") === "1")).toBe(true); expect(toast.error).not.toHaveBeenCalled();
  });
});
