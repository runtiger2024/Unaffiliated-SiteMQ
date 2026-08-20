import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const apiRoute = readFileSync("/home/ubuntu/piggy-code-review/server/appApiRoute.ts", "utf8");
const clientApi = readFileSync("/home/ubuntu/piggy-mobile/src/api/client.ts", "utf8");
const home = readFileSync("/home/ubuntu/piggy-mobile/app/index.tsx", "utf8");
const emailSetup = readFileSync("/home/ubuntu/piggy-mobile/app/email-setup.tsx", "utf8");

describe("V323：客戶端失敗診斷隱私契約", () => {
  it("診斷端點只接受固定階段、端點代號、狀態與錯誤類型", () => {
    expect(apiRoute).toContain('appApiRouter.post("/api/app-diagnostics"');
    expect(apiRoute).toContain("appDiagnosticStages.has(stage)");
    expect(apiRoute).toContain('/^[a-z_]{2,48}$/.test(endpoint)');
    expect(apiRoute).toContain('console.warn("[app-diagnostic]", { stage, endpoint, errorKind, status })');
  });

  it("客戶端診斷不得傳遞錯誤訊息、token 或會員識別資料", () => {
    const diagnostic = clientApi.slice(clientApi.indexOf("export const appDiagnostics"), clientApi.indexOf("export const appAuth ="));
    expect(diagnostic).toContain("stage, endpoint, status, errorKind");
    expect(diagnostic).toContain("Deliberately do not send error.message");
    expect(diagnostic).not.toContain("accessToken");
    expect(diagnostic).not.toContain("refreshToken");
  });

  it("Email 補件與首頁會員讀取均會送出可辨識的安全階段代號", () => {
    expect(emailSetup).toContain('appDiagnostics.report("email_setup_profile", "me", error)');
    expect(home).toContain('appDiagnostics.report("home_me", "me", error)');
    expect(home).toContain('appDiagnostics.report(stage, endpoint, result.reason)');
  });
});
