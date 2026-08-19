import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const publicRouterPath = path.resolve(import.meta.dirname, "routers/public.ts");

describe("V152 - LINE 原生 App callback HTTPS origin", () => {
  it("僅使用明確信任的 production 自訂網域與 staging HTTPS origin，不從 req.protocol 推導", () => {
    const source = fs.readFileSync(publicRouterPath, "utf8");
    expect(source).toContain('"https://runpiggy-staging.onrender.com"');
    expect(source).toContain('"https://run-piggy.com"');
    expect(source).not.toContain('"https://runpiggy-api.onrender.com"');
    expect(source).toContain("getTrustedLineAppCallbackOrigin()");
    expect(source).not.toContain('const origin = `${ctx.req.protocol}://${ctx.req.get("host")}`');
  });

  it("LINE 授權網址仍使用 HTTPS callback，深連結僅由短效 state 決定", () => {
    const source = fs.readFileSync(publicRouterPath, "utf8");
    const lineProcedure = source.slice(source.indexOf("lineAppLoginUrl:"), source.indexOf("// iOS 原生 Sign in with Apple"));
    expect(source).toContain('redirectUri: input.redirectUri ?? (input.app === "admin" ? "piggy-admin://auth/complete" : "piggy://auth/complete")');
    expect(lineProcedure).toContain("`${origin}/api/line/callback`");
    expect(lineProcedure).toContain("state=app_${state}");
    expect(lineProcedure).not.toContain("appTokens");
  });
});
