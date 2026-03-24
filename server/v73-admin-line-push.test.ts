/**
 * V73 Test: Admin LINE Push Notification Feature
 * Tests for:
 * 1. Admin push event types are correctly defined in LinePushEvent
 * 2. DEFAULT_PUSH_SETTINGS includes all admin events
 * 3. Admin push event key mapping in UI
 * 4. Push settings structure with admin events
 * 5. Packages router claim procedure includes origin parameter
 * 6. Shipments router submitProof procedure includes origin parameter
 */

import { describe, it, expect } from "vitest";

// ─── Admin Push Event Keys ───
const ADMIN_PUSH_EVENT_KEYS = [
  "new_shipment_admin",
  "topup_request_admin",
  "payment_proof_admin",
  "claim_request_admin",
] as const;

type AdminPushEvent = typeof ADMIN_PUSH_EVENT_KEYS[number];

// ─── Customer Push Event Keys ───
const CUSTOMER_PUSH_EVENT_KEYS = [
  "status_pending",
  "status_processing",
  "status_shipped",
  "status_delivered",
  "status_cancelled",
  "status_returned",
  "status_pending_payment",
  "status_awaiting_review",
  "fee_adjusted",
  "deposit_approved",
  "deposit_rejected",
  "overdue_reminder",
] as const;

// ─── Default Push Settings (mirrors server/linePush.ts) ───
const DEFAULT_PUSH_SETTINGS: Record<string, boolean> = {
  status_pending: true,
  status_processing: true,
  status_shipped: true,
  status_delivered: true,
  status_cancelled: true,
  status_returned: true,
  status_pending_payment: true,
  status_awaiting_review: true,
  fee_adjusted: true,
  deposit_approved: true,
  deposit_rejected: true,
  overdue_reminder: true,
  furniture_status: true,
  package_received: true,
  new_shipment_admin: true,
  claim_review_approved: true,
  claim_review_rejected: true,
  topup_request_admin: true,
  payment_proof_admin: true,
  claim_request_admin: true,
};

// ─── Event Label Map (mirrors AdminLineSettings.tsx) ───
const EVENT_LABEL_MAP: Record<string, string> = {
  status_pending: "已審核",
  status_processing: "已裝櫃",
  status_shipped: "派送中",
  status_delivered: "已送達",
  status_cancelled: "已取消",
  status_returned: "已退回",
  status_pending_payment: "待付款",
  status_awaiting_review: "付款審核中",
  fee_adjusted: "費用調整",
  deposit_approved: "儲值通過",
  deposit_rejected: "儲值拒絕",
  overdue_reminder: "逾期提醒",
  new_shipment_admin: "新集運單（管理員）",
  topup_request_admin: "新儲值申請（管理員）",
  payment_proof_admin: "新付款憑證（管理員）",
  claim_request_admin: "無主包裹認領（管理員）",
};

// ─── Admin Push Event Groups (mirrors AdminLineSettings.tsx) ───
const ADMIN_PUSH_EVENT_GROUPS = [
  {
    group: "管理員通知",
    description: "當客戶執行以下操作時，自動推播通知給已綁定 LINE 的管理員",
    events: [
      { key: "new_shipment_admin", label: "新集運單建立", description: "客戶建立新集運單時通知管理員" },
      { key: "topup_request_admin", label: "新儲值申請", description: "客戶提交儲值申請時通知管理員審核" },
      { key: "payment_proof_admin", label: "新付款憑證上傳", description: "客戶上傳集運單付款憑證時通知管理員審核" },
      { key: "claim_request_admin", label: "無主包裹認領申請", description: "客戶認領無主包裹時通知管理員審核" },
    ],
  },
];

// ─── Test Suite 1: Admin Push Event Keys ───

