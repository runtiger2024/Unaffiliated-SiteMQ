/**
 * V61 - 計費類別同步至分箱 type 測試
 *
 * 計費類別同步要求：
 * 1. reviewClaim approve 時，所有分箱 type 應同步更新為 billingCategory
 * 2. admin/packages update 若包含 billingCategory，應同步更新分箱 type
 * 3. BoxManagement emptyBoxForm.type 應繼承包裹的 billingCategory
 * 4. calculateShipmentCost 使用 box.type 而非包裹層級 billingCategory
 */

import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";

const ADMIN_PACKAGES_PATH = path.resolve(__dirname, "routers/admin/packages.ts");
const ADMIN_PACKAGES_SRC = fs.readFileSync(ADMIN_PACKAGES_PATH, "utf-8");

const FRONTEND_ADMIN_PACKAGES_PATH = path.resolve(
  __dirname,
  "../client/src/pages/admin/AdminPackages.tsx"
);
const FRONTEND_SRC = fs.readFileSync(FRONTEND_ADMIN_PACKAGES_PATH, "utf-8");

// ─── 後端修復驗證：reviewClaim ───

describe("V61 後端：reviewClaim approve 同步分箱 type", () => {
  // 取出 approve 分支（從 if (input.action === "approve") 到 } else {）
  const approveBlock =
    ADMIN_PACKAGES_SRC.match(/if \(input\.action === "approve"\)([\s\S]*?)(?=\} else \{)/)?.[1] ??
    "";

  it("reviewClaim approve 區塊應呼叫 listPackageBoxes 取得現有分箱", () => {
    expect(approveBlock).toContain("listPackageBoxes");
  });

  it("reviewClaim approve 區塊應呼叫 updatePackageBox 更新分箱 type", () => {
    expect(approveBlock).toContain("updatePackageBox");
  });

  it("reviewClaim approve 區塊應將 type 更新為 input.billingCategory", () => {
    expect(approveBlock).toMatch(/type:\s*input\.billingCategory/);
  });

  it("reviewClaim approve 區塊應在更新分箱後呼叫 syncArrivedBoxesJson", () => {
    expect(approveBlock).toContain("syncArrivedBoxesJson");
  });
});

// ─── 後端修復驗證：update mutation ───

describe("V61 後端：update mutation 支援 billingCategory 並同步分箱", () => {
  it("update mutation 的 input schema 應包含 billingCategory 欄位", () => {
    // 找到 update: adminProcedure 開始的行，往後取 100 行內容檢查
    const lines = ADMIN_PACKAGES_SRC.split("\n");
    const updateStart = lines.findIndex((l) => l.includes("update: adminProcedure"));
    expect(updateStart).toBeGreaterThan(-1);
    const updateBlock = lines.slice(updateStart, updateStart + 100).join("\n");
    expect(updateBlock).toContain("billingCategory");
  });

  it("update mutation 應在 billingCategory 有值時同步更新分箱 type", () => {
    // 找到 update mutation 的 mutation 函式區塊
    const lines = ADMIN_PACKAGES_SRC.split("\n");
    const updateStart = lines.findIndex((l) => l.includes("update: adminProcedure"));
    const updateBlock = lines.slice(updateStart, updateStart + 100).join("\n");
    expect(updateBlock).toContain("data.billingCategory");
    expect(updateBlock).toContain("updatePackageBox");
    expect(updateBlock).toContain("syncArrivedBoxesJson");
  });
});

// ─── 前端修復驗證 ───

describe("V61 前端：BoxManagement 元件接收 billingCategory prop", () => {
  it("BoxManagement 元件的 props 型別應包含 billingCategory 參數", () => {
    // 找到 BoxManagement 的 props 型別定義區塊
    const propsBlock =
      FRONTEND_SRC.match(/function BoxManagement\(\{[\s\S]*?\}: \{([\s\S]*?)\}\)/)?.[1] ?? "";
    expect(propsBlock).toContain("billingCategory");
  });

  it("BoxManagement 的 emptyBoxForm.type 應使用 billingCategory 作為預設值", () => {
    const emptyBoxFormLine =
      FRONTEND_SRC.match(/const emptyBoxForm: BoxFormState = \{[^}]*\}/)?.[0] ?? "";
    // 確認 type 使用 billingCategory || "general" 而非硬編碼 "general"
    expect(emptyBoxFormLine).toContain("billingCategory");
  });

  it("BoxManagement 被呼叫時應傳入 billingCategory prop", () => {
    // 找到 <BoxManagement 的呼叫區塊
    const callBlock = FRONTEND_SRC.match(/<BoxManagement[\s\S]*?\/>/)?.[0] ?? "";
    expect(callBlock).toContain("billingCategory");
    expect(callBlock).toContain("boxPkg.billingCategory");
  });
});

// ─── 計費邏輯驗證 ───

describe("V61 計費邏輯：calculateShipmentCost 使用 box.type", () => {
  const SHIPMENTS_PATH = path.resolve(__dirname, "routers/shipments.ts");
  const SHIPMENTS_SRC = fs.readFileSync(SHIPMENTS_PATH, "utf-8");

  it("calculateShipmentCost 應使用 box.type 而非包裹層級 billingCategory", () => {
    // 找到 getCategoryRate 的實際呼叫（排除函式定義行）
    const callLines = SHIPMENTS_SRC.split("\n").filter(
      (line) => line.includes("getCategoryRate(") && !line.includes("function getCategoryRate")
    );
    expect(callLines.length).toBeGreaterThan(0);
    // 所有實際呼叫都應該使用 box.type
    callLines.forEach((line) => {
      expect(line).toContain("box.type");
    });
  });

  it("syncArrivedBoxesJson 應將分箱的 type 寫入 arrivedBoxesJson", () => {
    const syncFn =
      ADMIN_PACKAGES_SRC.match(/async function syncArrivedBoxesJson[\s\S]*?\}/)?.[0] ?? "";
    expect(syncFn).toContain("type");
    // 確認 type 來自 (b as any).type 或 b.type
    expect(syncFn).toMatch(/type.*\(b.*\)\.type|\(b.*\)\.type.*type/);
  });
});
