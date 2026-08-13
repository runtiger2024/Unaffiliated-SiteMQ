import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(resolve(__dirname, "routers/public.ts"), "utf-8");

describe("V71：Email OTP 濫用防護", () => {
  it("sendOtp 正規化 Email 並以最新 OTP 建立一分鐘冷卻限制", () => {
    const start = source.indexOf("sendOtp: publicProcedure");
    const end = source.indexOf("verifyOtp: publicProcedure", start);
    const endpoint = source.slice(start, end);

    expect(endpoint).toContain("const email = input.email.trim().toLowerCase()");
    expect(endpoint).toContain("const cooldownMs = 60 * 1000");
    expect(endpoint).toContain("orderBy(desc(emailOtps.createdAt))");
    expect(endpoint).toContain('code: "TOO_MANY_REQUESTS"');
    expect(endpoint).toContain("retryAfterSeconds");
  });

  it("verifyOtp 使用相同的正規化 Email 查找驗證碼與帳號", () => {
    const start = source.indexOf("verifyOtp: publicProcedure");
    const end = source.indexOf("emailDirectLogin: publicProcedure", start);
    const endpoint = source.slice(start, end);

    expect(endpoint).toContain("const email = input.email.trim().toLowerCase()");
    expect(endpoint).toContain("eq(emailOtps.email, email)");
    expect(endpoint).toContain("const openId = `email:${email}`");
  });
});
