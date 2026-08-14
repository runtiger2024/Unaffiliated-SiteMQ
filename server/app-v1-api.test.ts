import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";

describe("App v1 API 契約", () => {
  it("提供版本化 user-bound 端點與統一 envelope", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.use("/api/v1"');
    expect(source).toContain('res.json({ data, error: null, meta })');
    expect(source).toContain('"/api/v1/me"');
    expect(source).toContain('"/api/v1/packages"');
    expect(source).toContain('"/api/v1/shipments"');
    expect(source).toContain('"/api/v1/wallet"');
    expect(source).toContain("Math.min(100");
    expect(source).toContain("verifyAppAccessToken");
  });
});
