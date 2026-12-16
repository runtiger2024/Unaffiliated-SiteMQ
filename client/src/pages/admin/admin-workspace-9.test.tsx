import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => ({
  search: vi.fn(() => ({ data: undefined })),
  fetch: vi.fn(),
  cancel: vi.fn(),
  reset: vi.fn(),
  overview: vi.fn(),
}));
vi.mock("@/components/UiText", () => ({
  UiText: ({ fallback }: any) => fallback,
}));
vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: any) => <main>{children}</main>,
}));
vi.mock("@/components/brand/FeatureArtwork", () => ({
  FeatureHero: ({ title, description }: any) => (
    <header>
      <h1>{title}</h1>
      {description}
    </header>
  ),
  FeatureEmpty: ({ children }: any) => <aside>{children}</aside>,
}));
vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: 17 }, sessionScope: { epoch: 3 } }),
}));
vi.mock("@/components/warehouseOverview/WarehouseOverview", () => ({
  WarehouseOverview: (props: any) => {
    rpc.overview(props);
    return <aside>總覽內容</aside>;
  },
}));
vi.mock("@/components/warehouseOperations/completionTrpc", () => ({
  warehouseCompletionTrpc: {
    warehouseCompletion: {
      warehouses: {
        useQuery: () => ({ data: [{ id: 3, name: "台北倉", code: "TPE" }] }),
      },
      searchPackages: { useQuery: rpc.search },
    },
    useUtils: () => ({
      warehouseCompletion: {
        searchPackages: {
          fetch: rpc.fetch,
          cancel: rpc.cancel,
          reset: rpc.reset,
        },
        warehouses: { reset: rpc.reset },
      },
    }),
  },
}));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      warehouse: {
        shelfSearch: { fetch: rpc.fetch, cancel: rpc.cancel, reset: rpc.reset },
      },
    }),
  },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import WarehouseFind, {
  warehouseFindSections,
  warehouseFindSelectedPackage,
  warehouseFindVisibleData,
} from "./WarehouseFind";
import {
  AdminRecordShell,
  AdminWorkSections,
} from "@/components/admin/AdminWorkspaces";

const parcel = {
  id: 42,
  trackingNumber: "TRACK-42",
  status: "RECEIVED",
  productName: "測試衣物",
  quantity: 2,
  shelfLocation: "A區-03",
  billingCategory: null,
  modelNumber: "MODEL-1",
  spec: "藍色",
  warehouseRemark: "人工核對",
  note: "勿壓",
  productUrl: "https://example.com/product",
  createdAt: "2026-12-10T02:00:00Z",
  updatedAt: "2026-12-11T02:00:00Z",
  userId: 11,
  userName: "王小明",
  userEmail: "test@example.com",
  userMemberNo: "RP000011",
  userPhone: "0900000000",
  shipmentId: 7,
  shipmentNo: "SHIP-7",
  boxes: [
    {
      id: 1,
      boxNumber: 1,
      weight: 1.2,
      length: 20,
      width: 10,
      height: 5,
      cbm: 0.001,
      remark: "原箱",
    },
  ],
  warehouseImages: ["https://example.com/warehouse.jpg"],
  productImages: ["https://example.com/product.jpg"],
};
const sections = (pkg = parcel) => warehouseFindSections(pkg as any, "台北倉");
const markup = (active: string, pkg = parcel) =>
  renderToStaticMarkup(
    <AdminWorkSections
      active={active}
      label="包裹明細內容"
      sections={sections(pkg)}
    />
  );
const panels = (html: string) =>
  [
    ...html.matchAll(
      /<section\b([^>]*data-admin-work-panel="([^"]+)"[^>]*)>([\s\S]*?)<\/section>/g
    ),
  ].map(m => ({ attributes: m[1], id: m[2], html: m[3] }));

