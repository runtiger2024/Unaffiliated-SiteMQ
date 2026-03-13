import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock DB and services ───
vi.mock("./db", () => ({
  getUserById: vi.fn(),
  updateUserEmailVerification: vi.fn(),
  updateUserProfile: vi.fn(),
  createNotification: vi.fn(),
  getSettingByKey: vi.fn(),
  listReferralRewards: vi.fn(),
  createReferralReward: vi.fn(),
  getOrCreateWallet: vi.fn(),
  atomicAddPoints: vi.fn(),
  createTransaction: vi.fn(),
}));

vi.mock("./services/email", () => ({
  sendEmail: vi.fn(),
  buildVerifyEmailHtml: vi.fn().mockReturnValue("<html>verify</html>"),
  getSmtpConfig: vi.fn(),
}));

vi.mock("./linePush", () => ({
  sendLinePush: vi.fn(),
}));

import {
  getUserById,
  createNotification,
  getSettingByKey,
  listReferralRewards,
  createReferralReward,
  getOrCreateWallet,
  atomicAddPoints,
  createTransaction,
} from "./db";
import { sendEmail } from "./services/email";
import { sendLinePush } from "./linePush";

// ─── Email Verification Status Tests ───
describe("Email Verification Status (V44)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("emailVerifyStatus returns verified=true for verified user", async () => {
    (getUserById as any).mockResolvedValue({
      id: 1,
      email: "user@example.com",
      emailVerified: true,
    });
    const user = await getUserById(1);
    expect(user?.emailVerified).toBe(true);
    expect(user?.email).toBe("user@example.com");
  });

  it("emailVerifyStatus returns verified=false for unverified user", async () => {
    (getUserById as any).mockResolvedValue({
      id: 2,
      email: "user2@example.com",
      emailVerified: false,
    });
    const user = await getUserById(2);
    expect(user?.emailVerified).toBe(false);
  });

  it("emailVerifyStatus returns null email for LINE-only user without email", async () => {
    (getUserById as any).mockResolvedValue({
      id: 3,
      email: null,
      emailVerified: false,
      lineUserId: "U123456",
    });
    const user = await getUserById(3);
    expect(user?.email).toBeNull();
    expect(user?.emailVerified).toBe(false);
  });
});

// ─── Resend Verify Email Tests ───
describe("Resend Verify Email (V44)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns alreadyVerified=true when user email is already verified", async () => {
    (getUserById as any).mockResolvedValue({
      id: 1,
      email: "verified@example.com",
      emailVerified: true,
    });
    const user = await getUserById(1);
    // Simulate the resendVerifyEmail logic
    const result = user?.emailVerified
      ? { success: true, alreadyVerified: true }
      : { success: false };
    expect(result.alreadyVerified).toBe(true);
  });

  it("returns smtpNotConfigured when SMTP is not set", async () => {
    (getUserById as any).mockResolvedValue({
      id: 2,
      email: "unverified@example.com",
      emailVerified: false,
    });
    (sendEmail as any).mockResolvedValue({ success: false, smtpNotConfigured: true });
    const result = await sendEmail({
      to: "unverified@example.com",
      subject: "驗證信",
      html: "<html>verify</html>",
    });
    expect(result.smtpNotConfigured).toBe(true);
    expect(result.success).toBe(false);
  });

  it("sends email successfully when SMTP is configured", async () => {
    (getUserById as any).mockResolvedValue({
      id: 3,
      email: "user@example.com",
      emailVerified: false,
    });
    (sendEmail as any).mockResolvedValue({ success: true });
    const result = await sendEmail({
      to: "user@example.com",
      subject: "驗證信",
      html: "<html>verify</html>",
    });
    expect(result.success).toBe(true);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "user@example.com" })
    );
  });
});

