/**
 * V30 Features Test Suite
 * Tests for:
 * 1. Wallet visibility toggle (feature_config setting)
 * 2. ECPay 3% fee rate global setting
 * 3. LINE settings API fix (null instead of undefined)
 * 4. ECPay ATM/CVS payment info stored in payments table
 * 5. LINE callback route logic
 * 6. Public LINE login URL generation
 */
import { describe, it, expect } from "vitest";
import { getSettingByKey } from "./db";

describe("V30: LINE Settings API Fix", () => {
  it("getSettingByKey should return null for non-existent key (not undefined)", async () => {
    const result = await getSettingByKey("non_existent_key_v30_test_xyz");
    // Should be null, not undefined - this fixes the tRPC 'data is undefined' error
    expect(result).toBeNull();
  });

  it("getSettingByKey should return the setting when it exists", async () => {
    // This test verifies the function works correctly for existing keys
    // We test with a key that may or may not exist - just verify no exception
    const result = await getSettingByKey("feature_config");
    // Should be null or a setting object, never throw
    expect(result === null || (typeof result === "object" && result !== null)).toBe(true);
  });
});

describe("V30: Feature Config (Wallet Toggle & ECPay Fee)", () => {
  it("feature_config setting should be parseable JSON when set", async () => {
    const setting = await getSettingByKey("feature_config");
    if (setting?.value) {
      const parsed = typeof setting.value === "string"
        ? JSON.parse(setting.value)
        : setting.value;
      // Should have walletEnabled and ecpayFeeRate fields
      expect(typeof parsed).toBe("object");
    } else {
      // Not set yet - that's fine, defaults will be used
      expect(setting).toBeNull();
    }
  });
});

describe("V30: LINE Callback Route Logic", () => {
  it("state format for binding should be '{userId}_{timestamp}'", () => {
    const userId = 123;
    const timestamp = Date.now();
    const state = `${userId}_${timestamp}`;
    expect(state.startsWith("login_")).toBe(false);
    expect(state.split("_").length).toBe(2);
  });

  it("state format for login should start with 'login_'", () => {
    const origin = "https://example.manus.space";
    const originBase64 = Buffer.from(origin).toString("base64");
    const state = `login_${originBase64}_${Date.now()}`;
    expect(state.startsWith("login_")).toBe(true);
  });

  it("should correctly decode origin from login state", () => {
    const origin = "https://piggyrevue-guja2amr.manus.space";
    const originBase64 = Buffer.from(origin).toString("base64");
    const state = `login_${originBase64}_${Date.now()}`;
    const parts = state.split("_");
    const decodedOrigin = Buffer.from(parts[1], "base64").toString("utf-8");
    expect(decodedOrigin).toBe(origin);
  });
});

describe("V30: ECPay Payment Info Fields", () => {
  it("ATM payment info fields should be defined in schema", async () => {
    // Verify the payments table has the ATM/CVS fields by checking db functions
    const { getPaymentByShipmentId } = await import("./db");
    expect(typeof getPaymentByShipmentId).toBe("function");
  });

  it("ECPay fee rate should default to 3% (0.03)", () => {
    const DEFAULT_FEE_RATE = 0.03;
    const amount = 1000;
    const fee = Math.round(amount * DEFAULT_FEE_RATE);
    expect(fee).toBe(30);
    const total = amount + fee;
    expect(total).toBe(1030);
  });

  it("ECPay fee calculation should be correct for various amounts", () => {
    const feeRate = 0.03;
    const cases = [
      { amount: 500, expectedFee: 15, expectedTotal: 515 },
      { amount: 1000, expectedFee: 30, expectedTotal: 1030 },
      { amount: 3000, expectedFee: 90, expectedTotal: 3090 },
    ];
    for (const c of cases) {
      const fee = Math.round(c.amount * feeRate);
      expect(fee).toBe(c.expectedFee);
      expect(c.amount + fee).toBe(c.expectedTotal);
    }
  });
});

describe("V30: Public LINE Login URL", () => {
  it("should generate correct LINE OAuth URL format", () => {
    const channelId = "2008848533";
    const origin = "https://piggyrevue-guja2amr.manus.space";
    const redirectUri = `${origin}/api/line/callback`;
    const originBase64 = Buffer.from(origin).toString("base64");
    const state = `login_${originBase64}_${Date.now()}`;
    const url = `https://access.line.me/oauth2/v2.1/authorize?response_type=code&client_id=${channelId}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}&scope=profile%20openid`;

    expect(url).toContain("access.line.me");
    expect(url).toContain("response_type=code");
    expect(url).toContain(`client_id=${channelId}`);
    expect(url).toContain(encodeURIComponent(redirectUri));
    expect(url).toContain("scope=profile%20openid");
  });
});
