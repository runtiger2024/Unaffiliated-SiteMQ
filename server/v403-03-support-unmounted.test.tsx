import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRWFDSourceFixture } from "./RWFD-test-helper";
import { RWFSourceHooks } from "./RWF-test-helper";
import ErrorBoundary from "../client/src/components/ErrorBoundary";

const root = fileURLToPath(new URL("../", import.meta.url));
const children = ({ children }: any) => children;
let fixture: ReturnType<typeof createRWFDSourceFixture>;
let hooks: any;
let route: string;
let imports: string[];
let resize: (() => void) | undefined;
let line: any;
let windowHost: any;
function load(relative: string, boundaries: Record<string, any>) {
  const path = resolve(root, relative);
  const module = { exports: {} as any };
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), { fileName: path, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } });
  runInNewContext(compiled.outputText, {
    module, exports: module.exports, React: hooks, window: windowHost,
    require: (id: string) => {
      imports.push(id);
      if (/supportsummary/i.test(id)) throw new Error("SUMMARY_MUST_NOT_LOAD");
      if (id === "react") return hooks;
      if (Object.hasOwn(boundaries, id)) { const value = boundaries[id]; return value && Object.hasOwn(value, "default") ? { __esModule: true, ...value } : value; }
      throw new Error(`UNEXPECTED_IMPORT:${id}`);
    },
  }, { filename: path });
  return module.exports;
}
const render = (element: any) => { fixture.render(element); return fixture.render(element); };
const noSummary = (tree: any[]) => {
  expect(tree.some(n => /summary|dialog|portal|overlay/i.test(String(n.type)))).toBe(false);
  expect(tree.some(n => /問題摘要/.test(String(n.props.children)))).toBe(false);
  expect(imports.some(id => /supportsummary/i.test(id))).toBe(false);
};
beforeEach(() => {
  fixture = createRWFDSourceFixture();
  hooks = { ...React, ...RWFSourceHooks(fixture), lazy: () => () => <main id="customer-page">客戶原頁面</main>, Suspense: children };
  route = "/"; imports = []; resize = undefined;
  windowHost = { innerWidth: 390, innerHeight: 844, addEventListener: vi.fn((event, cb) => { if (event === "resize") resize = cb; }), removeEventListener: vi.fn() };
  const position = load("client/src/lib/floatingLinePosition.ts", {});
  line = load("client/src/components/LineFloatingButton.tsx", { wouter: { useLocation: () => [route] }, "@/lib/floatingLinePosition": position }).default;
});
describe("V403-03 web 客戶實際掛載鏈（封網 VM，不載入頁面 API）", () => {
  it.each(["/", "/quote", "/mall/product/1", "/dashboard/shipments", "/dashboard/invoices"])("App shell %s 只有 LINE 浮鈕，沒有摘要或殘留容器", path => {
    route = path;
    const App = load("client/src/App.tsx", {
      "@/components/ui/sonner": { Toaster: () => null }, "@/components/ui/tooltip": { TooltipProvider: children },
      "@/components/LineFloatingButton": { default: line }, "@/pages/NotFound": { default: () => null },
      wouter: { Switch: ({ children: entries }: any) => entries, Route: ({ path: target, component: Component }: any) => (target === route || target?.includes("/:") && route.startsWith(target.split("/:")[0] + "/")) ? <Component /> : null },
      "./components/ErrorBoundary": { default: children }, "./contexts/ThemeContext": { ThemeProvider: children },
      "./contexts/LanguageContext": { LanguageProvider: children }, "./components/ImpersonationBanner": { ImpersonationBanner: () => null },
      "./components/EmailRequiredModal": { EmailRequiredModal: () => null }, "lucide-react": { Loader2: "svg" },
      "./components/OperationFeedback": { WebConnectivityFeedback: () => <p role="status">既有連線提示</p> },
      "./lib/v402W0/session": { getWebSession: () => ({ epoch: 1 }), subscribeWebSession: vi.fn() },
    }).default;
    const tree = render(<App />); noSummary(tree);
    expect(tree.some(n => n.props.id === "customer-page")).toBe(true);
    const fixed = tree.filter(n => n.props.style?.position === "fixed");
    expect(fixed).toHaveLength(1);
    expect(fixed[0].type).toBe("a"); expect(fixed[0].props.href).toBe("https://lin.ee/Z7Tv87f");
    expect(fixed[0].props["aria-label"]).toBe("LINE 官方帳號");
    expect(tree.some(n => n.props.role === "status")).toBe(true);
    expect(tree.some(n => n.type === "button" || n.type === "div")).toBe(false);
  });
  it("LINE 原有正常啟動、拖曳與 resize 不產生第二個覆蓋層", () => {
    let tree = render(React.createElement(line));
    const anchor = tree.find(n => n.type === "a");
    const event = { clientX: 350, clientY: 600, pointerId: 1, preventDefault: vi.fn() };
    anchor.props.onClick(event); expect(event.preventDefault).not.toHaveBeenCalled();
    anchor.props.ref.current = { setPointerCapture: vi.fn(), hasPointerCapture: () => true, releasePointerCapture: vi.fn() };
    anchor.props.onPointerDown(event); anchor.props.onPointerMove({ ...event, clientX: 100 });
    anchor.props.onPointerUp(event); event.preventDefault.mockClear(); anchor.props.onClick(event);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    windowHost.innerWidth = 768; resize?.();
    tree = render(React.createElement(line)); noSummary(tree);
    expect(tree.filter(n => n.props.style?.position === "fixed")).toHaveLength(1);
    fixture.reset(); expect(windowHost.removeEventListener).toHaveBeenCalledWith("resize", expect.any(Function));
  });
  it("全域與區塊錯誤兜底仍有必要提示、恢復操作與獨立 LINE", () => {
    for (const fallbackMode of ["global", "section"] as const) {
      const boundary = new ErrorBoundary({ children: "原內容", fallbackMode }); boundary.state = { hasError: true };
      const markup = renderToStaticMarkup(boundary.render());
      expect(markup).toContain('role="alert"'); expect(markup).toContain("暫時無法顯示");
      expect(markup).toContain("https://lin.ee/Z7Tv87f"); expect(markup).toContain(fallbackMode === "global" ? "返回首頁" : "重新顯示區塊");
      expect(markup).not.toMatch(/問題摘要|role="dialog"|position:fixed/);
    }
  });
  it("集運單付款區實際 render 不再掛摘要，核款錯誤區仍在", () => {
    const state = { useWSSession: () => ({ epoch: 1 }), useWSRead: () => ({ value: null, pending: false, failureKind: "unavailable", hasConfirmedData: false, reload: vi.fn() }), moneyText: String };
    const { ScopedProofPanel } = load("client/src/lib/v402WS/components.tsx", {
      "../trpc": { trpc: { useUtils: () => ({}), shipments: { submitProof: { useMutation: () => ({}) } } } },
      "@/components/ui/button": { Button: "button" }, "@/components/PackagePhoto": { PackagePhoto: "img" },
      "@/components/RecoverableSection": { RecoverableSection: ({ resourceLabel }: any) => <p role="alert">{resourceLabel}暫時無法載入</p> },
      "@/components/OperationFeedback": { OperationFeedback: "output" }, "@shared/customerFeeSummary": {}, "@shared/customerFeeDocument": {},
      "@shared/shipmentCustomerGuidance": {}, "@shared/shipmentFreshness": {}, "./state": state, "../v402W0/session": { isCurrentWebSession: () => true },
    });
    const tree = render(<ScopedProofPanel id={1} revision={1} paymentMethod="TRANSFER" packingPending />);
    noSummary(tree); expect(tree.some(n => n.props.role === "alert")).toBe(true);
  });
  it("發票錯誤資料實際 render 保留財務核對提示，無摘要入口", () => {
    const { InvoicesContent } = load("client/src/pages/dashboard/Invoices.tsx", {
      "@/lib/trpc": { trpc: { useUtils: () => ({}) } }, "@/components/UserDashboardLayout": { default: children },
      "@/components/ui/card": { Card: children, CardContent: children }, "@/components/ui/button": { Button: "button" }, "@/components/ui/input": { Input: "input" },
      "@/components/RecoverableSection": { RecoverableSection: children },
      "@/lib/v402WS/state": { useWSSession: () => ({ epoch: 1 }), useWSRead: () => ({ value: { data: [{ id: 1, status: "error" }], total: 1 }, pending: false }), moneyText: () => "未提供", formatShipmentInstant: () => null },
    });
    const tree = render(<InvoicesContent />); noSummary(tree);
    expect(tree.some(n => String(n.props.children).includes("款項狀態不因本次讀取改變"))).toBe(true);
  });
  it("公開原始碼不再 import 摘要模組；保留未掛載的歷史實作", () => {
    const scan = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? scan(resolve(directory, entry.name)) : /\.[jt]sx?$/.test(entry.name) ? [resolve(directory, entry.name)] : []);
    for (const path of scan(resolve(root, "client/src"))) {
      if (/\/(?:SupportSummary\.tsx|supportSummary\.ts)$/.test(path)) continue;
      expect(readFileSync(path, "utf8"), path).not.toMatch(/SupportSummary|supportSummary|整理問題摘要/);
    }
    expect(readFileSync(resolve(root, "client/src/components/SupportSummary.tsx"), "utf8")).toContain("export function SupportSummary");
  });
});
