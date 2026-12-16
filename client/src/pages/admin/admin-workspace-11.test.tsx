import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MallAdminProductDTO, MallAdminSkuDTO } from "@shared/mall";
import type { WarehouseDTO } from "@shared/warehouse";
import { ProductEditor } from "./v394/ProductEditor";
import { AdminMallProductsContent } from "./AdminMallProducts";
import { ProductTable, ProductBulkPreview } from "./v397/productTable";
import {
  ProductCostForm,
  ProductPromotionForm,
} from "./v397/productSpecialForms";
import { CommerceSettings } from "./v394/CommerceSettings";
import { buildProduct, productDraft } from "./v394/helpers";
import {
  buildBulk,
  buildCost,
  buildPromotion,
  costDraft,
  productBulkPatch,
  skuBulkPatch,
  skuInlineDraft,
} from "./v397/productHelpers";
import {
  workspace11Changed,
  workspace11Combined,
} from "@/components/admin/workspace-11-state";
import { Workspace11SkuWork } from "@/components/admin/workspace-11-sku-work";
import type { MallBulkPreviewDTO } from "@shared/mallV397Bulk";
import type { MallSkuCostDTO } from "@shared/mallV397Costs";

const api = vi.hoisted(() => ({
  calls: [] as string[],
  mutation: vi.fn(),
  canCosts: false,
  product: null as any,
}));
vi.mock("@/components/UiText", () => ({
  UiText: ({ fallback }: any) => <>{fallback}</>,
}));
vi.mock("@/components/ImageUpload", () => ({
  ImageUpload: ({ label }: any) => <div data-image-upload>{label}</div>,
}));
vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: any) => <main>{children}</main>,
}));
vi.mock("@shared/permissions", () => ({ hasPermission: () => api.canCosts }));
vi.mock("@/lib/trpc", () => {
  const result = (data: any) => ({
    data,
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  });
  const endpoint = (name: string, get: () => any = () => undefined) => ({
    useQuery: () => {
      api.calls.push(name);
      return result(get());
    },
    useMutation: () => ({
      mutate: api.mutation,
      mutateAsync: api.mutation,
      isPending: false,
      error: null,
      reset: vi.fn(),
    }),
  });
  return {
    trpc: {
      useUtils: () => ({
        mallAdmin: {
          products: { invalidate: vi.fn() },
          settings: { invalidate: vi.fn() },
        },
        mall: { invalidate: vi.fn(), config: { invalidate: vi.fn() } },
      }),
      mallAdmin: {
        products: endpoint("products", () => ({
          items: [api.product],
          total: 1,
          hasMore: false,
        })),
        settings: endpoint("settings", () => ({
          enabled: true,
          paymentWindowHours: null,
          notices: [],
          revision: 3,
        })),
        saveProduct: endpoint("saveProduct"),
        setProductActive: endpoint("setProductActive"),
        saveSettings: endpoint("saveSettings"),
        cost: endpoint("cost"),
        saveCost: endpoint("saveCost"),
        promotions: endpoint("promotions", () => []),
        savePromotion: endpoint("savePromotion"),
        previewBulk: endpoint("previewBulk"),
        bulkUpdate: endpoint("bulkUpdate"),
      },
      warehouses: { adminList: endpoint("warehouses", () => [warehouse]) },
      adminRoles: { myPermissions: endpoint("permissions", () => ({})) },
    },
  };
});
const warehouse: WarehouseDTO = {
  id: 4,
  name: "測試倉",
  code: "T4",
  isActive: true,
  recipient: "測試收件人",
  phone: "0000000000",
  postalCode: "",
  address: "測試地址",
  isDefault: false,
  revision: 1,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
};
const sku: MallAdminSkuDTO = {
  id: 51,
  productId: 10,
  skuCode: "SKU-51",
  color: "藍",
  size: "大",
  style: "",
  imageUrl: null,
  warehousePrice: "120.00",
  directPrice: "150.00",
  saleMode: "IN_STOCK",
  availableQuantity: 8,
  stockOnHand: 10,
  stockReserved: 2,
  preorderLimit: null,
  preorderReserved: 0,
  leadTimeDays: null,
  batchKey: "",
  isActive: true,
  revision: 7,
};
const product: MallAdminProductDTO = {
  id: 10,
  name: "測試商品",
  description: "純文字",
  imageUrls: ["https://example.com/image.png"],
  warehouseId: 4,
  warehouse,
  isActive: false,
  sortOrder: 1,
  skus: [sku],
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  revision: 9,
};
const cost = {
  skuId: 51,
  revision: 2,
  productCostCny: null,
  chinaFreightCny: null,
  reinforcementCny: null,
  taiwanFreightTwd: null,
  exchangeRate: null,
  rateSource: null,
  rateAsOf: null,
} as MallSkuCostDTO;
const noop = vi.fn();
const renderEditor = (extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    <ProductEditor
      product={product}
      warehouses={[warehouse]}
      busy={false}
      onSave={noop}
      onCancel={noop}
      {...extra}
    />
  );
