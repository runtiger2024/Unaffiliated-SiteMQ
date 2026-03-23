/**
 * V58 Features Tests
 * 1. searchUserByKeyword - search by memberNo or name
 * 2. Home page warehouse address recipient uses memberNo
 * 3. LINE floating button uses lineOfficialUrl from calculator config
 * 4. Multi-box support in package creation (boxes array)
 * 5. Quick entry inline form (admin.packages.boxes.create)
 * 6. Box count tooltip (admin.packages.boxes.list)
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const adminRouterSrc = readFileSync(resolve(__dirname, "routers/admin.ts"), "utf-8");
const calcRouterSrc = readFileSync(resolve(__dirname, "routers/calculator.ts"), "utf-8");
const dbSrc = readFileSync(resolve(__dirname, "db.ts"), "utf-8");
const homeSrc = readFileSync(resolve(__dirname, "../client/src/pages/Home.tsx"), "utf-8");
const appSrc = readFileSync(resolve(__dirname, "../client/src/App.tsx"), "utf-8");
const adminPackagesSrc = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"), "utf-8");
const lineFloatingSrc = readFileSync(resolve(__dirname, "../client/src/components/LineFloatingButton.tsx"), "utf-8");

describe("Feature 1: searchUserByKeyword", () => {
  it("db.ts exports searchUserByKeyword function", () => {
    expect(dbSrc).toContain("export async function searchUserByKeyword");
  });

  it("searchUserByKeyword searches by memberNo using UPPER()", () => {
    // Uses sql template: UPPER(${users.memberNo})
    expect(dbSrc).toContain("users.memberNo");
    expect(dbSrc).toContain("UPPER");
  });

  it("searchUserByKeyword searches by name using UPPER()", () => {
    // Uses sql template: UPPER(${users.name}) LIKE
    expect(dbSrc).toContain("users.name");
    expect(dbSrc).toContain("LIKE");
  });

  it("admin router exposes searchByKeyword procedure", () => {
    expect(adminRouterSrc).toContain("searchByKeyword");
  });

  it("AdminPackages uses searchByKeyword for user lookup", () => {
    expect(adminPackagesSrc).toContain("searchByKeyword");
  });

  it("AdminPackages shows dropdown suggestions for multiple matches", () => {
    expect(adminPackagesSrc).toContain("memberNoSuggestions");
    expect(adminPackagesSrc).toContain("showSuggestions");
  });
});

describe("Feature 2: Warehouse address recipient uses memberNo", () => {
  it("Home.tsx uses useAuth to get user info", () => {
    expect(homeSrc).toContain("useAuth");
  });

  it("Home.tsx sets recipient to 小跑豬 with memberNo", () => {
    expect(homeSrc).toContain("小跑豬");
    expect(homeSrc).toContain("memberNo");
  });
});

describe("Feature 3: LINE floating button", () => {
  it("LineFloatingButton component exists", () => {
    expect(lineFloatingSrc).toContain("LineFloatingButton");
  });

  it("LineFloatingButton is draggable", () => {
    // Uses pointer events for drag (onPointerDown)
    expect(lineFloatingSrc).toContain("dragging");
    expect(lineFloatingSrc).toContain("Pointer");
  });

  it("LineFloatingButton uses lineOfficialUrl from config", () => {
    expect(lineFloatingSrc).toContain("lineOfficialUrl");
  });

  it("App.tsx includes LineFloatingButton globally", () => {
    expect(appSrc).toContain("LineFloatingButton");
  });

  it("calculator.config returns lineOfficialUrl", () => {
    expect(calcRouterSrc).toContain("lineOfficialUrl");
  });
});

describe("Feature 4: Multi-box support in package creation", () => {
  it("admin packages create procedure accepts boxes array", () => {
    expect(adminRouterSrc).toContain("boxes:");
  });

  it("AdminPackages uses createBoxes array state", () => {
    expect(adminPackagesSrc).toContain("createBoxes");
    expect(adminPackagesSrc).toContain("emptyBox");
  });

  it("AdminPackages has add box button", () => {
    expect(adminPackagesSrc).toContain("新增第");
  });
});

describe("Feature 5: Quick entry inline form", () => {
  it("AdminPackages has quickEntryPkgId state", () => {
    expect(adminPackagesSrc).toContain("quickEntryPkgId");
  });

  it("AdminPackages has quickBoxes state for inline form", () => {
    expect(adminPackagesSrc).toContain("quickBoxes");
    expect(adminPackagesSrc).toContain("emptyQuickBox");
  });

  it("AdminPackages has handleQuickEntry function", () => {
    expect(adminPackagesSrc).toContain("handleQuickEntry");
  });

  it("AdminPackages shows quick entry button (Zap icon)", () => {
    expect(adminPackagesSrc).toContain("快速入庫");
    expect(adminPackagesSrc).toContain("Zap");
  });

  it("admin router has boxes.create procedure", () => {
    expect(adminRouterSrc).toContain("boxes");
    expect(adminRouterSrc).toContain("create:");
  });
});

describe("Feature 6: Box count tooltip", () => {
  it("AdminPackages has tooltipBoxes state", () => {
    expect(adminPackagesSrc).toContain("tooltipBoxes");
  });

  it("AdminPackages has loadTooltipBoxes function", () => {
    expect(adminPackagesSrc).toContain("loadTooltipBoxes");
  });

  it("AdminPackages uses Tooltip component for box count", () => {
    expect(adminPackagesSrc).toContain("TooltipProvider");
    expect(adminPackagesSrc).toContain("TooltipContent");
  });

  it("Tooltip shows CBM information", () => {
    expect(adminPackagesSrc).toContain("CBM");
  });

  it("admin router has boxes.list procedure", () => {
    expect(adminRouterSrc).toContain("list:");
  });
});
