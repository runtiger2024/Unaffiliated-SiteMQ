/**
 * V57 Feature Tests: Box dimensions in package creation
 * Tests that creating a package with box dimensions also creates a box record
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

describe("V57: Box dimensions in package creation", () => {
  describe("Backend: admin.ts create procedure", () => {
    it("should include boxLength, boxWidth, boxHeight, boxWeight in create input schema", () => {
      const adminTs = readFileSync(resolve(__dirname, "routers/admin.ts"), "utf-8");
      expect(adminTs).toContain("boxLength: z.number().positive().optional()");
      expect(adminTs).toContain("boxWidth: z.number().positive().optional()");
      expect(adminTs).toContain("boxHeight: z.number().positive().optional()");
      expect(adminTs).toContain("boxWeight: z.number().positive().optional()");
    });

    it("should destructure box fields from input and call createPackageBox when provided", () => {
      const adminTs = readFileSync(resolve(__dirname, "routers/admin.ts"), "utf-8");
      // V58 multi-box: destructure includes boxes array as well
      expect(adminTs).toContain("const { boxLength, boxWidth, boxHeight, boxWeight, boxes, ...packageData } = input;");
      expect(adminTs).toContain("if (boxLength || boxWidth || boxHeight || boxWeight)");
      expect(adminTs).toContain("await createPackageBox(");
    });

    it("should import createPackageBox in admin.ts", () => {
      const adminTs = readFileSync(resolve(__dirname, "routers/admin.ts"), "utf-8");
      expect(adminTs).toContain("createPackageBox");
    });

    it("should create box with correct fields: packageId, boxNumber, length, width, height, weight", () => {
      const adminTs = readFileSync(resolve(__dirname, "routers/admin.ts"), "utf-8");
      expect(adminTs).toContain("packageId: id");
      expect(adminTs).toContain("boxNumber: 1");
      expect(adminTs).toContain("length: boxLength ?? null");
      expect(adminTs).toContain("width: boxWidth ?? null");
      expect(adminTs).toContain("height: boxHeight ?? null");
      expect(adminTs).toContain("weight: boxWeight ?? null");
    });
  });

  describe("Frontend: AdminPackages.tsx create form", () => {
    it("should include box dimension fields in createForm state", () => {
      const adminPackages = readFileSync(
        resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
        "utf-8"
      );
      expect(adminPackages).toContain("boxLength: \"\"");
      expect(adminPackages).toContain("boxWidth: \"\"");
      expect(adminPackages).toContain("boxHeight: \"\"");
      expect(adminPackages).toContain("boxWeight: \"\"");
    });

    it("should pass box dimensions to createMutation.mutate via createBoxes array", () => {
      const adminPackages = readFileSync(
        resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
        "utf-8"
      );
      // V58 multi-box: uses createBoxes array instead of single createForm.boxLength
      expect(adminPackages).toContain("boxes: createBoxes");
      expect(adminPackages).toContain("length: b.length ? parseFloat(b.length) : undefined");
      expect(adminPackages).toContain("width: b.width ? parseFloat(b.width) : undefined");
      expect(adminPackages).toContain("height: b.height ? parseFloat(b.height) : undefined");
      expect(adminPackages).toContain("weight: b.weight ? parseFloat(b.weight) : undefined");
    });

    it("should render box dimension input fields in the create dialog", () => {
      const adminPackages = readFileSync(
        resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
        "utf-8"
      );
      expect(adminPackages).toContain("分箱規格");
      expect(adminPackages).toContain("長 (cm)");
      expect(adminPackages).toContain("寬 (cm)");
      expect(adminPackages).toContain("高 (cm)");
      expect(adminPackages).toContain("重量 (kg)");
    });

    it("should reset box fields on successful creation", () => {
      const adminPackages = readFileSync(
        resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
        "utf-8"
      );
      // The reset state includes box fields
      expect(adminPackages).toContain("boxLength: \"\", boxWidth: \"\", boxHeight: \"\", boxWeight: \"\"");
    });
  });

  describe("Frontend: AdminUnclaimed.tsx create form", () => {
    it("should include createBoxes state for box dimensions", () => {
      const adminUnclaimed = readFileSync(
        resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
        "utf-8"
      );
      // V58 multi-box: uses createBoxes array instead of single createBox
      expect(adminUnclaimed).toContain("const [createBoxes, setCreateBoxes] = useState");
    });

    it("should pass box dimensions to createPkg.mutate via createBoxes array", () => {
      const adminUnclaimed = readFileSync(
        resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
        "utf-8"
      );
      // V58 multi-box: uses createBoxes array instead of single createBox
      expect(adminUnclaimed).toContain("boxes: createBoxes");
      expect(adminUnclaimed).toContain("length: b.length ? parseFloat(b.length) : undefined");
      expect(adminUnclaimed).toContain("width: b.width ? parseFloat(b.width) : undefined");
      expect(adminUnclaimed).toContain("height: b.height ? parseFloat(b.height) : undefined");
      expect(adminUnclaimed).toContain("weight: b.weight ? parseFloat(b.weight) : undefined");
    });

    it("should render box dimension input fields in the create dialog", () => {
      const adminUnclaimed = readFileSync(
        resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
        "utf-8"
      );
      expect(adminUnclaimed).toContain("分箱規格");
      expect(adminUnclaimed).toContain("長 (cm)");
      expect(adminUnclaimed).toContain("寬 (cm)");
      expect(adminUnclaimed).toContain("高 (cm)");
      expect(adminUnclaimed).toContain("重量 (kg)");
    });

    it("should reset createBoxes state on successful creation", () => {
      const adminUnclaimed = readFileSync(
        resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
        "utf-8"
      );
      // V58 multi-box: resets createBoxes array
      expect(adminUnclaimed).toContain("setCreateBoxes([{ length: \"\", width: \"\", height: \"\", weight: \"\" }])");
    });
  });

  describe("db.ts: createPackageBox function", () => {
    it("should auto-calculate CBM from length, width, height", () => {
      const dbTs = readFileSync(resolve(__dirname, "db.ts"), "utf-8");
      expect(dbTs).toContain("const cbm = (data.length && data.width && data.height)");
      expect(dbTs).toContain("data.length * data.width * data.height");
      expect(dbTs).toContain("1000000");
    });
  });
});
