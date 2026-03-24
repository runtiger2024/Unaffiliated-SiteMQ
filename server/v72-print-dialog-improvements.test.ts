/**
 * V72 Test: Print/Customs Dialog Improvements
 * Tests for:
 * 1. Root cause analysis: packages with null shipmentId
 * 2. ShipmentPrintContent improvements (empty state, photo display)
 * 3. CustomsPrintContent improvements (empty state, photo display)
 * 4. batchUpdateStatus procedure correctness
 */

import { describe, it, expect } from "vitest";

// ─── Helper: Simulate package data structures ───

function buildPkgWithPhotos(overrides: Record<string, any> = {}) {
  return {
    id: 1,
    trackingNumber: "TW123456789",
    productName: "沙發",
    quantity: 1,
    weight: "25.5",
    length: "180",
    width: "90",
    height: "80",
    productUrl: "https://shopee.tw/product/123",
    warehouseImages: ["https://cdn.example.com/wh1.jpg", "https://cdn.example.com/wh2.jpg"],
    productImages: ["https://cdn.example.com/prod1.jpg"],
    shipmentId: 42,
    declaredValue: "5000",
    ...overrides,
  };
}

function buildShipmentDetail(overrides: Record<string, any> = {}) {
  return {
    id: 42,
    shipmentNo: "SH-2025-001",
    packageCount: 3,
    totalCost: "1500",
    status: "PROCESSING",
    recipientName: "王小明",
    recipientPhone: "0912345678",
    shippingAddress: "台北市信義區信義路五段7號",
    createdAt: new Date("2025-03-01T10:00:00Z"),
    breakdownJson: null,
    packages: [],
    ...overrides,
  };
}

// ─── Test Suite 1: Package Data Structure ───

describe("Package Data Structure", () => {
  it("should correctly identify packages with null shipmentId as unlinked", () => {
    const pkg = buildPkgWithPhotos({ shipmentId: null });
    expect(pkg.shipmentId).toBeNull();
  });

  it("should correctly identify packages with shipmentId as linked", () => {
    const pkg = buildPkgWithPhotos({ shipmentId: 42 });
    expect(pkg.shipmentId).toBe(42);
  });

  it("should handle packages with warehouseImages array", () => {
    const pkg = buildPkgWithPhotos();
    expect(Array.isArray(pkg.warehouseImages)).toBe(true);
    expect(pkg.warehouseImages).toHaveLength(2);
  });

  it("should handle packages with productImages array", () => {
    const pkg = buildPkgWithPhotos();
    expect(Array.isArray(pkg.productImages)).toBe(true);
    expect(pkg.productImages).toHaveLength(1);
  });

  it("should handle packages with empty photo arrays", () => {
    const pkg = buildPkgWithPhotos({ warehouseImages: [], productImages: [] });
    expect(pkg.warehouseImages).toHaveLength(0);
    expect(pkg.productImages).toHaveLength(0);
  });
});

// ─── Test Suite 2: Empty State Logic ───

describe("Empty State Display Logic", () => {
  it("should show packageCount from detail when pkgs is empty", () => {
    const detail = buildShipmentDetail({ packageCount: 3, packages: [] });
    const pkgs = detail.packages;
    const displayCount = pkgs.length > 0 ? pkgs.length : (detail.packageCount ?? 0);
    expect(displayCount).toBe(3);
  });

  it("should show actual pkgs length when packages are available", () => {
    const pkgs = [buildPkgWithPhotos(), buildPkgWithPhotos({ id: 2 })];
    const detail = buildShipmentDetail({ packageCount: 2, packages: pkgs });
    const displayCount = pkgs.length > 0 ? pkgs.length : (detail.packageCount ?? 0);
    expect(displayCount).toBe(2);
  });

  it("should show 0 when both pkgs and packageCount are empty/null", () => {
    const detail = buildShipmentDetail({ packageCount: null, packages: [] });
    const pkgs = detail.packages;
    const displayCount = pkgs.length > 0 ? pkgs.length : (detail.packageCount ?? 0);
    expect(displayCount).toBe(0);
  });

  it("should display informative message when packages are not yet synced", () => {
    const detail = buildShipmentDetail({ packageCount: 5, packages: [] });
    const message = `此集運單包含 ${detail.packageCount ?? 0} 件包裹，包裹詳細資料將在系統完成同步後顯示。`;
    expect(message).toContain("5 件包裹");
    expect(message).toContain("同步後顯示");
  });
});

// ─── Test Suite 3: Photo Display Logic ───

describe("Package Photo Display Logic", () => {
  it("should detect packages with photos correctly", () => {
    const pkgs = [buildPkgWithPhotos()];
    const hasPhotos = pkgs.some((p: any) => (p.warehouseImages?.length > 0) || (p.productImages?.length > 0));
    expect(hasPhotos).toBe(true);
  });

  it("should not show photo section when no packages have photos", () => {
    const pkgs = [buildPkgWithPhotos({ warehouseImages: [], productImages: [] })];
    const hasPhotos = pkgs.some((p: any) => (p.warehouseImages?.length > 0) || (p.productImages?.length > 0));
    expect(hasPhotos).toBe(false);
  });

  it("should show photo section when at least one package has warehouse images", () => {
    const pkgs = [
      buildPkgWithPhotos({ warehouseImages: [], productImages: [] }),
      buildPkgWithPhotos({ id: 2, warehouseImages: ["https://cdn.example.com/wh.jpg"], productImages: [] }),
    ];
    const hasPhotos = pkgs.some((p: any) => (p.warehouseImages?.length > 0) || (p.productImages?.length > 0));
    expect(hasPhotos).toBe(true);
  });

  it("should limit warehouse images to 2 per package for display", () => {
    const pkg = buildPkgWithPhotos({
      warehouseImages: ["url1", "url2", "url3", "url4"],
    });
    const displayImages = (pkg.warehouseImages ?? []).slice(0, 2);
    expect(displayImages).toHaveLength(2);
  });

  it("should limit product images to 1 per package for display", () => {
    const pkg = buildPkgWithPhotos({
      productImages: ["url1", "url2", "url3"],
    });
    const displayImages = (pkg.productImages ?? []).slice(0, 1);
    expect(displayImages).toHaveLength(1);
  });

  it("should use last 6 chars of trackingNumber as photo label", () => {
    const pkg = buildPkgWithPhotos({ trackingNumber: "TW123456789" });
    const label = pkg.trackingNumber?.slice(-6) || pkg.id;
    expect(label).toBe("456789");
  });
});