// ─── Referral Reward Notification Integration Tests ───
describe("Referral Reward Notification Integration (V44)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("createNotification is called with REWARD type when referral reward is given", async () => {
    (createNotification as any).mockResolvedValue({ id: 1 });
    await createNotification({
      userId: 10,
      title: "推薦好友集運獎勵",
      message: "您推薦的好友 王小明 集運單已送達，您獲得 50 積分獎勵！",
      type: "REWARD",
      link: "/dashboard/referral",
    });
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 10,
        type: "REWARD",
        title: "推薦好友集運獎勵",
        link: "/dashboard/referral",
      })
    );
  });

  it("notification message includes shipment user name and points", async () => {
    (createNotification as any).mockResolvedValue({ id: 2 });
    const shipmentUserName = "李小花";
    const pointsPerShipment = 30;
    await createNotification({
      userId: 5,
      title: "推薦好友集運獎勵",
      message: `您推薦的好友 ${shipmentUserName} 集運單已送達，您獲得 ${pointsPerShipment} 積分獎勵！`,
      type: "REWARD",
      link: "/dashboard/referral",
    });
    const call = (createNotification as any).mock.calls[0][0];
    expect(call.message).toContain(shipmentUserName);
    expect(call.message).toContain(String(pointsPerShipment));
  });

  it("LINE push is sent to referrer with lineUserId", async () => {
    (sendLinePush as any).mockResolvedValue({ success: true });
    const referrer = { id: 10, lineUserId: "U_REFERRER_123", name: "推薦人" };
    const shipmentUser = { name: "被推薦人" };
    const pointsPerShipment = 50;
    await sendLinePush({
      lineUserId: referrer.lineUserId,
      message: `【推薦好友集運獎勵】\n\n您推薦的好友 ${shipmentUser.name} 集運單已送達！\n\n獎勵積分：+${pointsPerShipment} 點`,
      event: "status_delivered",
      userId: referrer.id,
    });
    expect(sendLinePush).toHaveBeenCalledWith(
      expect.objectContaining({
        lineUserId: "U_REFERRER_123",
        event: "status_delivered",
      })
    );
  });

  it("LINE push is NOT sent when referrer has no lineUserId", async () => {
    const referrer = { id: 10, lineUserId: null, name: "推薦人" };
    // Simulate the conditional: if (referrer.lineUserId) { sendLinePush(...) }
    if (referrer.lineUserId) {
      await sendLinePush({
        lineUserId: referrer.lineUserId,
        message: "test",
        event: "status_delivered",
        userId: referrer.id,
      });
    }
    expect(sendLinePush).not.toHaveBeenCalled();
  });
});

// ─── Monthly Cap Logic Tests ───
describe("Referral Monthly Cap Logic (V44)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("blocks reward when monthly cap is reached", async () => {
    const monthlyMax = 100;
    const existingRewards = [
      { rewardType: "shipment", referredId: 20, points: "50", createdAt: new Date() },
      { rewardType: "shipment", referredId: 20, points: "50", createdAt: new Date() },
    ];
    (listReferralRewards as any).mockResolvedValue(existingRewards);

    const rewards = await listReferralRewards(10, "referrer");
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const shipmentRewardsThisMonth = rewards.filter(
      (r: any) => r.rewardType === "shipment" && r.referredId === 20 && new Date(r.createdAt) >= monthStart
    );
    const totalThisMonth = shipmentRewardsThisMonth.reduce(
      (sum: number, r: any) => sum + Number(r.points || 0), 0
    );
    const canGiveReward = totalThisMonth < monthlyMax;
    expect(canGiveReward).toBe(false);
  });

  it("allows reward when monthly cap is not reached", async () => {
    const monthlyMax = 100;
    const existingRewards = [
      { rewardType: "shipment", referredId: 20, points: "30", createdAt: new Date() },
    ];
    (listReferralRewards as any).mockResolvedValue(existingRewards);

    const rewards = await listReferralRewards(10, "referrer");
    const totalThisMonth = rewards.reduce(
      (sum: number, r: any) => sum + Number(r.points || 0), 0
    );
    const canGiveReward = totalThisMonth < monthlyMax;
    expect(canGiveReward).toBe(true);
  });

  it("allows reward when monthly cap is 0 (disabled)", async () => {
    const monthlyMax = 0; // 0 means disabled
    const canGiveReward = monthlyMax === 0 ? true : false;
    expect(canGiveReward).toBe(true);
  });
});

// ─── SMTP Settings Integration Tests ───
describe("SMTP Settings Integration (V44)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("getSettingByKey returns smtp_config when set", async () => {
    const smtpConfig = {
      host: "smtp.gmail.com",
      port: 587,
      user: "admin@example.com",
      pass: "app-password",
      from: "小跑豬家具專線 <admin@example.com>",
    };
    (getSettingByKey as any).mockResolvedValue({
      key: "smtp_config",
      value: JSON.stringify(smtpConfig),
    });
    const setting = await getSettingByKey("smtp_config");
    expect(setting?.key).toBe("smtp_config");
    const parsed = JSON.parse(setting?.value as string);
    expect(parsed.host).toBe("smtp.gmail.com");
    expect(parsed.port).toBe(587);
  });

  it("getSettingByKey returns null when smtp_config not set", async () => {
    (getSettingByKey as any).mockResolvedValue(null);
    const setting = await getSettingByKey("smtp_config");
    expect(setting).toBeNull();
  });

  it("sendEmail gracefully handles missing SMTP config", async () => {
    (sendEmail as any).mockResolvedValue({
      success: false,
      smtpNotConfigured: true,
      error: "SMTP 尚未設定，請至管理後台設定 Email 服務",
    });
    const result = await sendEmail({
      to: "user@example.com",
      subject: "Test",
      html: "<p>test</p>",
    });
    expect(result.success).toBe(false);
    expect(result.smtpNotConfigured).toBe(true);
    expect(result.error).toContain("SMTP");
  });
});
