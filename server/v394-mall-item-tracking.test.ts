import React, { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { MallOrderItem } from "../drizzle/schema";
import type { MallFulfillmentGroupDTO, MallOrderItemDTO } from "../shared/mall";

const guards = vi.hoisted(() => ({
  getDb: vi.fn(() => { throw new Error("本測試禁止存取 DB"); }),
  withTransaction: vi.fn(() => { throw new Error("本測試禁止存取 DB"); }),
}));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => guards);
vi.mock("@/lib/trpc", () => ({
  trpc: { mall: { acceptExtraCharge: { useMutation: () => ({ isPending: false }) } } },
}));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: () => null }));
vi.mock("../client/src/pages/admin/v394/OrderDetail", () => ({ OrderDetail: () => null }));
vi.mock("@/components/ImageUpload", () => ({ ImageUpload: () => null }));
vi.mock("../client/src/pages/mall/components", () => ({
  panelClass: "panel",
  Photo: () => null,
  Notice: ({ children }: { children?: ReactNode }) => createElement("p", null, children),
  ErrorState: () => null,
  FeeNotice: () => null,
  Loading: () => null,
  MallAccountGate: () => null,
  MallShell: () => null,
}));
vi.stubGlobal("React", React);

import { itemDTO } from "./services/mallQueries";
import { FulfillmentGroup } from "../client/src/pages/mall/OrderDetail";
import { OrderItemTrackingDetails } from "../client/src/pages/admin/AdminMallOrders";

const timestamp = "2026-11-01T01:00:00.000Z";
const warehouse = { id: 5, code: "TEST", name: "測試倉", recipient: "倉庫收件人", phone: "TEST", postalCode: "", address: "測試地址", isDefault: true };
const recipient = { name: "測試收件人", phone: "TEST", address: "測試地址" };
const invoice = { type: "PERSONAL" as const, taxId: "", invoiceTitle: "", email: "" };
function rawItem(id = 1): MallOrderItem {
  return {
    id, orderId: 10, groupId: 14, productId: 7, skuId: 8, quantity: 1,
    deliveryMode: "WAREHOUSE", saleMode: "IN_STOCK", warehouseId: 5,
    leadTimeDays: null, batchKey: "", unitPrice: "10.25", lineTotal: "10.25",
    snapshot: {
      productName: `品項${id}`, skuCode: `SKU-${id}`, color: "", size: "", style: "",
      imageUrl: null, warehousePrice: "10.25", directPrice: "20.50", unitPrice: "10.25",
      currency: "TWD", warehouse, recipient, invoice,
    },
    reservationReleasedAt: null, fulfilledAt: new Date(timestamp), receivedBackAt: null,
    restockedAt: null, packageId: null, trackingNumber: null, carrier: null,
    createdAt: new Date(timestamp), updatedAt: new Date(timestamp),
  };
}
function group(items: MallOrderItemDTO[]): MallFulfillmentGroupDTO {
  return {
    id: 14, orderId: 10, deliveryMode: "WAREHOUSE", warehouseId: 5, saleMode: "IN_STOCK",
    batchKey: "", warehouseSnapshot: warehouse, recipientSnapshot: recipient,
    status: "PARTIALLY_FULFILLED", extraChargeStatus: "NOT_REQUIRED", quoteRevision: 0,
    trackingNumber: "GROUP-LAST-ONLY", carrier: "GROUP-CARRIER-ONLY",
    fulfilledAt: timestamp, completedAt: null, items, quotes: [],
  };
}
function splitItems(): MallOrderItemDTO[] {
  const legacy = itemDTO(rawItem(3));
  delete legacy.trackingNumber;
  delete legacy.carrier;
  return [
    itemDTO({ ...rawItem(1), trackingNumber: "BATCH-A-001", carrier: "承運商甲" }),
    itemDTO({ ...rawItem(2), trackingNumber: "BATCH-B-002", carrier: "承運商乙" }),
    legacy,
    itemDTO({ ...rawItem(4), fulfilledAt: null }),
    itemDTO({ ...rawItem(5), trackingNumber: "NUMBER-ONLY-005" }),
    itemDTO({ ...rawItem(6), carrier: "僅提供物流商" }),
  ];
}
function checkItemSections(html: string) {
  const texts = html.split(/品項[1-6]/).slice(1);
  expect(texts).toHaveLength(6);
  expect(texts[0]).toContain("物流商：承運商甲");
  expect(texts[0]).toContain("物流單號：BATCH-A-001");
  expect(texts[0]).not.toContain("BATCH-B-002");
  expect(texts[1]).toContain("物流商：承運商乙");
  expect(texts[1]).toContain("物流單號：BATCH-B-002");
  for (const index of [2, 3]) {
    expect(texts[index]).toContain("物流商：未提供");
    expect(texts[index]).toContain("物流單號：未提供");
  }
  expect(texts[4]).toContain("物流商：未提供");
  expect(texts[4]).toContain("物流單號：NUMBER-ONLY-005");
  expect(texts[5]).toContain("物流商：僅提供物流商");
  expect(texts[5]).toContain("物流單號：未提供");
  for (const section of texts) {
    expect(section).not.toContain("GROUP-LAST-ONLY");
    expect(section).not.toContain("GROUP-CARRIER-ONLY");
  }
}

