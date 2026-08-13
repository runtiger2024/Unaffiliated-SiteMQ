import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const clientPackagesRouter = readFileSync(resolve(__dirname, "routers/packages.ts"), "utf-8");
const adminPackagesRouter = readFileSync(resolve(__dirname, "routers/admin/packages.ts"), "utf-8");

describe("packages.delete：客戶端刪除權限", () => {
  it("客戶端 delete procedure 受 protectedProcedure 保護", () => {
    const start = clientPackagesRouter.indexOf("delete: protectedProcedure");
    expect(start).toBeGreaterThan(-1);
  });

  it("僅允許包裹擁有人進行刪除", () => {
    const start = clientPackagesRouter.indexOf("delete: protectedProcedure");
    const body = clientPackagesRouter.slice(start, start + 1200);
    expect(body).toContain("pkg.userId !== ctx.user.id");
    expect(body).toContain('message: "包裹不存在"');
  });

  it("客戶只可刪除 PENDING 包裹，其他狀態需由管理端處理", () => {
    const start = clientPackagesRouter.indexOf("delete: protectedProcedure");
    const body = clientPackagesRouter.slice(start, start + 1200);
    expect(body).toContain('pkg.status !== "PENDING"');
    expect(body).toContain("僅待入庫狀態的包裹可由客戶刪除");
    expect(body).toContain("await deletePackage(input.id)");
  });
});

describe("admin.packages.delete：管理員刪除權限", () => {
  it("管理端 delete procedure 受 adminProcedure 保護", () => {
    const start = adminPackagesRouter.indexOf("delete: adminProcedure");
    expect(start).toBeGreaterThan(-1);
  });

  it("管理端刪除前驗證包裹存在，並可刪除任意狀態包裹", () => {
    const start = adminPackagesRouter.indexOf("delete: adminProcedure");
    const body = adminPackagesRouter.slice(start, start + 1000);
    expect(body).toContain("const pkg = await getPackageById(input.id)");
    expect(body).toContain('message: "包裹不存在"');
    expect(body).toContain("await deletePackage(input.id)");
  });
});
