import React, { act } from "react";
import { createRequire } from "node:module";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
const { JSDOM } = createRequire(import.meta.url)(
  process.env.WAREHOUSE_HOME1508_JSDOM ||
    "/home/ubuntu/reports/admin-login-fix-20261128-2206/tools/warehouse-auth/node_modules/jsdom"
);
const h = vi.hoisted(() => ({
  actorId: 11,
  epoch: 1,
  authError: false,
  warehouseFetch: vi.fn(),
  summaryFetch: vi.fn(),
  recentFetch: vi.fn(),
  utils: null as any,
}));
vi.mock("../client/src/_core/hooks/useAuth", () => ({
  useAuth: () => ({
    user: h.actorId ? { id: h.actorId } : null,
    loading: false,
    error: h.authError,
    sessionScope: { accountId: h.actorId, epoch: h.epoch },
  }),
}));
vi.mock("../client/src/lib/v402W0/session", () => ({
  isCurrentWebSession: (s: any) =>
    s.accountId === h.actorId && s.epoch === h.epoch,
  registerWebSessionCleaner: () => () => {},
}));
vi.mock("../client/src/components/warehouseOverview/overviewTrpc", () => ({
  warehouseOverviewTrpc: { useUtils: () => h.utils },
}));
vi.mock("../client/src/components/AdminDashboardLayout", () => ({
  default: ({ children }: any) => <main>{children}</main>,
}));
vi.mock("../client/src/lib/trpc", () => ({
  trpc: {
    adminRoles: {
      myPermissions: {
        useQuery: () => ({
          data: ["super_admin"],
          isLoading: false,
          isError: false,
        }),
      },
    },
    admin: {
      dashboard: {
        useQuery: () => ({
          isLoading: false,
          isError: true,
          error: { message: "合成原儀表板讀取失敗" },
          refetch: vi.fn(),
        }),
      },
    },
  },
}));
import { WarehouseOverview } from "../client/src/components/warehouseOverview/WarehouseOverview";
import {
  WarehouseCapacityCard,
  WarehouseRecentCard,
} from "../client/src/components/warehouseOverview/WarehouseOverviewCards";
import AdminDashboard from "../client/src/pages/admin/AdminDashboard";
import { emptyInventory } from "./services/warehouseOverview";
const A = { id: 41, name: "合成A倉", code: "A" },
  B = { id: 42, name: "合成B倉", code: "B" };
let dom: any,
  host: HTMLDivElement,
  root: any,
  createRoot: any,
  client: QueryClient;
