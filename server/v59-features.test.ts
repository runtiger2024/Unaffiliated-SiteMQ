/** V59：管理端包裹入庫圖片與預設狀態回歸測試。 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { adminIntakeInput, forecastIntakePatch } from "./services/pkg-intake-1203";
import type { Package } from "../drizzle/schema";

const packagesRouterPath = path.resolve(__dirname, "routers/admin/packages.ts");
const adminPackagesPath = path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx");
const adminUnclaimedPath = path.resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx");
const base = { userId: 59, trackingNumber: "SYNTHETIC-V59", productName: "合成圖片" };

describe("V59：管理端建立包裹的入庫資訊", () => {
  it("包裹 router 接受 warehouseImages 並保存至建立資料", () => {
    const content = readFileSync(packagesRouterPath, "utf-8");
    expect(content).toContain(".input(adminIntakeInput)");
    const input = adminIntakeInput.parse({ ...base, warehouseImages: ["https://example.invalid/new.jpg"] });
    expect(input.warehouseImages).toEqual(["https://example.invalid/new.jpg"]);
    expect(adminIntakeInput.safeParse({ ...base, warehouseImages: [42] }).success).toBe(false);
    const pkg = { ...base, sourceOrderId: null, sourceOrderItemId: null, warehouseImages: ["https://example.invalid/original.jpg"], productImages: ["https://example.invalid/product.jpg"] } as unknown as Package;
    expect(forecastIntakePatch(pkg, input).warehouseImages).toEqual(["https://example.invalid/original.jpg", "https://example.invalid/new.jpg"]);
    expect(forecastIntakePatch(pkg, input)).not.toHaveProperty("productImages");
    expect(forecastIntakePatch(pkg, adminIntakeInput.parse({ ...base, warehouseImages: [] }))).not.toHaveProperty("warehouseImages");
    const service = readFileSync(path.resolve(__dirname, "services/pkg-intake-1203.ts"), "utf-8");
    expect(service).toContain("warehouseImages: data.warehouseImages ? Array.from(new Set(data.warehouseImages)) : []");
  });

  it("管理端建立包裹預設為 RECEIVED", () => {
    expect(adminIntakeInput.parse(base).status).toBe("RECEIVED");
    expect(adminIntakeInput.parse({ ...base, status: "ARRIVED" }).status).toBe("RECEIVED");
    expect(readFileSync(adminPackagesPath, "utf-8")).toMatch(/status:\s*"RECEIVED"/);
  });

  it("包裹管理表單維護、上傳及送出入庫圖片", () => {
    const content = readFileSync(adminPackagesPath, "utf-8");
    expect(content).toMatch(/createWarehouseImages.*useState/);
    expect(content).toMatch(/ImageUpload.*value=\{createWarehouseImages\}/);
    expect(content).toMatch(/warehouseImages:\s*createWarehouseImages/);
    expect(content).toContain("setCreateWarehouseImages([])");
  });

  it("無主包裹表單同樣維護並送出入庫圖片", () => {
    const content = readFileSync(adminUnclaimedPath, "utf-8");
    expect(content).toMatch(/warehouseImages.*useState/);
    expect(content).toMatch(/ImageUpload.*value=\{warehouseImages\}/);
    expect(content).toMatch(/warehouseImages:\s*warehouseImages/);
  });

  it("createPackage DB helper 支援 warehouseImages", () => {
    const content = readFileSync(path.resolve(__dirname, "db.ts"), "utf-8");
    expect(content).toContain("warehouseImages");
  });
});
