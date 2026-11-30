/** V59：管理端包裹入庫圖片與預設狀態回歸測試。 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const packagesRouterPath = path.resolve(__dirname, "routers/admin/packages.ts");
const adminPackagesPath = path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx");
const adminUnclaimedPath = path.resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx");

describe("V59：管理端建立包裹的入庫資訊", () => {
  it("包裹 router 接受 warehouseImages 並保存至建立資料", () => {
    const content = readFileSync(packagesRouterPath, "utf-8");
    expect(content).toMatch(/warehouseImages: z\.array\(z\.string\(\)\)\.optional\(\)/);
    expect(content).toContain("warehouseImages: packageData.warehouseImages ?? []");
  });

  it("管理端建立包裹預設為 RECEIVED", () => {
    const content = readFileSync(packagesRouterPath, "utf-8");
    expect(content).toContain('status: z.string().transform(normalizePackageStatus).default("RECEIVED")');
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
