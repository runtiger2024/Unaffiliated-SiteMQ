import { beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  dashboardCanReadWarehouse,
  dashboardPendingWork,
  dashboardRedirectPath,
} from "@/components/admin/workspace-1-dashboard";

const state = vi.hoisted(() => ({
  permissionQuery: vi.fn(),
  dashboardQuery: vi.fn(),
  refetchPermissions: vi.fn(),
  refetchDashboard: vi.fn(),
  navigate: vi.fn(),
  warehouseRender: vi.fn(),
  permissions: ["dashboard", "shipments", "wallet", "packages", "logs", "line_settings"] as string[],
  permissionLoading: false,
  permissionError: false,
  dashboardError: false,
  dashboardLoading: false,
  stats: {
    pendingShipments: 7,
    pendingDeposits: 3,
    todayActivity: 9,
    monthLinePushSent: 11,
    monthLinePushFailed: 2,
    totalUsers: 5,
    totalPackages: 13,
    totalShipments: 17,
    monthNewUsers: 1,
    monthNewPackages: 2,
    monthNewShipments: 3,
    lastMonthShipments: 2,
    monthRevenue: 100,
    lastMonthRevenue: 50,
    shipmentStatusDist: [],
    packageStatusDist: [],
    dailyShipments: [],
    dailyUsers: [],
  },
}));

vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("wouter", () => ({ useLocation: () => ["/admin", state.navigate] }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    adminRoles: { myPermissions: { useQuery: (...args: unknown[]) => {
      state.permissionQuery(...args);
      return { data: state.permissions, isLoading: state.permissionLoading, isError: state.permissionError, refetch: state.refetchPermissions };
    } } },
    admin: { dashboard: { useQuery: (...args: unknown[]) => {
      state.dashboardQuery(...args);
      return { data: state.stats, isLoading: state.dashboardLoading, isError: state.dashboardError, error: { message: "合成讀取失敗" }, refetch: state.refetchDashboard };
    } } },
  },
}));
vi.mock("@/components/warehouseOverview/WarehouseOverview", () => ({
  WarehouseOverview: (props: unknown) => {
    state.warehouseRender(props);
    return <div data-warehouse-fixture="true"><select aria-label="總覽作業倉庫" defaultValue="authorized"><option value="authorized">已授權倉庫</option></select></div>;
  },
}));
vi.mock("recharts", () => {
  const Container = ({ children }: { children?: React.ReactNode }) => <div data-chart-fixture="true">{children}</div>;
  const Chart = ({ children }: { children?: React.ReactNode }) => <svg>{children}</svg>;
  const Part = ({ children }: { children?: React.ReactNode }) => <g>{children}</g>;
  return Object.fromEntries(["AreaChart", "Area", "BarChart", "Bar", "PieChart", "Pie", "Cell", "LineChart", "Line", "XAxis", "YAxis", "CartesianGrid", "Tooltip", "ResponsiveContainer", "Legend"].map(name => [name, name === "ResponsiveContainer" ? Container : name.endsWith("Chart") ? Chart : Part]));
});

import AdminDashboard from "./AdminDashboard";
import { AdminWorkSections } from "@/components/admin/AdminWorkspaces";

function panelMarkup(html: string, id: string): string {
  const sectionTags = [...html.matchAll(/<section\b[^>]*>/g)];
  return sectionTags.find(match => match[0].includes(`data-admin-work-panel="${id}"`))?.[0] ?? "";
}

beforeEach(() => {
  vi.clearAllMocks();
  state.permissions = ["dashboard", "shipments", "wallet", "packages", "logs", "line_settings"];
  state.permissionLoading = false;
  state.permissionError = false;
  state.dashboardError = false;
  state.dashboardLoading = false;
});

describe("管理總覽待處理工作與角色規則", () => {
  it("待辦只用原統計欄位並直接連到授權原清單", () => {
    expect(dashboardPendingWork(state.stats, ["dashboard", "shipments", "wallet"])).toMatchObject([
      { id: "shipments", count: 7, path: "/admin/shipments" },
      { id: "transactions", count: 3, path: "/admin/wallet#history" },
    ]);
  });

  it("管理總覽權限本身不增加集運或錢包權限", () => {
    expect(dashboardPendingWork(state.stats, ["dashboard"])).toEqual([]);
    expect(dashboardPendingWork(state.stats, ["shipments"])).toHaveLength(1);
    expect(dashboardPendingWork(state.stats, ["wallet"])[0].id).toBe("transactions");
  });

  it("最高管理沿原hasPermission，缺少件數保留待確認而不是零", () => {
    expect(dashboardPendingWork({}, ["super_admin"]).map(work => work.count)).toEqual([null, null]);
    expect(dashboardPendingWork({ pendingShipments: 0 }, ["shipments"])[0].count).toBe(0);
  });

  it("保留原角色導向的permission陣列順序，不依新工作選項改路由", () => {
    expect(dashboardRedirectPath(["wallet", "warehouse_scan"])).toBe("/admin/wallet");
    expect(dashboardRedirectPath(["warehouse_scan", "wallet"])).toBe("/admin/warehouse-scan");
    expect(dashboardRedirectPath(["dashboard", "wallet"])).toBeUndefined();
    expect(dashboardRedirectPath(["super_admin"])).toBeUndefined();
    expect(dashboardRedirectPath(["roles"])).toBeUndefined();
  });

  it("倉庫總覽gate完全維持原四類，不將一般倉庫設定權限當讀取scope", () => {
    for (const permission of ["super_admin", "warehouse_scan", "warehouse_find", "packages"]) expect(dashboardCanReadWarehouse([permission])).toBe(true);
    for (const permission of ["dashboard", "warehouses", "shipments", "wallet"]) expect(dashboardCanReadWarehouse([permission])).toBe(false);
  });
});

