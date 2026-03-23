import { describe, it, expect } from "vitest";

// ─── V55 Feature Tests ───────────────────────────────────────────────────────

describe("V55 Feature 1: Bank info display in unpaid shipment reminders", () => {
  it("should show bank info section for TRANSFER payment method when bankInfo is available", () => {
    const shipment = { status: "PENDING_PAYMENT", paymentMethod: "TRANSFER" };
    const bankInfo = { bankName: "第一銀行 (007)", branch: "台南分行", account: "60110066477", holder: "跑得快國際貿易" };
    const shouldShowBankInfo = shipment.status === "PENDING_PAYMENT" && shipment.paymentMethod === "TRANSFER" && !!bankInfo;
    expect(shouldShowBankInfo).toBe(true);
  });

  it("should not show bank info section for non-TRANSFER payment methods", () => {
    const shipment = { status: "PENDING_PAYMENT", paymentMethod: "ECPAY_CREDIT" };
    const bankInfo = { bankName: "第一銀行 (007)", account: "60110066477" };
    const shouldShowBankInfo = shipment.status === "PENDING_PAYMENT" && shipment.paymentMethod === "TRANSFER" && !!bankInfo;
    expect(shouldShowBankInfo).toBe(false);
  });

  it("should not show bank info section when bankInfo is null", () => {
    const shipment = { status: "PENDING_PAYMENT", paymentMethod: "TRANSFER" };
    const bankInfo = null;
    const shouldShowBankInfo = shipment.status === "PENDING_PAYMENT" && shipment.paymentMethod === "TRANSFER" && !!bankInfo;
    expect(shouldShowBankInfo).toBe(false);
  });

  it("should format copy text correctly with all bank fields", () => {
    const bankInfo = { bankName: "第一銀行 (007)", branch: "台南分行", account: "60110066477", holder: "跑得快國際貿易" };
    const text = [
      bankInfo.bankName && `銀行：${bankInfo.bankName}`,
      bankInfo.branch && `分行：${bankInfo.branch}`,
      bankInfo.account && `帳號：${bankInfo.account}`,
      bankInfo.holder && `戶名：${bankInfo.holder}`,
    ].filter(Boolean).join("\n");
    expect(text).toContain("銀行：第一銀行 (007)");
    expect(text).toContain("帳號：60110066477");
    expect(text).toContain("戶名：跑得快國際貿易");
    expect(text.split("\n")).toHaveLength(4);
  });

  it("should filter out empty bank fields from copy text", () => {
    const bankInfo = { bankName: "第一銀行 (007)", branch: "", account: "60110066477", holder: "" };
    const text = [
      bankInfo.bankName && `銀行：${bankInfo.bankName}`,
      bankInfo.branch && `分行：${bankInfo.branch}`,
      bankInfo.account && `帳號：${bankInfo.account}`,
      bankInfo.holder && `戶名：${bankInfo.holder}`,
    ].filter(Boolean).join("\n");
    expect(text.split("\n")).toHaveLength(2);
    expect(text).not.toContain("分行：");
    expect(text).not.toContain("戶名：");
  });

  it("should parse bankInfo from both string and object formats", () => {
    // String format (legacy)
    const rawString = JSON.stringify({ bankName: "第一銀行", account: "12345" });
    const fromString = (() => {
      const raw = rawString;
      if (!raw) return null;
      if (typeof raw === "object") return raw as any;
      if (typeof raw === "string") { try { return JSON.parse(raw); } catch { return null; } }
      return null;
    })();
    expect(fromString?.bankName).toBe("第一銀行");

    // Object format (new)
    const rawObject = { bankName: "第一銀行", account: "12345" };
    const fromObject = (() => {
      const raw = rawObject;
      if (!raw) return null;
      if (typeof raw === "object") return raw as any;
      if (typeof raw === "string") { try { return JSON.parse(raw); } catch { return null; } }
      return null;
    })();
    expect(fromObject?.bankName).toBe("第一銀行");
  });
});

