import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(resolve(__dirname, "routers/public.ts"), "utf-8");

describe("V70：公開登入端點安全", () => {
  it("舊版 emailDirectLogin 不得在未驗證 OTP 或密碼時建立登入 session", () => {
    const start = source.indexOf("emailDirectLogin: publicProcedure");
    const end = source.indexOf("// Staging-only test login", start);
    const endpoint = source.slice(start, end);

    expect(endpoint).toContain('code: "FORBIDDEN"');
    expect(endpoint).toContain("此登入方式已停用");
    expect(endpoint).not.toContain("sdk.createSessionToken");
    expect(endpoint).not.toContain("ctx.res.cookie");
    expect(endpoint).not.toContain("upsertUser(");
  });

  it("安全 Email 登入仍保留 OTP 驗證並在驗證成功後才建立 session", () => {
    const otpStart = source.indexOf("verifyOtp: publicProcedure");
    const otpEnd = source.indexOf("emailDirectLogin: publicProcedure", otpStart);
    const otpEndpoint = source.slice(otpStart, otpEnd);

    expect(otpEndpoint).toContain("emailOtps.otp");
    expect(otpEndpoint).toContain("emailOtps.used, false");
    expect(otpEndpoint).toContain("sdk.createSessionToken");
  });
});
