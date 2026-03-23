/**
 * V56 Feature Tests
 * Tests for:
 * 1. generateMemberNo uses PostgreSQL-compatible regex (~) not MySQL REGEXP
 * 2. claimPackage updates status to RECEIVED
 * 3. listAllTransactions supports search parameter
 * 4. listAllFurnitureOrders supports search parameter
 * 5. admin packages update uses new userId for LINE notification
 * 6. drizzle.config.ts SSL fix
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock DB ───────────────────────────────────────────────────────────────
vi.mock("../server/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../server/db")>();
  return {
    ...actual,
    getDb: vi.fn(),
  };
});

// ─── 1. generateMemberNo PostgreSQL compatibility ─────────────────────────
describe("generateMemberNo - PostgreSQL compatibility", () => {
  it("should use ~ operator (PostgreSQL regex) not REGEXP (MySQL)", async () => {
    // Read the source file and check for REGEXP usage
    const fs = await import("fs");
    const path = await import("path");
    const dbContent = fs.readFileSync(
      path.resolve(__dirname, "../server/db.ts"),
      "utf-8"
    );

    // Should NOT use MySQL REGEXP syntax
    expect(dbContent).not.toMatch(/REGEXP\s+'\^RP/);
    expect(dbContent).not.toMatch(/REGEXP\s+"\^RP/);

    // Should use PostgreSQL ~ operator
    expect(dbContent).toMatch(/~\s+'\^RP/);
  });

  it("should use ILIKE for case-insensitive search in listAllPackages", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const dbContent = fs.readFileSync(
      path.resolve(__dirname, "../server/db.ts"),
      "utf-8"
    );
    // listAllPackages should use ILIKE for case-insensitive search
    expect(dbContent).toMatch(/ILIKE/);
  });
});

// ─── 2. claimPackage updates status ──────────────────────────────────────
describe("claimPackage - status update", () => {
  it("should update both userId AND status to RECEIVED when claiming", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const dbContent = fs.readFileSync(
      path.resolve(__dirname, "../server/db.ts"),
      "utf-8"
    );

    // Find the claimPackage function
    const claimFnMatch = dbContent.match(/export async function claimPackage[\s\S]*?(?=\nexport)/);
    expect(claimFnMatch).not.toBeNull();

    const claimFn = claimFnMatch![0];
    // Should set status to RECEIVED
    expect(claimFn).toContain('"RECEIVED"');
    // Should set userId
    expect(claimFn).toContain("userId");
  });
});

// ─── 3. listAllTransactions search support ────────────────────────────────
describe("listAllTransactions - search support", () => {
  it("should accept search parameter in function signature", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const dbContent = fs.readFileSync(
      path.resolve(__dirname, "../server/db.ts"),
      "utf-8"
    );

    // Find listAllTransactions function signature
    const fnMatch = dbContent.match(/export async function listAllTransactions\([^)]+\)/);
    expect(fnMatch).not.toBeNull();
    expect(fnMatch![0]).toContain("search");
  });

  it("should JOIN wallets and users tables", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const dbContent = fs.readFileSync(
      path.resolve(__dirname, "../server/db.ts"),
      "utf-8"
    );

    // Find listAllTransactions function body
    const fnStart = dbContent.indexOf("export async function listAllTransactions");
    const fnEnd = dbContent.indexOf("\nexport async function", fnStart + 1);
    const fnBody = dbContent.slice(fnStart, fnEnd);

    expect(fnBody).toContain("leftJoin(wallets");
    expect(fnBody).toContain("leftJoin(users");
    expect(fnBody).toContain("userName");
    expect(fnBody).toContain("memberNo");
  });

  it("admin router should pass search to listAllTransactions", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const routerContent = fs.readFileSync(
      path.resolve(__dirname, "../server/routers/admin.ts"),
      "utf-8"
    );

    // Find transactions.list input schema - search for the line directly
    const txListIdx = routerContent.indexOf("transactions: router(");
    expect(txListIdx).toBeGreaterThan(-1);
    const txListSection = routerContent.slice(txListIdx, txListIdx + 500);
    expect(txListSection).toContain("search");
  });
});

// ─── 4. listAllFurnitureOrders search support ─────────────────────────────
describe("listAllFurnitureOrders - search and JOIN", () => {
  it("should accept search parameter in function signature", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const dbContent = fs.readFileSync(
      path.resolve(__dirname, "../server/db.ts"),
      "utf-8"
    );

    const fnMatch = dbContent.match(/export async function listAllFurnitureOrders\([^)]+\)/);
    expect(fnMatch).not.toBeNull();
    expect(fnMatch![0]).toContain("search");
  });

  it("should JOIN users table to get userName and memberNo", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const dbContent = fs.readFileSync(
      path.resolve(__dirname, "../server/db.ts"),
      "utf-8"
    );

    const fnStart = dbContent.indexOf("export async function listAllFurnitureOrders");
    const fnEnd = dbContent.indexOf("\nexport async function", fnStart + 1);
    const fnBody = dbContent.slice(fnStart, fnEnd);

    expect(fnBody).toContain("leftJoin(users");
    expect(fnBody).toContain("userName");
    expect(fnBody).toContain("memberNo");
  });

  it("furnitureOrders schema should have quotedPrice field", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const schemaContent = fs.readFileSync(
      path.resolve(__dirname, "../drizzle/schema.ts"),
      "utf-8"
    );

    expect(schemaContent).toContain("quotedPrice");
  });
});

// ─── 5. Admin packages update - LINE notification with correct userId ─────
describe("admin packages update - LINE notification fix", () => {
  it("should use input.userId (new owner) for LINE notification when assigning unclaimed package", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const routerContent = fs.readFileSync(
      path.resolve(__dirname, "../server/routers/admin.ts"),
      "utf-8"
    );

    // Find the packages update mutation
    const updateMatch = routerContent.match(/packages:\s*router\(\{[\s\S]*?update:\s*adminProcedure[\s\S]*?return \{ success: true \};/);
    expect(updateMatch).not.toBeNull();

    const updateBody = updateMatch![0];
    // Should use data.userId (new userId from input) for notification
    expect(updateBody).toContain("data.userId");
    expect(updateBody).toContain("notifyUserId");
    // Should check notifyUserId !== 0 to avoid notifying when userId is still 0
    expect(updateBody).toContain("notifyUserId !== 0");
  });
});

// ─── 6. drizzle.config.ts SSL fix ─────────────────────────────────────────
describe("drizzle.config.ts - SSL configuration", () => {
  it("should append sslmode=require for Render.com databases", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const configContent = fs.readFileSync(
      path.resolve(__dirname, "../drizzle.config.ts"),
      "utf-8"
    );

    expect(configContent).toContain("sslmode=require");
  });
});

// ─── 7. AdminWallet.tsx - manual adjustment and search ───────────────────
describe("AdminWallet.tsx - enhanced features", () => {
  it("should have manual wallet adjustment feature", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const walletContent = fs.readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminWallet.tsx"),
      "utf-8"
    );

    expect(walletContent).toContain("adjustWallet");
    expect(walletContent).toContain("手動調整餘額");
    expect(walletContent).toContain("SlidersHorizontal");
  });

  it("should have search functionality", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const walletContent = fs.readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminWallet.tsx"),
      "utf-8"
    );

    expect(walletContent).toContain("search");
    expect(walletContent).toContain("搜尋");
  });

  it("should display userName and memberNo from JOIN", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const walletContent = fs.readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminWallet.tsx"),
      "utf-8"
    );

    expect(walletContent).toContain("tx.userName");
    expect(walletContent).toContain("tx.memberNo");
  });
});

// ─── 8. AdminFurniture.tsx - enhanced features ───────────────────────────
describe("AdminFurniture.tsx - enhanced features", () => {
  it("should have search functionality", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const furnitureContent = fs.readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminFurniture.tsx"),
      "utf-8"
    );

    expect(furnitureContent).toContain("search");
    expect(furnitureContent).toContain("搜尋");
  });

  it("should have expandable detail rows", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const furnitureContent = fs.readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminFurniture.tsx"),
      "utf-8"
    );

    expect(furnitureContent).toContain("expandedId");
    expect(furnitureContent).toContain("ChevronDown");
  });

  it("should display userName and memberNo", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const furnitureContent = fs.readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminFurniture.tsx"),
      "utf-8"
    );

    expect(furnitureContent).toContain("o.userName");
    expect(furnitureContent).toContain("o.memberNo");
  });

  it("should show quotedPrice field", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const furnitureContent = fs.readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminFurniture.tsx"),
      "utf-8"
    );

    expect(furnitureContent).toContain("quotedPrice");
    expect(furnitureContent).toContain("報價");
  });
});
