import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => readFileSync(path.join(root, relativePath), "utf8");

describe("V293 production LINE custom-domain callback", () => {
  it("讓原生授權 URL 與 token exchange 共用 run-piggy.com 的精確 HTTPS callback", () => {
    const publicRouter = read("server/routers/public.ts");
    const callback = read("server/lineCallback.ts");

    expect(publicRouter).toContain('"https://run-piggy.com"');
    expect(publicRouter).toContain("`${origin}/api/line/callback`");
    expect(callback).toContain('origin = isStagingMode\n        ? "https://runpiggy-staging.onrender.com"\n        : "https://run-piggy.com"');
    expect(callback).toContain("const redirectUri = `${origin}/api/line/callback`");
  });

  it("保留 staging 隔離 callback，且不將 www 轉址網域當成 LINE 的精確 redirect URI", () => {
    const publicRouter = read("server/routers/public.ts");

    expect(publicRouter).toContain('"https://runpiggy-staging.onrender.com"');
    expect(publicRouter).not.toContain("https://www.run-piggy.com/api/line/callback");
  });
});
