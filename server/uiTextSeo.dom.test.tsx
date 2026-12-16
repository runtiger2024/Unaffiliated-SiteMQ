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
import SEOHead from "../client/src/components/SEOHead";
import { UI_TEXT_DEFAULT_IDS } from "../shared/uiTextDefaultIds";
const state = vi.hoisted(() => ({
  data: undefined as undefined | { entries: { id: string; body: string }[] },
}));
vi.mock("../client/src/lib/trpc", () => ({
  trpc: { public: { uiText: { useQuery: () => ({ data: state.data }) } } },
}));
const { JSDOM } = createRequire(import.meta.url)(
  "/home/ubuntu/reports/admin-login-fix-20261128-2206/tools/warehouse-auth/node_modules/jsdom"
);
let dom: any, root: any, host: HTMLDivElement, createRoot: any;
const defaultBody = Object.keys(UI_TEXT_DEFAULT_IDS)[0];
const id = UI_TEXT_DEFAULT_IDS[defaultBody];
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", {
    url: "http://localhost",
  });
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("navigator", dom.window.navigator);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  createRoot = (await import("react-dom/client")).createRoot;
});
beforeEach(() => {
  state.data = undefined;
  document.head.innerHTML = "";
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});
afterAll(() => {
  dom.window.close();
  vi.unstubAllGlobals();
});
const meta = (name: string, property = false) =>
  document
    .querySelector(`meta[${property ? "property" : "name"}="${name}"]`)
    ?.getAttribute("content");
describe("SEO managed description", () => {
  it("未取得內容時使用原描述，修改後同步description、OG及Twitter", async () => {
    await act(async () =>
      root.render(<SEOHead title="物流" description={defaultBody} />)
    );
    expect(meta("description")).toBe(defaultBody);
    state.data = { entries: [{ id, body: "管理後台修改的物流說明" }] };
    await act(async () =>
      root.render(<SEOHead title="物流" description={defaultBody} />)
    );
    expect(meta("description")).toBe("管理後台修改的物流說明");
    expect(meta("og:description", true)).toBe("管理後台修改的物流說明");
    expect(meta("twitter:description")).toBe("管理後台修改的物流說明");
    expect(document.title).toBe("物流 | 小跑豬海運");
  });
  it("已保存空描述時清空三個meta，不保留上次文字", async () => {
    await act(async () => root.render(<SEOHead description={defaultBody} />));
    state.data = { entries: [{ id, body: "" }] };
    await act(async () => root.render(<SEOHead description={defaultBody} />));
    expect(meta("description")).toBe("");
    expect(meta("og:description", true)).toBe("");
    expect(meta("twitter:description")).toBe("");
  });
  it("明確空OG描述不誤用一般描述，未知描述保留原值", async () => {
    state.data = { entries: [{ id, body: "其他管理內容" }] };
    await act(async () =>
      root.render(<SEOHead description="未登錄的原描述" ogDescription="" />)
    );
    expect(meta("description")).toBe("未登錄的原描述");
    expect(meta("og:description", true)).toBe("");
    expect(meta("twitter:description")).toBe("");
  });
});
