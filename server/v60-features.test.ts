/**
 * V60 Feature Tests
 * 1. Quick entry (Zap button) auto-sets package status to RECEIVED
 * 2. LINE official URL setting already exists in AdminSettings (company_info)
 * 3. Client Packages.tsx displays warehouseImages from AdminUnclaimed-created packages
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";

// ─── Test 1: Quick entry auto-sets RECEIVED status ───
describe("AdminPackages - Quick entry auto-RECEIVED", () => {
  it("should have a silentUpdateMutation for status update without toast", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
      "utf-8"
    );
    expect(content).toContain("silentUpdateMutation");
    expect(content).toContain("const silentUpdateMutation = trpc.admin.packages.update.useMutation(");
  });

  it("should call silentUpdateMutation with RECEIVED status after quick entry", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
      "utf-8"
    );
    expect(content).toContain('await silentUpdateMutation.mutateAsync({ id: pkgId, status: "RECEIVED" })');
  });

  it("should only update to RECEIVED if current status is not already RECEIVED", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
      "utf-8"
    );
    expect(content).toContain('pkg.status !== "RECEIVED"');
  });

  it("should show combined success toast after quick entry with status update", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
      "utf-8"
    );
    expect(content).toContain("包裹狀態已更新為「已入庫」");
  });
});

// ─── Test 2: LINE URL in AdminSettings ───
describe("AdminSettings - LINE official URL", () => {
  it("should have lineOfficialUrl field in companyInfo state", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminSettings.tsx"),
      "utf-8"
    );
    expect(content).toContain("lineOfficialUrl: \"\"");
  });

  it("should have input field for lineOfficialUrl", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminSettings.tsx"),
      "utf-8"
    );
    expect(content).toContain("companyInfo.lineOfficialUrl");
    expect(content).toContain("lineOfficialUrl: e.target.value");
  });

  it("should save lineOfficialUrl as part of company_info", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminSettings.tsx"),
      "utf-8"
    );
    expect(content).toContain('saveSection("company_info", companyInfo');
  });

  it("should return lineOfficialUrl from calculator.config", () => {
    const content = readFileSync(
      path.resolve(__dirname, "routers/calculator.ts"),
      "utf-8"
    );
    expect(content).toContain("lineOfficialUrl:");
    expect(content).toContain("companyInfo?.lineOfficialUrl");
  });

  it("should use lineOfficialUrl in LineFloatingButton", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/components/LineFloatingButton.tsx"),
      "utf-8"
    );
    expect(content).toContain("config?.lineOfficialUrl");
    expect(content).toContain("trpc.calculator.config.useQuery()");
  });
});

// ─── Test 3: warehouseImages displayed in client Packages.tsx ───
describe("Client Packages - warehouseImages display", () => {
  it("should display warehouseImages in package list card", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/dashboard/Packages.tsx"),
      "utf-8"
    );
    expect(content).toContain("pkg.warehouseImages");
    expect(content).toContain("入庫照片");
  });

  it("should display warehouseImages in package detail dialog", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/dashboard/Packages.tsx"),
      "utf-8"
    );
    expect(content).toContain("viewPkg.warehouseImages");
  });

  it("should pass warehouseImages when creating unclaimed package in AdminUnclaimed", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
      "utf-8"
    );
    expect(content).toContain("warehouseImages: warehouseImages.length > 0 ? warehouseImages : undefined");
  });

  it("should set status to RECEIVED when assigning unclaimed package", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
      "utf-8"
    );
    expect(content).toContain('status: "RECEIVED"');
  });

  it("should include warehouseImages in listPackagesByUser query (full select)", () => {
    const content = readFileSync(
      path.resolve(__dirname, "db.ts"),
      "utf-8"
    );
    // listPackagesByUser uses db.select() which returns all columns including warehouseImages
    expect(content).toContain("db.select().from(packages)");
  });
});