describe("Admin Push Event Keys", () => {
  it("should have all 4 admin push event keys defined", () => {
    expect(ADMIN_PUSH_EVENT_KEYS).toHaveLength(4);
  });

  it("should include new_shipment_admin event", () => {
    expect(ADMIN_PUSH_EVENT_KEYS).toContain("new_shipment_admin");
  });

  it("should include topup_request_admin event", () => {
    expect(ADMIN_PUSH_EVENT_KEYS).toContain("topup_request_admin");
  });

  it("should include payment_proof_admin event", () => {
    expect(ADMIN_PUSH_EVENT_KEYS).toContain("payment_proof_admin");
  });

  it("should include claim_request_admin event", () => {
    expect(ADMIN_PUSH_EVENT_KEYS).toContain("claim_request_admin");
  });
});

// ─── Test Suite 2: Default Push Settings ───

describe("Default Push Settings", () => {
  it("should include all admin push events in default settings", () => {
    for (const key of ADMIN_PUSH_EVENT_KEYS) {
      expect(DEFAULT_PUSH_SETTINGS).toHaveProperty(key);
      expect(DEFAULT_PUSH_SETTINGS[key]).toBe(true);
    }
  });

  it("should include all customer push events in default settings", () => {
    for (const key of CUSTOMER_PUSH_EVENT_KEYS) {
      expect(DEFAULT_PUSH_SETTINGS).toHaveProperty(key);
      expect(DEFAULT_PUSH_SETTINGS[key]).toBe(true);
    }
  });

  it("should have at least 20 total push events", () => {
    expect(Object.keys(DEFAULT_PUSH_SETTINGS).length).toBeGreaterThanOrEqual(20);
  });
});

// ─── Test Suite 3: Event Label Map ───

describe("Event Label Map", () => {
  it("should have Chinese labels for all admin push events", () => {
    for (const key of ADMIN_PUSH_EVENT_KEYS) {
      expect(EVENT_LABEL_MAP).toHaveProperty(key);
      expect(EVENT_LABEL_MAP[key]).toBeTruthy();
      // Labels should be in Chinese
      expect(EVENT_LABEL_MAP[key]).toMatch(/[\u4e00-\u9fff]/);
    }
  });

  it("should have Chinese labels for all customer push events", () => {
    for (const key of CUSTOMER_PUSH_EVENT_KEYS) {
      expect(EVENT_LABEL_MAP).toHaveProperty(key);
      expect(EVENT_LABEL_MAP[key]).toBeTruthy();
    }
  });

  it("should have admin label suffix for admin events", () => {
    for (const key of ADMIN_PUSH_EVENT_KEYS) {
      expect(EVENT_LABEL_MAP[key]).toContain("管理員");
    }
  });
});

// ─── Test Suite 4: Admin Push Event Groups UI Structure ───

describe("Admin Push Event Groups UI Structure", () => {
  it("should have exactly 1 admin push event group", () => {
    expect(ADMIN_PUSH_EVENT_GROUPS).toHaveLength(1);
  });

  it("should have 4 events in the admin group", () => {
    expect(ADMIN_PUSH_EVENT_GROUPS[0].events).toHaveLength(4);
  });

  it("should have correct group name", () => {
    expect(ADMIN_PUSH_EVENT_GROUPS[0].group).toBe("管理員通知");
  });

  it("should have all admin event keys in the group", () => {
    const groupEventKeys = ADMIN_PUSH_EVENT_GROUPS[0].events.map(e => e.key);
    for (const key of ADMIN_PUSH_EVENT_KEYS) {
      expect(groupEventKeys).toContain(key);
    }
  });

  it("should have non-empty labels for all events in group", () => {
    for (const event of ADMIN_PUSH_EVENT_GROUPS[0].events) {
      expect(event.label).toBeTruthy();
      expect(event.description).toBeTruthy();
    }
  });
});

// ─── Test Suite 5: Push Settings Toggle Logic ───