beforeEach(() => {
  api.calls.length = 0;
  api.mutation.mockReset();
  api.canCosts = false;
  api.product = product;
  noop.mockReset();
});

describe("商城商品工作區11", () => {
  it("第一畫面商品清單、營業設定維持掛載但hidden/inert；讀取不送出", () => {
    const html = renderToStaticMarkup(<AdminMallProductsContent />);
    expect(html).toContain('aria-label="商城工作"');
    expect(html).toMatch(
      /<section[^>]*hidden=""[^>]*inert=""[^>]*data-admin-work-panel="settings"/
    );
    expect(html).toContain("搜尋商品");
    expect(html).not.toContain("列內編輯與全批調整");
    expect(api.mutation).not.toHaveBeenCalled();
  });
  it("商品是真整頁摘要，商品資料和規格各有表單，其他內容hidden/inert", () => {
    const html = renderEditor();
    expect(html).toContain("data-admin-record");
    expect(html).toContain("商品 #10");
    expect(html).toContain("返回清單");
    expect(html).toMatch(
      /<section[^>]*hidden=""[^>]*inert=""[^>]*data-admin-work-panel="skus"/
    );
    expect(html.match(/<form /g)).toHaveLength(2);
    expect(html).toContain('form="');
    expect(html).toContain("儲存商品與規格");
    expect(noop).not.toHaveBeenCalled();
  });
  it("無獨立成本權限不提供成本工作、不讀成本", () => {
    const html = renderEditor();
    expect(html).not.toContain('data-admin-work-panel="cost"');
    expect(api.calls).not.toContain("cost");
  });
  it("有成本權限才有入口，選活動或成本工作不會自動送出或無選件查詢", () => {
    const html = renderEditor({ canCosts: true, initialWork: "cost" });
    expect(html).toContain('data-admin-work-panel="cost"');
    expect(html).toContain("選擇成本規格");
    expect(api.calls).not.toContain("cost");
    expect(api.calls).not.toContain("promotions");
    expect(api.mutation).not.toHaveBeenCalled();
  });
  it("新商品／新規格未有ID無假活動成本入口", () => {
    const html = renderToStaticMarkup(
      <Workspace11SkuWork type="promotion" enabled onChanged={async () => {}} />
    );
    expect(html).toContain("新規格尚未取得編號，不提供設定入口");
    expect(api.calls).toEqual([]);
    expect(api.mutation).not.toHaveBeenCalled();
  });
  it("純讀不顯阻擋，保存中返回及工作切換停用", () => {
    expect(renderEditor()).not.toContain("操作尚未完成或結果待確認");
    const html = renderEditor({ busy: true });
    expect(html).toContain("操作尚未完成或結果待確認");
    expect(html).toMatch(/disabled=""[^>]*>返回清單/);
    expect(html).toContain("儲存中…");
  });
  it("營業設定獨立固定保存，付款期限未知不代填", () => {
    const html = renderToStaticMarkup(<CommerceSettings />);
    expect(html).toContain("儲存商城設定");
    expect(html).toContain('aria-label="開放商城瀏覽與新訂單"');
    expect(html).toContain("既有訂單不變");
    expect(api.mutation).not.toHaveBeenCalled();
  });
  it("商品保存維持商品與SKU雙revision，不混入活動或成本", () => {
    const payload = buildProduct(productDraft(product), [warehouse], product);
    expect(payload.expectedRevision).toBe(9);
    expect(payload.skus[0].expectedRevision).toBe(7);
    expect(payload.skus[0].stockOnHand).toBe(10);
    expect(payload).not.toHaveProperty("promotions");
    expect(payload).not.toHaveProperty("costs");
  });
  it("庫存不低於預留量、既有SKU不能移除、停用倉不可保存", () => {
    const draft = productDraft(product);
    draft.skus[0].stockOnHand = "1";
    expect(() => buildProduct(draft, [warehouse], product)).toThrow("預留");
    expect(() =>
      buildProduct({ ...productDraft(product), skus: [] }, [warehouse], product)
    ).toThrow();
    expect(() =>
      buildProduct(
        productDraft(product),
        [{ ...warehouse, isActive: false }],
        product
      )
    ).toThrow("啟用中的倉庫");
  });
  it("批改原值和雙版號、差額與requestKey沿原資料", () => {
    const row = skuBulkPatch(product, sku, {
      ...skuInlineDraft(sku),
      stockDelta: "-2",
    });
    const payload = buildBulk({
      requestKey: "unit11_request_key_001",
      reason: "測試核對",
      skus: [row],
      products: [
        productBulkPatch(product, { sortOrder: "3", isActive: false }),
      ],
    });
    expect(payload.skus[0]).toMatchObject({
      skuId: 51,
      expectedRevision: 7,
      expectedProductRevision: 9,
      stockDelta: -2,
    });
    expect(payload.requestKey).toBe("unit11_request_key_001");
    expect(payload.products[0].expectedRevision).toBe(9);
  });
  it("全批預覽保留全部商品及SKU變更與全部拒絕錯誤", () => {
    const preview = {
      skus: [
        {
          skuId: 51,
          productId: 10,
          before: { ...sku, productRevision: 9 },
          after: { ...sku, revision: 8, productRevision: 10 },
        },
      ],
      products: [
        {
          productId: 10,
          before: product,
          after: { ...product, revision: 10, sortOrder: 3 },
        },
      ],
      errors: [
        {
          entity: "SKU",
          id: 51,
          field: "stockOnHand",
          code: "CONFLICT",
          message: "庫存版本已更新",
        },
      ],
      canApply: false,
    } as unknown as MallBulkPreviewDTO;
    const html = renderToStaticMarkup(<ProductBulkPreview preview={preview} />);
    expect(html).toContain("SKU #51／商品 #10");
    expect(html).toContain("庫存版本已更新");
    expect(html).toContain("全批拒絕");
    expect(html).toContain("排序 1 → 3");
  });
  it("商品表格不選件不展開批改，活動成本只以明確動作選案", () => {
    const html = renderToStaticMarkup(
      <ProductTable
        products={[product]}
        busy={false}
        canCosts={false}
        edit={noop}
        onChanged={async () => {}}
      />
    );
    expect(html).not.toContain("批量庫存差額");
    expect(html).toContain("SKU-51 活動");
    expect(html).not.toContain("SKU-51 私有成本");
    expect(api.calls).not.toContain("cost");
    expect(api.mutation).not.toHaveBeenCalled();
  });
  it("活動台灣時間仍轉UTC，保留SKU版本與獨立payload", () => {
    const payload = buildPromotion(sku, {
      deliveryMode: "WAREHOUSE",
      type: "DIRECT_PRICE",
      value: "100.00",
      startsAt: "2026-12-17T09:00",
      endsAt: "2026-12-18T09:00",
      isEnabled: true,
      reason: "測試活動",
    });
    expect(payload.startsAt).toBe("2026-12-17T01:00:00.000Z");
    expect(payload.endsAt).toBe("2026-12-18T01:00:00.000Z");
    expect(payload.expectedSkuRevision).toBe(7);
    expect(payload).not.toHaveProperty("stockOnHand");
  });
  it("私有成本空白仍NULL、零仍明確0且保留成本與SKU版號", () => {
    const payload = buildCost(sku, cost, {
      ...costDraft(cost),
      productCostCny: "0",
      reason: "測試成本",
    });
    expect(payload.productCostCny).toBe("0.0000");
    expect(payload.chinaFreightCny).toBeNull();
    expect(payload.exchangeRate).toBeNull();
    expect(payload.expectedRevision).toBe(2);
    expect(payload.expectedSkuRevision).toBe(7);
  });
  it("成本與活動真表單保留未知與台灣時間提示及各自保存", () => {
    const html = renderToStaticMarkup(
      <ProductCostForm
        sku={sku}
        original={cost}
        busy={false}
        onSave={async () => {}}
      />
    );
    expect(html).toContain("估算不完整（NULL）");
    expect(html).toContain("儲存私有成本");
    const promotion = renderToStaticMarkup(
      <ProductPromotionForm
        sku={sku}
        rows={[]}
        deliveryMode="WAREHOUSE"
        busy={false}
        onSave={async () => {}}
        onCancel={noop}
      />
    );
    expect(promotion).toContain("結束時間不含當刻");
    expect(promotion).toContain("儲存活動／啟停");
    expect(api.mutation).not.toHaveBeenCalled();
  });
  it("隱藏工作與多SKU草稿狀態匯總不丟dirty或blocked", () => {
    expect(workspace11Changed({ name: "原值" }, { name: "原值" })).toBe(false);
    expect(workspace11Changed({ name: "草稿" }, { name: "原值" })).toBe(true);
    expect(
      workspace11Combined({
        first: { dirty: true, blocked: false },
        hidden: { dirty: false, blocked: true },
      })
    ).toEqual({ dirty: true, blocked: true });
    expect(workspace11Combined({})).toEqual({ dirty: false, blocked: false });
  });
});
