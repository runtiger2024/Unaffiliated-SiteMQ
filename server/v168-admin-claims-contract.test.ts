import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V168 管理端待審核無主認領工作台契約", () => {
  it("App 清單、審核與補件動作完全重用既有 admin packages procedure", () => {
    const api = read("../piggy-admin-mobile/src/admin/adminApi.ts");
    const screen = read("../piggy-admin-mobile/app/admin/claims.tsx");
    const router = read("server/routers/admin/packages.ts");
    expect(api).toContain('pendingPackageClaims: () => call<Array<Record<string, any>>>("admin.packages.listPendingReview"');
    expect(screen).toContain("adminApi.reviewPackageClaim");
    expect(screen).toContain("要求客戶補件");
    expect(screen).toContain("核准並設定計價類別");
    expect(router).toContain("listPendingReview: adminProcedure");
    expect(router).toContain("reviewClaim: adminProcedure");
  });

  it("管理端總覽待處理提醒與快速入口會導向專用審核頁", () => {
    const dashboard = read("../piggy-admin-mobile/app/admin/dashboard.tsx");
    expect(dashboard).toContain('["待審核無主認領", "/admin/claims"');
    expect(dashboard).toContain('pendingClaims: "/admin/claims"');
    expect(dashboard).toContain('unclaimedPackages: "/admin/claims"');
  });
});
