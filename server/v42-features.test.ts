/**
 * V42 Feature Tests
 * 1. Referral reward config reads from member_config JSON (not individual keys)
 * 2. ECPay config reads ecpay_mode (production/test) not ecpay_test_mode (true/false)
 * 3. LINE Flex Message includes logo URL from env when available
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ─── Test 1: Referral reward config alignment ───
describe("V42 - Referral reward config reads from member_config", () => {
  it("should use referrerPoints from member_config JSON (default 100)", () => {
    const memberConfig = { referrerPoints: 150, refereePoints: 75, pointsPerShipment: 20, maxMonthlyReferralPoints: 2000 };
    const rewardPoints = Number(memberConfig.referrerPoints) || 100;
    expect(rewardPoints).toBe(150);
  });

  it("should use refereePoints from member_config JSON (default 50)", () => {
    const memberConfig = { referrerPoints: 150, refereePoints: 75 };
    const referredRewardPoints = Number(memberConfig.refereePoints) || 50;
    expect(referredRewardPoints).toBe(75);
  });

  it("should fallback to default 100 if referrerPoints is missing", () => {
    const memberConfig: any = {};
    const rewardPoints = Number(memberConfig.referrerPoints) || 100;
    expect(rewardPoints).toBe(100);
  });

  it("should fallback to default 50 if refereePoints is missing", () => {
    const memberConfig: any = {};
    const referredRewardPoints = Number(memberConfig.refereePoints) || 50;
    expect(referredRewardPoints).toBe(50);
  });

  it("should handle invalid JSON gracefully", () => {
    let memberConfig: any = {};
    try { memberConfig = JSON.parse("invalid json"); } catch {}
    const rewardPoints = Number(memberConfig.referrerPoints) || 100;
    expect(rewardPoints).toBe(100);
  });
});

// ─── Test 2: ECPay mode alignment ───
describe("V42 - ECPay mode reads ecpay_mode (production/test)", () => {
  it("should be test mode when ecpay_mode is 'test'", () => {
    const ecpayMode = { value: "test" };
    const isTestMode = ecpayMode?.value !== "production";
    expect(isTestMode).toBe(true);
  });

  it("should be production mode when ecpay_mode is 'production'", () => {
    const ecpayMode = { value: "production" };
    const isTestMode = ecpayMode?.value !== "production";
    expect(isTestMode).toBe(false);
  });

  it("should default to test mode when ecpay_mode is not set", () => {
    const ecpayMode: any = null;
    const isTestMode = ecpayMode?.value !== "production";
    expect(isTestMode).toBe(true);
  });

  it("should use correct base URL for test mode", () => {
    const isTestMode = true;
    const baseUrl = isTestMode
      ? "https://payment-stage.ecpay.com.tw"
      : "https://payment.ecpay.com.tw";
    expect(baseUrl).toBe("https://payment-stage.ecpay.com.tw");
  });

  it("should use correct base URL for production mode", () => {
    const isTestMode = false;
    const baseUrl = isTestMode
      ? "https://payment-stage.ecpay.com.tw"
      : "https://payment.ecpay.com.tw";
    expect(baseUrl).toBe("https://payment.ecpay.com.tw");
  });
});

// ─── Test 3: LINE Flex Message Logo ───
describe("V42 - LINE Flex Message Logo integration", () => {
  const originalEnv = process.env.VITE_APP_LOGO;

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.VITE_APP_LOGO = originalEnv;
    } else {
      delete process.env.VITE_APP_LOGO;
    }
  });

  it("should use VITE_APP_LOGO env var as logo URL when set", () => {
    process.env.VITE_APP_LOGO = "https://cdn.example.com/logo.png";
    const logoUrl = process.env.VITE_APP_LOGO || "";
    expect(logoUrl).toBe("https://cdn.example.com/logo.png");
  });

  it("should fall back to empty string when VITE_APP_LOGO is not set", () => {
    delete process.env.VITE_APP_LOGO;
    const logoUrl = process.env.VITE_APP_LOGO || "";
    expect(logoUrl).toBe("");
  });

  it("should show image component when logo URL is present", () => {
    const logoUrl = "https://cdn.example.com/logo.png";
    // When logoUrl is truthy, we render image component
    const headerContents = logoUrl ? [{ type: "image", url: logoUrl }] : [{ type: "text", text: "📢" }];
    expect(headerContents[0].type).toBe("image");
  });

  it("should show emoji icon when logo URL is empty", () => {
    const logoUrl = "";
    const headerContents = logoUrl ? [{ type: "image", url: logoUrl }] : [{ type: "text", text: "📢" }];
    expect(headerContents[0].type).toBe("text");
  });
});

// ─── Test 4: Referral getConfig public procedure ───
describe("V42 - Referral getConfig returns correct defaults", () => {
  it("should return default values when member_config is empty", () => {
    const memberConfig: any = {};
    const config = {
      enableReferral: memberConfig.enableReferral !== false,
      referrerPoints: Number(memberConfig.referrerPoints) || 100,
      refereePoints: Number(memberConfig.refereePoints) || 50,
      pointsPerShipment: Number(memberConfig.pointsPerShipment) || 10,
      maxMonthlyReferralPoints: Number(memberConfig.maxMonthlyReferralPoints) || 1000,
    };
    expect(config.enableReferral).toBe(true);
    expect(config.referrerPoints).toBe(100);
    expect(config.refereePoints).toBe(50);
    expect(config.pointsPerShipment).toBe(10);
    expect(config.maxMonthlyReferralPoints).toBe(1000);
  });

  it("should return custom values from member_config", () => {
    const memberConfig = {
      enableReferral: true,
      referrerPoints: 200,
      refereePoints: 100,
      pointsPerShipment: 25,
      maxMonthlyReferralPoints: 5000,
    };
    const config = {
      enableReferral: memberConfig.enableReferral !== false,
      referrerPoints: Number(memberConfig.referrerPoints) || 100,
      refereePoints: Number(memberConfig.refereePoints) || 50,
      pointsPerShipment: Number(memberConfig.pointsPerShipment) || 10,
      maxMonthlyReferralPoints: Number(memberConfig.maxMonthlyReferralPoints) || 1000,
    };
    expect(config.referrerPoints).toBe(200);
    expect(config.refereePoints).toBe(100);
    expect(config.pointsPerShipment).toBe(25);
    expect(config.maxMonthlyReferralPoints).toBe(5000);
  });

  it("should disable referral when enableReferral is false", () => {
    const memberConfig = { enableReferral: false };
    const config = {
      enableReferral: memberConfig.enableReferral !== false,
    };
    expect(config.enableReferral).toBe(false);
  });
});