describe("管理總覽真React呈現與查詢接線", () => {
  it("預設只顯待處理，圖表及倉庫保持掛載但hidden/inert", () => {
    const html = renderToStaticMarkup(<AdminDashboard />);
    expect(panelMarkup(html, "pending")).not.toContain("hidden");
    for (const id of ["analytics", "warehouse"]) {
      expect(panelMarkup(html, id)).toContain('hidden=""');
      expect(panelMarkup(html, id)).toContain('inert=""');
    }
    expect(html).toContain("近 30 天訂單趨勢");
    expect(html).toContain('data-warehouse-fixture="true"');
    expect(html).toContain("每週");
    expect(html).toContain('href="/admin/shipments"');
    expect(html).toContain("待審核集運單：7 筆");
    expect(html).toContain('href="/admin/wallet#history"');
    expect(state.dashboardQuery).toHaveBeenCalledWith(undefined, { enabled: true });
    expect(state.permissionQuery).toHaveBeenCalledTimes(1);
    expect(state.warehouseRender).toHaveBeenCalledWith({});
    expect(state.navigate).not.toHaveBeenCalled();
    expect(state.refetchDashboard).not.toHaveBeenCalled();
  });

  it("三種選中內容經真React渲染只顯當前工作，其他內容仍在DOM輸出", () => {
    const sections = [
      { id: "pending", label: "待處理工作", content: <input defaultValue="原草稿" /> },
      { id: "analytics", label: "營運圖表", content: <p>原圖表</p> },
      { id: "warehouse", label: "倉庫總覽", content: <select defaultValue="2"><option value="2">授權倉</option></select> },
    ];
    const onSelect = vi.fn();
    for (const active of ["pending", "analytics", "warehouse"]) {
      const html = renderToStaticMarkup(<AdminWorkSections sections={sections} active={active} onSelect={onSelect} />);
      for (const { id } of sections) {
        expect(panelMarkup(html, id).includes('hidden=""')).toBe(id !== active);
        expect(panelMarkup(html, id).includes('inert=""')).toBe(id !== active);
      }
      expect(html).toContain("原草稿");
      expect(html).toContain("原圖表");
      expect(html).toContain("授權倉");
    }
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("沒有倉權不掛載倉庫內容，沒有工作權限不顯示待辦連結", () => {
    state.permissions = ["dashboard"];
    const html = renderToStaticMarkup(<AdminDashboard />);
    expect(panelMarkup(html, "warehouse")).toBe("");
    expect(state.warehouseRender).not.toHaveBeenCalled();
    expect(html).not.toContain('href="/admin/shipments"');
    expect(html).not.toContain('href="/admin/wallet#history"');
    expect(html).toContain("目前沒有已授權的待處理清單");
  });

  it("紀錄連結依各自原權限，不將LINE成功紀錄引導重發", () => {
    let html = renderToStaticMarkup(<AdminDashboard />);
    expect(html).toContain('href="/admin/logs"');
    expect(html).toContain('href="/admin/line-settings#logs"');
    expect(html).not.toContain('href="/admin/line-broadcast"');
    expect(html).not.toContain("全部成功");
    state.permissions = ["dashboard", "shipments"];
    html = renderToStaticMarkup(<AdminDashboard />);
    expect(html).not.toContain('href="/admin/logs"');
    expect(html).not.toContain('href="/admin/line-settings#logs"');
  });

  it("角色未授權dashboard時不開統計query或渲染統計內容", () => {
    state.permissions = ["warehouse_scan"];
    const html = renderToStaticMarkup(<AdminDashboard />);
    expect(state.dashboardQuery).toHaveBeenCalledWith(undefined, { enabled: false });
    expect(html).toContain("正在前往已授權的管理工作");
    expect(html).not.toContain("近 30 天訂單趨勢");
    expect(state.warehouseRender).not.toHaveBeenCalled();
  });

  it("權限載入中與失敗不沿cache顯示舊數據，也不開統計query", () => {
    state.permissionLoading = true;
    let html = renderToStaticMarkup(<AdminDashboard />);
    expect(html).toContain("正在載入管理總覽");
    expect(state.dashboardQuery).toHaveBeenLastCalledWith(undefined, { enabled: false });
    state.permissionLoading = false;
    state.permissionError = true;
    html = renderToStaticMarkup(<AdminDashboard />);
    expect(html).toContain("目前無法確認管理權限");
    expect(html).not.toContain("待處理工作件數");
    expect(state.dashboardQuery).toHaveBeenLastCalledWith(undefined, { enabled: false });
    expect(state.refetchPermissions).not.toHaveBeenCalled();
  });

  it("資料失敗保留操作附近錯誤與人工重新載入，不渲染舊待辦", () => {
    state.dashboardError = true;
    const html = renderToStaticMarkup(<AdminDashboard />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("合成讀取失敗");
    expect(html).toContain("重新載入");
    expect(html).not.toContain("待處理工作件數");
    expect(state.refetchDashboard).not.toHaveBeenCalled();
  });
});