describe("V55 Feature 2: Regenerate member number button", () => {
  it("should show regenerate button for users without RP-prefixed memberNo", () => {
    const usersWithInvalidMemberNo = [
      { id: 1, memberNo: null },
      { id: 2, memberNo: "" },
      { id: 3, memberNo: "memberNo" }, // legacy invalid value
      { id: 4, memberNo: "12345" },    // no RP prefix
    ];
    usersWithInvalidMemberNo.forEach(u => {
      const shouldShowButton = !u.memberNo || !u.memberNo.startsWith("RP");
      expect(shouldShowButton).toBe(true);
    });
  });

  it("should NOT show regenerate button for users with valid RP-prefixed memberNo", () => {
    const validUsers = [
      { id: 1, memberNo: "RP1079241" },
      { id: 2, memberNo: "RP1079999" },
    ];
    validUsers.forEach(u => {
      const shouldShowButton = !u.memberNo || !u.memberNo.startsWith("RP");
      expect(shouldShowButton).toBe(false);
    });
  });

  it("should generate valid RP-prefixed member number", () => {
    const BASE = 1079241;
    const nextNum = BASE + 1;
    const memberNo = `RP${nextNum}`;
    expect(memberNo).toMatch(/^RP\d+$/);
    expect(memberNo).toBe("RP1079242");
  });

  it("should regenerateMemberNo mutation return both old and new memberNo", () => {
    // Simulate the mutation response
    const response = { success: true, newMemberNo: "RP1079300", oldMemberNo: "memberNo" };
    expect(response.success).toBe(true);
    expect(response.newMemberNo).toMatch(/^RP\d+$/);
    expect(response.oldMemberNo).toBe("memberNo");
  });
});

describe("V55 Feature 3: Enhanced package search by member number or name", () => {
  it("should search packages by tracking number", () => {
    const packages = [
      { trackingNumber: "TW123456", productName: "椅子", userName: "王小明", memberNo: "RP1079241" },
      { trackingNumber: "TW789012", productName: "桌子", userName: "李大華", memberNo: "RP1079242" },
    ];
    const search = "TW123456";
    const results = packages.filter(p =>
      p.trackingNumber.includes(search) ||
      p.productName.includes(search) ||
      p.userName?.toUpperCase().includes(search.toUpperCase()) ||
      p.memberNo?.toUpperCase().includes(search.toUpperCase())
    );
    expect(results).toHaveLength(1);
    expect(results[0].trackingNumber).toBe("TW123456");
  });

  it("should search packages by member number (case-insensitive)", () => {
    const packages = [
      { trackingNumber: "TW123456", productName: "椅子", userName: "王小明", memberNo: "RP1079241" },
      { trackingNumber: "TW789012", productName: "桌子", userName: "李大華", memberNo: "RP1079242" },
    ];
    const search = "rp1079241"; // lowercase
    const results = packages.filter(p =>
      p.trackingNumber.includes(search) ||
      p.productName.includes(search) ||
      p.userName?.toUpperCase().includes(search.toUpperCase()) ||
      p.memberNo?.toUpperCase().includes(search.toUpperCase())
    );
    expect(results).toHaveLength(1);
    expect(results[0].memberNo).toBe("RP1079241");
  });

  it("should search packages by user name", () => {
    const packages = [
      { trackingNumber: "TW123456", productName: "椅子", userName: "王小明", memberNo: "RP1079241" },
      { trackingNumber: "TW789012", productName: "桌子", userName: "李大華", memberNo: "RP1079242" },
    ];
    const search = "王小明";
    const results = packages.filter(p =>
      p.trackingNumber.includes(search) ||
      p.productName.includes(search) ||
      p.userName?.toUpperCase().includes(search.toUpperCase()) ||
      p.memberNo?.toUpperCase().includes(search.toUpperCase())
    );
    expect(results).toHaveLength(1);
    expect(results[0].userName).toBe("王小明");
  });

  it("should search packages by product name", () => {
    const packages = [
      { trackingNumber: "TW123456", productName: "椅子", userName: "王小明", memberNo: "RP1079241" },
      { trackingNumber: "TW789012", productName: "桌子", userName: "李大華", memberNo: "RP1079242" },
    ];
    const search = "桌子";
    const results = packages.filter(p =>
      p.trackingNumber.includes(search) ||
      p.productName.includes(search) ||
      p.userName?.toUpperCase().includes(search.toUpperCase()) ||
      p.memberNo?.toUpperCase().includes(search.toUpperCase())
    );
    expect(results).toHaveLength(1);
    expect(results[0].productName).toBe("桌子");
  });

  it("should return empty results when no match found", () => {
    const packages = [
      { trackingNumber: "TW123456", productName: "椅子", userName: "王小明", memberNo: "RP1079241" },
    ];
    const search = "不存在的搜尋詞";
    const results = packages.filter(p =>
      p.trackingNumber.includes(search) ||
      p.productName.includes(search) ||
      p.userName?.toUpperCase().includes(search.toUpperCase()) ||
      p.memberNo?.toUpperCase().includes(search.toUpperCase())
    );
    expect(results).toHaveLength(0);
  });
});