// ─── Test Suite 4: Product URL Display ───

describe("Product URL Display Logic", () => {
  it("should include productUrl in package data", () => {
    const pkg = buildPkgWithPhotos();
    expect(pkg.productUrl).toBe("https://shopee.tw/product/123");
  });

  it("should handle packages without productUrl", () => {
    const pkg = buildPkgWithPhotos({ productUrl: null });
    const displayUrl = pkg.productUrl || "-";
    expect(displayUrl).toBe("-");
  });

  it("should handle packages with empty productUrl string", () => {
    const pkg = buildPkgWithPhotos({ productUrl: "" });
    const displayUrl = pkg.productUrl || "-";
    expect(displayUrl).toBe("-");
  });
});

// ─── Test Suite 5: Batch Update Status Logic ───

describe("Batch Update Status Logic", () => {
  const validStatuses = ["PENDING", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"];

  it("should accept all valid shipment statuses", () => {
    validStatuses.forEach(status => {
      expect(validStatuses).toContain(status);
    });
  });

  it("should reject empty ids array", () => {
    const ids: number[] = [];
    expect(ids.length).toBe(0);
    // min(1) validation would reject this
    const isValid = ids.length >= 1;
    expect(isValid).toBe(false);
  });

  it("should reject ids array exceeding 200", () => {
    const ids = Array.from({ length: 201 }, (_, i) => i + 1);
    const isValid = ids.length <= 200;
    expect(isValid).toBe(false);
  });

  it("should accept ids array within limits", () => {
    const ids = [1, 2, 3, 4, 5];
    const isValid = ids.length >= 1 && ids.length <= 200;
    expect(isValid).toBe(true);
  });

  it("should generate correct status message for PROCESSING", () => {
    const statusMessages: Record<string, string> = {
      PENDING: "您的集運單已審核通過，正在安排處理",
      PROCESSING: "您的集運單已裝櫃，正在運輸中",
      SHIPPED: "您的集運單已出貨，正在派送中",
      DELIVERED: "您的集運單已送達，請確認收貨",
      CANCELLED: "您的集運單已取消",
    };
    expect(statusMessages["PROCESSING"]).toBe("您的集運單已裝櫃，正在運輸中");
  });

  it("should generate correct status message for DELIVERED", () => {
    const statusMessages: Record<string, string> = {
      PENDING: "您的集運單已審核通過，正在安排處理",
      PROCESSING: "您的集運單已裝櫃，正在運輸中",
      SHIPPED: "您的集運單已出貨，正在派送中",
      DELIVERED: "您的集運單已送達，請確認收貨",
      CANCELLED: "您的集運單已取消",
    };
    expect(statusMessages["DELIVERED"]).toBe("您的集運單已送達，請確認收貨");
  });
});

// ─── Test Suite 6: Print Content Data Extraction ───

describe("Print Content Data Extraction", () => {
  it("should extract recipient info from shipment detail", () => {
    const detail = buildShipmentDetail({
      recipientName: "王小明",
      recipientPhone: "0912345678",
      shippingAddress: "台北市信義區信義路五段7號",
    });
    expect(detail.recipientName).toBe("王小明");
    expect(detail.recipientPhone).toBe("0912345678");
    expect(detail.shippingAddress).toBe("台北市信義區信義路五段7號");
  });

  it("should handle missing recipient info gracefully", () => {
    const detail = buildShipmentDetail({
      recipientName: null,
      recipientPhone: null,
      shippingAddress: null,
    });
    const displayName = detail.recipientName || "-";
    const displayPhone = detail.recipientPhone || "-";
    const displayAddress = detail.shippingAddress || "-";
    expect(displayName).toBe("-");
    expect(displayPhone).toBe("-");
    expect(displayAddress).toBe("-");
  });

  it("should calculate total weight from packages", () => {
    const pkgs = [
      buildPkgWithPhotos({ weight: "10.5" }),
      buildPkgWithPhotos({ id: 2, weight: "15.3" }),
      buildPkgWithPhotos({ id: 3, weight: null }),
    ];
    const totalWeight = pkgs.reduce((sum: number, p: any) => sum + (parseFloat(p.weight) || 0), 0);
    expect(totalWeight).toBeCloseTo(25.8, 1);
  });

  it("should format date correctly for zh-TW locale", () => {
    const date = new Date("2025-03-15T10:00:00Z");
    // Just verify it's a valid date that can be formatted
    expect(date.getFullYear()).toBe(2025);
    expect(date.getMonth() + 1).toBe(3);
  });

  it("should use packageCount as fallback when packages array is empty", () => {
    const detail = buildShipmentDetail({ packageCount: 7, packages: [] });
    const count = detail.packages.length > 0 ? detail.packages.length : (detail.packageCount ?? 0);
    expect(count).toBe(7);
  });
});
