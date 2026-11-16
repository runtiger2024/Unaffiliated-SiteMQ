import { beforeEach, describe, expect, it, vi } from "vitest";
import React, { type ReactElement, type ReactNode } from "react";
import type { MallAdminProductDTO } from "../shared/mall";
import type { WarehouseDTO } from "../shared/warehouse";

const hooks = vi.hoisted(() => ({
  values: [] as unknown[],
  cursor: 0,
  error: vi.fn(),
}));
// Deterministic state-hook harness executes the production component and its
// real Field/Choice/Button/form callbacks. No DOM/browser/provider/network.
vi.mock("react", async original => {
  const actual = await original<typeof import("react")>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      const index = hooks.cursor++;
      if (index >= hooks.values.length)
        hooks.values.push(typeof initial === "function" ? initial() : initial);
      return [
        hooks.values[index],
        (next: unknown) => {
          hooks.values[index] =
            typeof next === "function" ? next(hooks.values[index]) : next;
        },
      ];
    },
  };
});
vi.mock("sonner", () => ({ toast: { error: hooks.error } }));
vi.mock(
  "/home/ubuntu/piggy-code-review/client/src/components/ImageUpload.tsx",
  () => ({
    ImageUpload: () => {
      throw new Error("STOCK_IMAGE_UPLOAD_PROVIDER_FORBIDDEN");
    },
  })
);
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => ({
  getDb: () => {
    throw new Error("STOCK_EDITOR_DB_FORBIDDEN");
  },
  withTransaction: () => {
    throw new Error("STOCK_EDITOR_DB_FORBIDDEN");
  },
}));
import { ProductEditor } from "../client/src/pages/admin/v394/ProductEditor";
import { Field, Choice } from "../client/src/pages/admin/v394/ui";

const iso = "2026-01-01T00:00:00.000Z";
const warehouse: WarehouseDTO = {
  id: 1,
  code: "TEST_STOCK",
  name: "測試倉",
  recipient: "測試收件人",
  phone: "TEST_PHONE",
  postalCode: "",
  address: "測試地址",
  isActive: true,
  isDefault: true,
  revision: 1,
  createdAt: iso,
  updatedAt: iso,
};
const product = (): MallAdminProductDTO => ({
  id: 1,
  name: "測試商品",
  description: "測試",
  imageUrls: ["https://assets.example.test/stock.png"],
  warehouseId: 1,
  warehouse,
  isActive: true,
  sortOrder: 0,
  revision: 7,
  createdAt: iso,
  updatedAt: iso,
  skus: [
    {
      id: 1,
      productId: 1,
      skuCode: "STOCK_TEST",
      color: "藍",
      size: "",
      style: "標準",
      imageUrl: null,
      warehousePrice: "100.25",
      directPrice: "200.50",
      saleMode: "IN_STOCK",
      availableQuantity: 8,
      leadTimeDays: null,
      batchKey: "",
      isActive: true,
      stockOnHand: 10,
      stockReserved: 2,
      preorderLimit: null,
      preorderReserved: 0,
      revision: 11,
    },
  ],
});
type Props = {
  children?: ReactNode;
  label?: string;
  onChange?: (value: string) => void;
  onClick?: () => void;
  onSubmit?: (event: { preventDefault: () => void }) => void;
};
function elements(root: ReactNode): ReactElement<Props>[] {
  const result: ReactElement<Props>[] = [];
  React.Children.forEach(root, node => {
    if (React.isValidElement<Props>(node)) {
      result.push(node);
      result.push(...elements(node.props.children));
    }
  });
  return result;
}
function text(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (React.isValidElement<Props>(node)) return text(node.props.children);
  if (Array.isArray(node)) return node.map(text).join("");
  return "";
}
const draw = (props: Parameters<typeof ProductEditor>[0]) => {
  hooks.cursor = 0;
  return ProductEditor(props);
};
function change(tree: ReactElement, label: string, value: string, index = 0) {
  const node = elements(tree).filter(
    node =>
      (node.type === Field || node.type === Choice) &&
      node.props.label === label
  )[index];
  if (!node?.props.onChange) throw new Error(`STOCK_MISSING_FIELD:${label}`);
  node.props.onChange(value);
}
function click(tree: ReactElement, label: string) {
  const node = elements(tree).find(
    node => node.props.onClick && text(node.props.children).includes(label)
  );
  if (!node?.props.onClick) throw new Error(`STOCK_MISSING_BUTTON:${label}`);
  node.props.onClick();
}
function submit(tree: ReactElement) {
  const form = elements(tree).find(node => node.type === "form");
  if (!form?.props.onSubmit) throw new Error("STOCK_MISSING_FORM");
  form.props.onSubmit({ preventDefault: vi.fn() });
}
beforeEach(() => {
  vi.clearAllMocks();
  hooks.values = [];
  hooks.cursor = 0;
  vi.stubGlobal("React", React);
});

