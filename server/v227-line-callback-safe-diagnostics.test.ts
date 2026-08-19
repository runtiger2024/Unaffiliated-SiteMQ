import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V227 LINE callback 安全診斷", () => {
  const source = fs.readFileSync("/home/ubuntu/piggy-code-review/server/lineCallback.ts", "utf8");

  it("保留 LINE token、profile 與 App handoff 的明確錯誤分流", () => {
    expect(source).toContain('redirectAppOrWebError("token_failed")');
    expect(source).toContain('redirectAppOrWebError("profile_failed")');
    expect(source).toContain('redirectAppOrWebError("handoff_failed")');
    expect(source).toContain('redirectAppOrWebError("binding_handoff_failed")');
    expect(source).toContain("completeAppOAuthState");
  });

  it("unexpected 日誌只輸出流程分類、階段與錯誤類型", () => {
    expect(source).toContain('const callbackFlow = !state ? "missing_state"');
    expect(source).toContain('let stage = "request"');
    expect(source).toContain('stage = "configuration"');
    expect(source).toContain('stage = "token_exchange"');
    expect(source).toContain('stage = "profile"');
    expect(source).toContain('stage = "app_handoff"');
    expect(source).toContain('console.error("[LINE Callback] Unexpected error", {');
    expect(source).toContain("callbackFlow,");
    expect(source).toContain("errorType: error instanceof Error ? error.name : \"unknown\"");
  });

  it("不將授權碼、state、token、LINE ID 或姓名插入登入結果日誌", () => {
    expect(source).toContain('console.log("[LINE Callback] Login completed", { callbackFlow })');
    expect(source).toContain('console.log("[LINE Callback] Binding completed", { callbackFlow })');
    expect(source).not.toContain("LINE Login success for user ${user.id}");
    expect(source).not.toContain("Binding success: user ${bindUserId}");
    expect(source).not.toContain('console.error("[LINE Callback] Unexpected error:", error)');
  });
});
