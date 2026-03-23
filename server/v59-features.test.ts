/**
 * V59 Feature Tests
 * - Photo upload in package creation (warehouseImages)
 * - Package status defaults to RECEIVED when created by admin
 * - AdminUnclaimed: warehouseImages passed to create mutation
 * - AdminUnclaimed: multi-box support
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";

// ─── Test 1: Backend create procedure accepts warehouseImages ───
describe("Admin packages create - warehouseImages support", () => {
  it("should have warehouseImages in the create input schema", () => {
    const adminRouterContent = readFileSync(
      path.resolve(__dirname, "routers/admin.ts"),
      "utf-8"
    );
    // Check that warehouseImages is in the create input schema
    expect(adminRouterContent).toMatch(/warehouseImages.*z\.array.*z\.string/);
  });

  it("should pass warehouseImages to createPackage call", () => {
    const adminRouterContent = readFileSync(
      path.resolve(__dirname, "routers/admin.ts"),
      "utf-8"
    );
    // Check that warehouseImages is passed to createPackage
    expect(adminRouterContent).toMatch(/warehouseImages.*packageData\.warehouseImages/);
  });
});

// ─── Test 2: Status defaults to RECEIVED ───
describe("Admin packages create - default status RECEIVED", () => {
  it("should default status to RECEIVED in the create input schema", () => {
    const adminRouterContent = readFileSync(
      path.resolve(__dirname, "routers/admin.ts"),
      "utf-8"
    );
    // Check that status defaults to RECEIVED
    expect(adminRouterContent).toMatch(/status.*z\.string\(\)\.default\("RECEIVED"\)/);
  });

  it("should hardcode status as RECEIVED in the create mutation call in AdminPackages.tsx", () => {
    const adminPackagesContent = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
      "utf-8"
    );
    // Check that status is hardcoded as RECEIVED in the create mutation
    expect(adminPackagesContent).toMatch(/status:\s*"RECEIVED"/);
  });
});

// ─── Test 3: AdminPackages has createWarehouseImages state ───
describe("AdminPackages - warehouse image upload UI", () => {
  it("should have createWarehouseImages state", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
      "utf-8"
    );
    expect(content).toMatch(/createWarehouseImages.*useState/);
  });

  it("should pass createWarehouseImages to ImageUpload component in create form", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
      "utf-8"
    );
    expect(content).toMatch(/ImageUpload.*value=\{createWarehouseImages\}/);
  });

  it("should include warehouseImages in createMutation.mutate call", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
      "utf-8"
    );
    expect(content).toMatch(/warehouseImages:\s*createWarehouseImages/);
  });

  it("should reset createWarehouseImages on success", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
      "utf-8"
    );
    expect(content).toMatch(/setCreateWarehouseImages\(\[\]\)/);
  });
});

// ─── Test 4: AdminUnclaimed has warehouse image upload ───
describe("AdminUnclaimed - warehouse image upload UI", () => {
  it("should have warehouseImages state", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
      "utf-8"
    );
    expect(content).toMatch(/warehouseImages.*useState/);
  });

  it("should pass warehouseImages to ImageUpload component", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
      "utf-8"
    );
    expect(content).toMatch(/ImageUpload.*value=\{warehouseImages\}/);
  });

  it("should include warehouseImages in createPkg.mutate call", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
      "utf-8"
    );
    expect(content).toMatch(/warehouseImages:\s*warehouseImages/);
  });
});

// ─── Test 5: AdminUnclaimed supports multi-box ───
describe("AdminUnclaimed - multi-box support", () => {
  it("should have createBoxes state (array)", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
      "utf-8"
    );
    expect(content).toMatch(/createBoxes.*useState/);
  });

  it("should pass boxes array to createPkg.mutate", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
      "utf-8"
    );
    expect(content).toMatch(/boxes:\s*createBoxes/);
  });

  it("should have add box button", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
      "utf-8"
    );
    expect(content).toMatch(/新增第.*箱/);
  });

  it("should reset createBoxes on success", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
      "utf-8"
    );
    expect(content).toMatch(/setCreateBoxes\(\[.*\]\)/);
  });
});

// ─── Test 6: createPackage in db.ts passes warehouseImages ───
describe("createPackage db function - warehouseImages", () => {
  it("should accept warehouseImages in the data parameter", () => {
    const dbContent = readFileSync(
      path.resolve(__dirname, "db.ts"),
      "utf-8"
    );
    // The createPackage function should handle warehouseImages
    expect(dbContent).toMatch(/warehouseImages/);
  });
});