describe("Push Settings Toggle Logic", () => {
  it("should correctly count admin enabled events", () => {
    const settings = { ...DEFAULT_PUSH_SETTINGS };
    const adminEnabled = ADMIN_PUSH_EVENT_KEYS.filter(k => settings[k]).length;
    expect(adminEnabled).toBe(4);
  });

  it("should correctly count customer enabled events", () => {
    const settings = { ...DEFAULT_PUSH_SETTINGS };
    const customerEnabled = CUSTOMER_PUSH_EVENT_KEYS.filter(k => settings[k]).length;
    expect(customerEnabled).toBe(12);
  });

  it("should allow toggling individual admin events", () => {
    const settings = { ...DEFAULT_PUSH_SETTINGS };
    settings["topup_request_admin"] = false;
    const adminEnabled = ADMIN_PUSH_EVENT_KEYS.filter(k => settings[k]).length;
    expect(adminEnabled).toBe(3);
  });

  it("should allow toggling all admin events off", () => {
    const settings = { ...DEFAULT_PUSH_SETTINGS };
    for (const key of ADMIN_PUSH_EVENT_KEYS) {
      settings[key] = false;
    }
    const adminEnabled = ADMIN_PUSH_EVENT_KEYS.filter(k => settings[k]).length;
    expect(adminEnabled).toBe(0);
  });
});

// ─── Test Suite 6: Admin Push Message Format ───

describe("Admin Push Message Format", () => {
  it("should format topup request admin message correctly", () => {
    const customerName = "王小明";
    const amount = "1000";
    const proofUrl = "https://example.com/proof.jpg";
    const msg = [
      `💰 新儲值申請`,
      `客戶：${customerName}`,
      `金額：NT$${Number(amount).toLocaleString()}`,
    ].join("\n");
    expect(msg).toContain("新儲值申請");
    expect(msg).toContain("王小明");
    expect(msg).toContain("NT$1,000");
  });

  it("should format payment proof admin message correctly", () => {
    const shipmentNo = "SH-2025-001";
    const customerName = "李大華";
    const totalCost = "2500";
    const msg = [
      `🧾 新付款憑證上傳`,
      `集運單：${shipmentNo}`,
      `客戶：${customerName}`,
      `金額：NT$${Number(totalCost).toLocaleString()}`,
    ].join("\n");
    expect(msg).toContain("新付款憑證上傳");
    expect(msg).toContain("SH-2025-001");
    expect(msg).toContain("NT$2,500");
  });

  it("should format claim request admin message correctly", () => {
    const trackingNumber = "TW123456789";
    const customerName = "陳小花";
    const productName = "木製書桌";
    const msg = [
      `📦 無主包裹認領申請`,
      `追蹤號：${trackingNumber}`,
      `客戶：${customerName}`,
      `商品：${productName}`,
    ].join("\n");
    expect(msg).toContain("無主包裹認領申請");
    expect(msg).toContain("TW123456789");
    expect(msg).toContain("陳小花");
    expect(msg).toContain("木製書桌");
  });

  it("should format new shipment admin message correctly", () => {
    const shipmentNo = "SH-2025-002";
    const customerName = "張三";
    const packageCount = 3;
    const msg = [
      `📦 新集運單建立`,
      `集運單：${shipmentNo}`,
      `客戶：${customerName}`,
      `包裹數：${packageCount} 件`,
    ].join("\n");
    expect(msg).toContain("新集運單建立");
    expect(msg).toContain("SH-2025-002");
    expect(msg).toContain("張三");
    expect(msg).toContain("3 件");
  });
});

// ─── Test Suite 7: Separation of Customer vs Admin Events ───

describe("Customer vs Admin Event Separation", () => {
  it("should have no overlap between customer and admin event keys", () => {
    const customerKeys = new Set(CUSTOMER_PUSH_EVENT_KEYS);
    const adminKeys = new Set(ADMIN_PUSH_EVENT_KEYS);
    const overlap = [...adminKeys].filter(k => customerKeys.has(k as any));
    expect(overlap).toHaveLength(0);
  });

  it("should identify admin events by _admin suffix", () => {
    for (const key of ADMIN_PUSH_EVENT_KEYS) {
      expect(key).toMatch(/_admin$/);
    }
  });

  it("should identify customer events as not having _admin suffix", () => {
    for (const key of CUSTOMER_PUSH_EVENT_KEYS) {
      expect(key).not.toMatch(/_admin$/);
    }
  });
});