describe("第 9 單元倉庫查件", () => {
  it("初始畫面真 React 呈現搜尋、作業倉與工作選擇，不自動查詢或載入總覽", () => {
    rpc.fetch.mockClear();
    rpc.overview.mockClear();
    rpc.search.mockClear();
    const html = renderToStaticMarkup(<WarehouseFind />);
    expect(html).toContain("作業倉：台北倉");
    expect(html).toContain('aria-label="會員編號、姓名或物流單號"');
    expect(html).toContain('aria-label="貨架篩選"');
    expect(html).toContain("搜尋包裹");
    expect(html).toContain("倉庫總覽");
    expect(html).not.toContain("總覽內容");
    expect(html).not.toContain("data-admin-record");
    expect(rpc.fetch).not.toHaveBeenCalled();
    expect(rpc.overview).not.toHaveBeenCalled();
    expect(rpc.search).toHaveBeenCalledWith(
      { warehouseId: 3, keyword: "", field: "all", page: 1, limit: 20 },
      { enabled: false, retry: false, staleTime: 0 }
    );
  });

  it("四種明細各只顯示選中內容，未選內容保持掛載並 hidden / inert", () => {
    for (const active of ["basic", "shelf", "boxes", "photos"]) {
      const result = panels(markup(active));
      expect(result.map(p => p.id)).toEqual([
        "basic",
        "shelf",
        "boxes",
        "photos",
      ]);
      for (const p of result) {
        expect(p.attributes.includes('hidden=""')).toBe(p.id !== active);
        expect(p.attributes.includes('inert=""')).toBe(p.id !== active);
      }
    }
    const result = panels(markup("basic"));
    expect(result[0].html).toContain("RP000011");
    expect(result[0].html).toContain("SHIP-7");
    expect(result[0].html).not.toContain("A區-03");
    expect(result[1].html).toContain("A區-03");
    expect(result[1].html).toContain("台北倉");
    expect(result[2].html).toContain("每箱實測");
    expect(result[2].html).toContain("1.20");
    expect(result[3].html).toContain("warehouse.jpg");
    expect(result[3].html).toContain("product.jpg");
    expect(result[3].html).toContain("入庫照片");
  });

  it("無分箱或照片、有待認領資料時保留明確空狀態，不創造修改入口", () => {
    const html = markup("boxes", {
      ...parcel,
      userId: 0,
      boxes: [],
      warehouseImages: [],
      productImages: [],
    });
    expect(html).toContain("此包裹尚無分箱資料。");
    expect(html).toContain("此包裹尚無入庫照片或商品照片");
    expect(html).toContain("此包裹尚未完成會員認領");
    expect(html).not.toContain("確認入庫");
    expect(html).not.toContain("更正歸戶");
  });

  it("整頁摘要與返回具名，純閱讀不增加未保存或结果待確認警示", () => {
    const onBack = vi.fn();
    const html = renderToStaticMarkup(
      <AdminRecordShell
        title="包裹明細 · TRACK-42"
        summary="台北倉 · RP000011 · 已入庫 · 1 箱"
        backLabel="返回查件結果"
        onBack={onBack}
      >
        <AdminWorkSections sections={sections()} />
      </AdminRecordShell>
    );
    expect(html).toContain("data-admin-record");
    expect(html).toContain("返回查件結果");
    expect(html).toContain("台北倉 · RP000011");
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain("尚有未儲存");
    expect(html).not.toContain("操作尚未完成");
    expect(onBack).not.toHaveBeenCalled();
  });

  it("票據、作業倉或授權狀態變動即隔離舊結果，不接受跨倉回應", () => {
    const ticket = {},
      otherTicket = {};
    const data = { warehouse: { id: 3 }, data: [parcel], page: 2, total: 21 };
    const result = { ticket, data };
    expect(warehouseFindVisibleData(result, ticket, 3)).toBe(data);
    expect(warehouseFindVisibleData(result, otherTicket, 3)).toBeUndefined();
    expect(warehouseFindVisibleData(result, ticket, 8)).toBeUndefined();
    expect(warehouseFindVisibleData(result, ticket, 0)).toBeUndefined();
    expect(warehouseFindVisibleData(null, ticket, 3)).toBeUndefined();
  });

  it("僅當頁明確選件可顯示，返回不改原結果物件及頁次", () => {
    const data = { warehouse: { id: 3 }, data: [parcel], page: 2, total: 21 };
    const before = JSON.stringify(data);
    expect(warehouseFindSelectedPackage(data, null, 0)).toBeNull();
    expect(warehouseFindSelectedPackage(data, null, 42)).toBe(parcel);
    expect(warehouseFindSelectedPackage(data, null, 43)).toBeNull();
    expect(
      warehouseFindSelectedPackage(data, Error("查詢失敗"), 42)
    ).toBeNull();
    expect(warehouseFindSelectedPackage(undefined, null, 42)).toBeNull();
    expect(warehouseFindSelectedPackage(data, null, 0)).toBeNull();
    expect(JSON.stringify(data)).toBe(before);
    expect(data.page).toBe(2);
  });

  it("本頁語法完整且仍只查詢：無 mutation、相機、搬移 DOM、Dialog 或業務 writer", () => {
    const source = readFileSync(
      new URL("./WarehouseFind.tsx", import.meta.url),
      "utf8"
    );
    const syntax = ts.transpileModule(source, {
      fileName: "WarehouseFind.tsx",
      reportDiagnostics: true,
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX },
    });
    expect(syntax.diagnostics).toEqual([]);
    expect(source).not.toMatch(
      /useMutation|\.mutate(?:Async)?\(|getUserMedia|appendChild|createPortal|DialogContent/
    );
    expect(source).toContain(
      "key={`${auth.user.id}:${auth.sessionScope.epoch}`}"
    );
    expect(source).toMatch(
      /sequence === request\.current\s*&&\s*current\.current\.ticket === ticket/
    );
    expect(source).toContain('aria-label="本倉查件結果"');
    expect(source).toMatch(
      /onBack=\{\(\) => \{\s*setPickedId\(0\);\s*inputRef\.current\?\.focus\(\);\s*\}\}/
    );
    expect(source).toMatch(
      /onSelect=\{id => \{\s*setWork\(id\);\s*if \(id === "overview"\) setOverviewRequested\(true\);\s*\}\}/
    );
  });
});