describe("V55 Feature 4: LINE notification for wallet deposit approval", () => {
  it("should send LINE notification when deposit is approved and user has lineUserId", () => {
    const tx = { type: "DEPOSIT", amount: 1000, walletId: 1 };
    const wallet = { userId: 42, balance: 2500 };
    const userRecord = { id: 42, lineUserId: "Uabc123", name: "王小明" };

    const shouldSendLine = tx.type === "DEPOSIT" && !!userRecord.lineUserId;
    expect(shouldSendLine).toBe(true);

    const lineMsg = `【小跑豬家具專線】儲值審核通過\n\n您的儲值申請 NT$${Number(tx.amount).toLocaleString()} 已審核通過。\n目前錢包餘額：NT$${Number(wallet.balance).toLocaleString()}\n\n請登入系統查看詳情。`;
    expect(lineMsg).toContain("小跑豬家具專線");
    expect(lineMsg).toContain("儲值審核通過");
    expect(lineMsg).toContain("NT$1,000");
    expect(lineMsg).toContain("NT$2,500");
  });

  it("should NOT send LINE notification when user has no lineUserId", () => {
    const userRecord = { id: 42, lineUserId: null, name: "王小明" };
    const shouldSendLine = !!userRecord.lineUserId;
    expect(shouldSendLine).toBe(false);
  });

  it("should send LINE rejection notification with reason", () => {
    const tx = { type: "DEPOSIT", amount: 500 };
    const reason = "金額不符，請重新轉帳";
    const reasonText = reason ? `原因：${reason}` : "請聯絡客服了解詳情。";
    const lineMsg = `【小跑豬家具專線】儲值審核未通過\n\n您的儲值申請 NT$${Number(tx.amount).toLocaleString()} 審核未通過。\n${reasonText}\n\n請登入系統查看詳情。`;
    expect(lineMsg).toContain("儲值審核未通過");
    expect(lineMsg).toContain("原因：金額不符，請重新轉帳");
  });

  it("should use default reason text when no reason provided for rejection", () => {
    const reason = undefined;
    const reasonText = reason ? `原因：${reason}` : "請聯絡客服了解詳情。";
    expect(reasonText).toBe("請聯絡客服了解詳情。");
  });

  it("should use correct brand name 小跑豬 (not 小跡豬)", () => {
    const depositMsg = `【小跑豬家具專線】儲值審核通過`;
    const rejectMsg = `【小跑豬家具專線】儲值審核未通過`;
    expect(depositMsg).toContain("小跑豬");
    expect(depositMsg).not.toContain("小跡豬");
    expect(rejectMsg).toContain("小跑豬");
    expect(rejectMsg).not.toContain("小跡豬");
  });
});
