import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const source = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");

describe("V81 tRPC security regression", () => {
  it("uses signed httpOnly state bound to the impersonated target", () => {
    const file = source("server/routers/impersonate.ts");
    expect(file).toContain("crypto.timingSafeEqual");
    expect(file).toContain("targetUserId: targetUser.id");
    expect(file).toContain("state.targetUserId !== ctx.user.id");
    expect(file).toContain("httpOnly");
    expect(file).not.toContain("httpOnly: false");
  });

  it("enforces package ownership before exposing box data", () => {
    const file = source("server/routers/packageBoxes.ts");
    expect(file).toContain("assertCanReadPackageBoxes");
    expect(file).toContain("pkg.userId === user.id");
    expect(file).toContain("無權限查看此包裹分箱資料");
  });

  it("rate-limits public estimates and removes client membership discount input", () => {
    const file = source("server/routers/calculator.ts");
    expect(file).toContain('createRateLimitedProcedure("calculator_quote", 60, 60_000)');
    expect(file).toContain("calculateSea: publicQuoteProcedure");
    expect(file).toContain("calculateSeaExpress: publicQuoteProcedure");
    expect(file).toContain("getQuote: adminProcedure");
    expect(file).not.toContain("input.userLevel");
  });

  it("uses internal invoice IDs and ownership checks for customer external queries", () => {
    const file = source("server/routers/invoice.ts");
    expect(file).toContain("invoiceId: z.number().int().positive()");
    expect(file).toContain("invoice.userId !== ctx.user.id");
  });

  it("protects assigned shipment packages, OAuth origins, atomic approvals and bounded admin inputs", () => {
    const packageAdmin = source("server/routers/admin/packages.ts");
    const line = source("server/routers/line.ts");
    const db = source("server/db.ts");
    const admin = source("server/routers/admin/index.ts");
    expect(packageAdmin).toContain("包裹已加入集運單，無法直接重新歸戶");
    expect(line).toContain("assertAllowedOrigin(input.origin)");
    expect(db).toContain("approveWalletTransaction");
    expect(db).toContain('eq(transactions.status, "PENDING")');
    expect(admin).toContain("approveWalletTransaction(input.id)");
    expect(admin).toContain("z.number().finite().positive()");
    expect(admin).not.toContain("targetFilter: z.any()");
  });
});