describe("V394 itemDTO 分批物流回傳", () => {
  it("直接呼叫真實 mapper 保留各品項原始單號、物流商與 ISO 時間", () => {
    const a = itemDTO({ ...rawItem(1), trackingNumber: "A-001", carrier: "甲" });
    const b = itemDTO({ ...rawItem(2), trackingNumber: "B-002", carrier: "乙" });
    expect(a).toMatchObject({ id: 1, trackingNumber: "A-001", carrier: "甲", fulfilledAt: timestamp });
    expect(b).toMatchObject({ id: 2, trackingNumber: "B-002", carrier: "乙", fulfilledAt: timestamp });
    expect(JSON.parse(JSON.stringify([a, b])).map((item: MallOrderItemDTO) => item.trackingNumber)).toEqual(["A-001", "B-002"]);
  });
  it("歷史 null 與缺欄位維持未知，不推導物流", () => {
    expect(itemDTO(rawItem())).toMatchObject({ trackingNumber: null, carrier: null });
    const legacy = rawItem();
    Reflect.deleteProperty(legacy, "trackingNumber");
    Reflect.deleteProperty(legacy, "carrier");
    expect(itemDTO(legacy)).toMatchObject({ trackingNumber: null, carrier: null });
    expect(guards.getDb).not.toHaveBeenCalled();
    expect(guards.withTransaction).not.toHaveBeenCalled();
  });
});
describe("V394 實際 UI 的逐件物流 SSR", () => {
  it("網站保留 group 總覽但逐件只顯示自己的物流，null/legacy/單邊欄位不猜測", () => {
    const html = renderToStaticMarkup(createElement(FulfillmentGroup, {
      group: group(splitItems()), orderOpen: true, refresh: async () => {},
    }));
    expect(html.match(/GROUP-LAST-ONLY/g)).toHaveLength(1);
    expect(html.match(/GROUP-CARRIER-ONLY/g)).toHaveLength(1);
    checkItemSections(html);
  });
  it("管理端詳情實際 mapping 顯示逐件物流並且接上詳情分支", () => {
    const html = renderToStaticMarkup(createElement(OrderItemTrackingDetails, { groups: [group(splitItems())] }));
    expect(html).toContain("逐件物流細節");
    checkItemSections(html);
    const source = readFileSync(new URL("../client/src/pages/admin/AdminMallOrders.tsx", import.meta.url), "utf8");
    expect(source).toContain("<OrderItemTrackingDetails groups={detailTracking.data.groups} />");
    expect(source).toContain("<OrderDetail");
    const existingGroup = readFileSync(new URL("../client/src/pages/admin/v394/FulfillmentGroup.tsx", import.meta.url), "utf8");
    expect(existingGroup).toContain("最近配送追蹤：");
  });
});