const saved = new Map<string, PropertyDescriptor | undefined>();
const row = {
  auditId: 1,
  packageId: 3,
  warehouseId: 41,
  warehouseName: "合成A倉",
  trackingNumber: "SYN-1508-PRIVATE-A",
  productName: "真入庫合成包裹",
  shelfLocation: "A-03",
  scannedAt: "2026-12-08T03:00:00Z",
  action: "SCAN_IN_PACKAGE",
};
async function drain() {
  await act(async () => {
    for (let i = 0; i < 15; i++) await Promise.resolve();
  });
}
async function render(view: React.ReactNode = <WarehouseOverview />) {
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>{view}</QueryClientProvider>
    )
  );
  await drain();
}
async function click(text: string) {
  const b = Array.from(host.querySelectorAll("button")).find(
    x => x.textContent === text
  );
  expect(b).toBeDefined();
  await act(async () => b!.click());
  await drain();
}
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost:4312/",
    pretendToBeVisual: true,
  });
  for (const key of [
    "window",
    "document",
    "navigator",
    "location",
    "history",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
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
  for (const key of ["addEventListener", "removeEventListener"]) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: dom.window[key].bind(dom.window),
    });
  }
  ({ createRoot } = await import("react-dom/client"));
});
beforeEach(() => {
  h.actorId = 11;
  h.epoch = 1;
  h.authError = false;
  h.warehouseFetch.mockReset();
  h.summaryFetch.mockReset();
  h.recentFetch.mockReset();
  h.warehouseFetch.mockImplementation(async () => ({
    actorId: h.actorId,
    warehouses: [A],
  }));
  h.summaryFetch.mockImplementation(async (input: any) => ({
    actorId: h.actorId,
    warehouseId: input.warehouseId ?? null,
    inventory: { ...emptyInventory(), packages: 1 },
  }));
  h.recentFetch.mockImplementation(async (input: any) => ({
    actorId: h.actorId,
    warehouseId: input.warehouseId ?? null,
    limit: 10,
    rows: [row],
  }));
  h.utils = {
    warehouseOverview: {
      warehouses: { fetch: h.warehouseFetch },
      summary: { fetch: h.summaryFetch },
      recent: { fetch: h.recentFetch },
    },
  };
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw Error("REAL_NETWORK_FORBIDDEN");
    })
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  client.clear();
  vi.unstubAllGlobals();
});
afterAll(() => {
  dom.window.close();
  for (const [key, descriptor] of Array.from(saved)) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete (globalThis as any)[key];
  }
});
describe("warehouse-home1508 real React DOM", () => {
  it("single warehouse has no selector; reads real scoped summary/recent separately", async () => {
    await render();
    expect(host.querySelector("select")).toBeNull();
    expect(host.textContent).toContain("目前倉庫：合成A倉");
    expect(host.textContent).toContain("最近入庫歷史記錄");
    expect(host.textContent).toContain("當前倉庫容量統計");
    expect(host.textContent).toContain("SYN-1508-PRIVATE-A");
    expect(host.textContent).toContain("尚未設定容量上限");
    expect(h.summaryFetch).toHaveBeenCalledWith(
      { warehouseId: 41 },
      { staleTime: 0 }
    );
    expect(h.recentFetch).toHaveBeenCalledWith(
      { warehouseId: 41, limit: 10 },
      { staleTime: 0 }
    );
  });
  it("real admin homepage keeps warehouse block visible when original analytics fails", async () => {
    await render(<AdminDashboard />);
    expect(host.textContent).toContain("SYN-1508-PRIVATE-A");
    expect(host.textContent).toContain("無法載入儀表板資料");
    expect(host.textContent).toContain("當前倉庫容量統計");
  });
  it("controlled null performs no fallback all-warehouse fetch", async () => {
    await render(<WarehouseOverview controlledWarehouseId={null} />);
    expect(host.textContent).toContain("請先選擇實際作業倉庫");
    expect(h.summaryFetch).not.toHaveBeenCalled();
    expect(h.recentFetch).not.toHaveBeenCalled();
  });
  it("multi warehouse defaults authorized-all; changing warehouse clears prior rows before the request resolves", async () => {
    h.warehouseFetch.mockResolvedValue({ actorId: 11, warehouses: [A, B] });
    await render();
    expect((host.querySelector("select") as HTMLSelectElement).value).toBe(
      "all"
    );
    expect(h.summaryFetch).toHaveBeenCalledWith(
      { warehouseId: undefined },
      { staleTime: 0 }
    );
    let resolveRecent: any;
    h.recentFetch.mockImplementation(
      () =>
        new Promise(r => {
          resolveRecent = r;
        })
    );
    const select = host.querySelector("select") as HTMLSelectElement;
    await act(async () => {
      select.value = "42";
      select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    });
    await drain();
    expect(host.textContent).not.toContain("SYN-1508-PRIVATE-A");
    resolveRecent({ actorId: 11, warehouseId: 42, rows: [], limit: 10 });
    await drain();
    expect(host.textContent).toContain("此範圍尚無掃碼入庫紀錄");
  });
  it("controlled warehouse reuses parent scope without a second picker", async () => {
    h.warehouseFetch.mockResolvedValue({ actorId: 11, warehouses: [A, B] });
    await render(<WarehouseOverview controlledWarehouseId={42} />);
    expect(host.querySelector("select")).toBeNull();
    expect(h.summaryFetch).toHaveBeenCalledWith(
      { warehouseId: 42 },
      { staleTime: 0 }
    );
    await render(<WarehouseOverview controlledWarehouseId={43} />);
    expect(host.textContent).not.toContain("SYN-1508-PRIVATE-A");
    expect(host.textContent).toContain("無法確認目前倉庫權限");
  });
  it("recent failure never blocks capacity; retry is independent and old cached rows are not shown", async () => {
    h.recentFetch.mockRejectedValue(Error("REVOKED"));
    await render();
    expect(
      host.querySelector('[aria-label="最近入庫歷史記錄"] [role="alert"]')
    ).not.toBeNull();
    expect(
      host.querySelector('[aria-label="當前倉庫容量統計"]')?.textContent
    ).toContain("1 件");
    const count = h.summaryFetch.mock.calls.length;
    h.recentFetch.mockResolvedValue({
      actorId: 11,
      warehouseId: 41,
      rows: [],
      limit: 10,
    });
    await click("重新載入");
    expect(h.summaryFetch).toHaveBeenCalledTimes(count);
    expect(host.textContent).toContain("此範圍尚無掃碼入庫紀錄");
  });
  it("account/session changes reject an old in-flight result and remove old private cache", async () => {
    await render();
    client.setQueryData([["warehouseOverview", "recent"], { input: {} }], {
      rows: [row],
    });
    let delayed: any;
    h.recentFetch.mockImplementation(
      () =>
        new Promise(r => {
          delayed = r;
        })
    );
    h.actorId = 22;
    h.epoch++;
    await render();
    expect(host.textContent).not.toContain("SYN-1508-PRIVATE-A");
    expect(
      client
        .getQueryCache()
        .findAll()
        .filter(q => (q.queryKey[0] as any)[0] === "warehouseOverview")
    ).toHaveLength(0);
    delayed({ actorId: 11, warehouseId: 41, rows: [row], limit: 10 });
    await drain();
    expect(host.textContent).not.toContain("SYN-1508-PRIVATE-A");
    h.authError = true;
    await render();
    expect(host.textContent).toContain("請重新登入");
    expect(host.textContent).not.toContain("在庫包裹");
  });
  it("warehouse authority failure clears both previous sections", async () => {
    await render();
    h.warehouseFetch.mockRejectedValue(Error("DISABLED"));
    await click("更新倉庫總覽");
    expect(host.textContent).not.toContain("SYN-1508-PRIVATE-A");
    expect(host.textContent).toContain("舊資料已清除");
    expect(
      host.querySelectorAll('[role="alert"]').length
    ).toBeGreaterThanOrEqual(2);
  });
  it("zero/unknown capacity is not fake 100%; partial dimensions remain explicit and no progress role", async () => {
    await render(
      <div className="warehouse-overview">
        <WarehouseCapacityCard data={emptyInventory()} />
        <WarehouseRecentCard data={[]} />
      </div>
    );
    expect(host.textContent).toContain("目前沒有可確認的在庫包裹");
    expect(host.textContent).toContain("尚無完整尺寸量測");
    expect(host.querySelector('[role="progressbar"]')).toBeNull();
    expect(host.textContent).not.toContain("100%");
    await render(
      <div className="warehouse-overview">
        <WarehouseCapacityCard
          data={{
            ...emptyInventory(),
            packages: 2,
            originalBoxes: 3,
            measuredBoxes: 1,
            unmeasuredBoxes: 2,
            measuredCbm: "0.123456",
            packagesWithoutBoxes: 1,
          }}
        />
      </div>
    );
    expect(host.textContent).toContain("0.123456 m³（CBM）");
    expect(host.textContent).toContain("1 箱已量測；2 箱尺寸不完整");
    expect(host.textContent).toContain("部分已量測材積");
  });
});
