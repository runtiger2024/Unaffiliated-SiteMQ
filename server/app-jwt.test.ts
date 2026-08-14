import { describe, expect, it } from "vitest";

describe("App JWT 基礎契約", () => {
  it("設計檔要求 access token 綁定 mobile audience 且 refresh token 僅儲存雜湊", async () => {
    const source = await import("node:fs/promises").then((fs) => fs.readFile(new URL("./_core/appJwt.ts", import.meta.url), "utf8"));
    expect(source).toContain('const APP_AUDIENCE = "runpiggy-mobile"');
    expect(source).toContain("jwtVerify(token, secret(), { algorithms: [\"HS256\"], audience: APP_AUDIENCE })");
    expect(source).toContain('crypto.createHash("sha256")');
    expect(source).toContain("ACCESS_TOKEN_TTL_SECONDS = 15 * 60");
  });
});
