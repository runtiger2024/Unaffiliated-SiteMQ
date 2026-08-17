import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("V162 Google OAuth configuration readiness", () => {
  it("keeps the Google flow unavailable until the production configuration fetch has settled", () => {
    const login = source("../piggy-mobile/app/login.tsx");
    expect(login).toContain("const [googleConfigReady, setGoogleConfigReady] = useState(false)");
    expect(login).toContain(".finally(() => { if (active) setGoogleConfigReady(true); });");
    expect(login).toContain("const googleLoginReady = googleConfigReady && !!googleRequest && !!googleDiscovery && !!googleClientId");
  });

  it("distinguishes an in-flight configuration fetch from a genuinely incomplete OAuth setup", () => {
    const login = source("../piggy-mobile/app/login.tsx");
    expect(login).toContain('setError("正在載入 Google 登入設定，請稍候再試。");');
    expect(login).toContain("if (!googleLoginReady || !googleRequest || !googleDiscovery || !googleClientId)");
  });
});