describe("V394 stock: production ProductEditor callback workflow", () => {
  it("editing preserves loaded SKU and product revisions, never adopts refetched revision with stale stock", () => {
    const initial = product(),
      onSave = vi.fn();
    const props = {
      product: initial,
      warehouses: [warehouse],
      busy: false,
      onSave,
      onCancel: vi.fn(),
    };
    change(draw(props), "商品名稱", "測試改名");
    const refreshed = product();
    refreshed.revision = 8;
    refreshed.skus[0].revision = 12;
    refreshed.skus[0].stockOnHand = 8;
    submit(draw({ ...props, product: refreshed }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "測試改名",
        expectedRevision: 7,
        skus: [
          expect.objectContaining({
            id: 1,
            expectedRevision: 11,
            stockOnHand: 10,
          }),
        ],
      })
    );
    expect(hooks.error).not.toHaveBeenCalled();
  });
  it("new SKU added through actual button and fields has no expectedRevision", () => {
    const onSave = vi.fn(),
      props = {
        product: product(),
        warehouses: [warehouse],
        busy: false,
        onSave,
        onCancel: vi.fn(),
      };
    click(draw(props), "新增規格組合");
    change(draw(props), "SKU 編號", "STOCK_NEW", 1);
    change(draw(props), "顏色", "紅", 1);
    change(draw(props), "送倉價（TWD）", "100.25", 1);
    change(draw(props), "直送台灣價（TWD）", "200.50", 1);
    change(draw(props), "實體庫存", "4", 1);
    submit(draw(props));
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    expect(saved.skus[0].expectedRevision).toBe(11);
    expect(saved.skus[1]).toMatchObject({
      skuCode: "STOCK_NEW",
      stockOnHand: 4,
    });
    expect(saved.skus[1]).not.toHaveProperty("id");
    expect(saved.skus[1]).not.toHaveProperty("expectedRevision");
  });
  it("missing legacy DTO SKU revision refuses save rather than filling current/default revision", () => {
    const legacy = product();
    delete (legacy.skus[0] as Partial<(typeof legacy.skus)[0]>).revision;
    const onSave = vi.fn();
    submit(
      draw({
        product: legacy,
        warehouses: [warehouse],
        busy: false,
        onSave,
        onCancel: vi.fn(),
      })
    );
    expect(onSave).not.toHaveBeenCalled();
    expect(hooks.error).toHaveBeenCalledWith("請重新讀取商品規格後再儲存");
  });
  it("actual mode-change workflow cannot discard an existing reservation", () => {
    const onSave = vi.fn(),
      props = {
        product: product(),
        warehouses: [warehouse],
        busy: false,
        onSave,
        onCancel: vi.fn(),
      };
    change(draw(props), "銷售方式", "PREORDER");
    change(draw(props), "預購可售上限", "20");
    change(draw(props), "預購交期（天）", "7");
    submit(draw(props));
    expect(onSave).not.toHaveBeenCalled();
    expect(hooks.error).toHaveBeenCalledWith(
      "庫存／預購上限不可低於已預留數量"
    );
  });
  it("cancel then remount adopts current SKU revision and current stock", () => {
    const onCancel = vi.fn(),
      onSave = vi.fn();
    const props = {
      product: product(),
      warehouses: [warehouse],
      busy: false,
      onSave,
      onCancel,
    };
    click(draw(props), "取消編輯");
    expect(onCancel).toHaveBeenCalledTimes(1);
    hooks.values = []; // parent closes/unmounts editor; next open is a fresh mount
    const refreshed = product();
    refreshed.skus[0].revision = 12;
    refreshed.skus[0].stockOnHand = 8;
    submit(draw({ ...props, product: refreshed }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        skus: [
          expect.objectContaining({ expectedRevision: 12, stockOnHand: 8 }),
        ],
      })
    );
  });
});
