import { describe, expect, it } from "vitest";
import { selectAppPackageUpdateInput } from "./services/appPackageUpdateInput";

describe("App package PATCH input adapter", () => {
  it("只轉交客戶端實際送出的已入庫補件欄位，不合成 undefined 欄位", () => {
    const input = selectAppPackageUpdateInput({
      productUrl: "https://shop.example.test/item/42",
      productImages: ["https://cdn.example.test/product-42.jpg"],
    });

    expect(input).toEqual({
      productUrl: "https://shop.example.test/item/42",
      productImages: ["https://cdn.example.test/product-42.jpg"],
    });
    expect(Object.keys(input)).toEqual(["productUrl", "productImages"]);
  });

  it("保留 package router 對已入庫資料的嚴格欄位防護所需的實際修改欄位", () => {
    expect(selectAppPackageUpdateInput({
      productImages: ["https://cdn.example.test/product-42.jpg"],
      productName: "不應允許修改的商品名稱",
    })).toEqual({
      productName: "不應允許修改的商品名稱",
      productImages: ["https://cdn.example.test/product-42.jpg"],
    });
  });

  it("排除未知欄位與明確 undefined，避免 REST adapter 擴大更新面", () => {
    expect(selectAppPackageUpdateInput({
      productImages: ["https://cdn.example.test/product-42.jpg"],
      trackingNumber: undefined,
      warehouseRemark: "不允許從 App 修改",
      shipmentId: 999,
    })).toEqual({ productImages: ["https://cdn.example.test/product-42.jpg"] });
  });

  it("保留 null 讓下游 schema 明確拒絕無效欄位，而不是靜默視為未修改", () => {
    expect(selectAppPackageUpdateInput({ productUrl: null })).toEqual({ productUrl: null });
  });
});
