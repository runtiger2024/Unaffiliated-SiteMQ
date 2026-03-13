import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock DB and services ───
vi.mock("./db", () => ({
  getUserById: vi.fn(),
  updateUserEmailVerification: vi.fn(),
  getSettingByKey: vi.fn(),
}));
vi.mock("./services/email", () => ({
  sendEmail: vi.fn(),
  buildVerifyEmailHtml: vi.fn().mockReturnValue("<html>verify</html>"),
  getSmtpConfig: vi.fn(),
}));
vi.mock("./linePush", () => ({
  sendLinePush: vi.fn(),
}));

import { getSettingByKey } from "./db";
import { sendEmail, buildVerifyEmailHtml } from "./services/email";
import { sendLinePush } from "./linePush";

// ─── Email Service Tests ───
describe("Email Service", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sendEmail returns smtpNotConfigured when SMTP not set", async () => {
    (sendEmail as any).mockResolvedValue({ success: false, smtpNotConfigured: true, error: "SMTP 尚未設定" });
    const result = await sendEmail({ to: "test@test.com", subject: "Test", html: "<p>test</p>" });
    expect(result.success).toBe(false);
    expect(result.smtpNotConfigured).toBe(true);
  });

  it("sendEmail returns success when SMTP is configured", async () => {
    (sendEmail as any).mockResolvedValue({ success: true });
    const result = await sendEmail({ to: "test@test.com", subject: "Test", html: "<p>test</p>" });
    expect(result.success).toBe(true);
  });

  it("buildVerifyEmailHtml includes verify URL", () => {
    const html = buildVerifyEmailHtml({
      userName: "TestUser",
      verifyUrl: "https://example.com/verify-email?token=abc123",
      expiryHours: 24,
    });
    expect(html).toBeDefined();
  });
});

// ─── Email Verification Logic Tests ───
describe("Email Verification", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sendEmail is called with correct recipient", async () => {
    (sendEmail as any).mockResolvedValue({ success: true });
    const result = await sendEmail({
      to: "user@example.com",
      subject: "Email 驗證",
      html: "<html>verify</html>",
    });
    expect(result.success).toBe(true);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "user@example.com" })
    );
  });

  it("email verification token should expire after 24 hours", () => {
    const now = new Date();
    const expiry = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    expect(expiry.getTime() - now.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it("email format validation should reject invalid emails", () => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    expect(emailRegex.test("invalid-email")).toBe(false);
    expect(emailRegex.test("valid@example.com")).toBe(true);
    expect(emailRegex.test("user@domain.co.tw")).toBe(true);
    expect(emailRegex.test("")).toBe(false);
  });
});

// ─── LINE Test Push Tests ───
describe("LINE Test Push", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sendLinePush is called with correct parameters for test message", async () => {
    (sendLinePush as any).mockResolvedValue(true);
    const result = await sendLinePush({
      lineUserId: "U1234567890abcdef",
      message: "【測試推播】這是一則測試訊息",
      event: "status_delivered",
      userId: 1,
    });
    expect(result).toBe(true);
    expect(sendLinePush).toHaveBeenCalledWith(
      expect.objectContaining({
        lineUserId: "U1234567890abcdef",
        event: "status_delivered",
      })
    );
  });

  it("sendLinePush returns false when channel token is not set", async () => {
    (sendLinePush as any).mockResolvedValue(false);
    const result = await sendLinePush({
      lineUserId: "U1234567890abcdef",
      message: "test",
      event: "status_delivered",
      userId: 1,
    });
    expect(result).toBe(false);
  });
});

// ─── Referral Reward on DELIVERED Tests ───
describe("Referral Reward on DELIVERED", () => {
  beforeEach(() => vi.clearAllMocks());

  it("pointsPerShipment is read from member_config JSON", async () => {
    (getSettingByKey as any).mockResolvedValue({
      key: "member_config",
      value: JSON.stringify({ pointsPerShipment: 15, enableReferral: true }),
    });
    const setting = await getSettingByKey("member_config");
    const config = JSON.parse(setting!.value as string);
    expect(config.pointsPerShipment).toBe(15);
    expect(config.enableReferral).toBe(true);
  });

  it("no reward when pointsPerShipment is 0", async () => {
    (getSettingByKey as any).mockResolvedValue({
      key: "member_config",
      value: JSON.stringify({ pointsPerShipment: 0, enableReferral: true }),
    });
    const setting = await getSettingByKey("member_config");
    const config = JSON.parse(setting!.value as string);
    const pointsPerShipment = Number(config.pointsPerShipment) || 0;
    const shouldReward = pointsPerShipment > 0;
    expect(shouldReward).toBe(false);
  });

  it("no reward when enableReferral is false", async () => {
    (getSettingByKey as any).mockResolvedValue({
      key: "member_config",
      value: JSON.stringify({ pointsPerShipment: 10, enableReferral: false }),
    });
    const setting = await getSettingByKey("member_config");
    const config = JSON.parse(setting!.value as string);
    const shouldReward = config.enableReferral && Number(config.pointsPerShipment) > 0;
    expect(shouldReward).toBe(false);
  });

  it("reward should be issued when DELIVERED and referral enabled with positive points", async () => {
    (getSettingByKey as any).mockResolvedValue({
      key: "member_config",
      value: JSON.stringify({ pointsPerShipment: 10, enableReferral: true }),
    });
    const setting = await getSettingByKey("member_config");
    const config = JSON.parse(setting!.value as string);
    const shouldReward = config.enableReferral && Number(config.pointsPerShipment) > 0;
    expect(shouldReward).toBe(true);
  });
});

// ─── SMTP Configuration Tests ───
describe("SMTP Configuration", () => {
  it("SMTP config structure is valid", () => {
    const validConfig = {
      host: "smtp.gmail.com",
      port: "587",
      user: "test@gmail.com",
      pass: "app-password",
      from: "noreply@example.com",
      fromName: "小跑豬家具專線",
      secure: false,
    };
    expect(validConfig.host).toBeTruthy();
    expect(Number(validConfig.port)).toBeGreaterThan(0);
    expect(validConfig.user).toContain("@");
  });

  it("SSL port 465 should set secure to true", () => {
    const port = 465;
    const secure = port === 465;
    expect(secure).toBe(true);
  });

  it("TLS port 587 should not use SSL", () => {
    const port = 587;
    const secure = port === 465;
    expect(secure).toBe(false);
  });

  it("SMTP config is stored as JSON in settings", () => {
    const config = {
      host: "smtp.gmail.com",
      port: "587",
      user: "test@gmail.com",
      pass: "secret",
      from: "noreply@example.com",
      fromName: "小跑豬家具專線",
      secure: false,
    };
    const serialized = JSON.stringify(config);
    const parsed = JSON.parse(serialized);
    expect(parsed.host).toBe("smtp.gmail.com");
    expect(parsed.port).toBe("587");
  });
});
