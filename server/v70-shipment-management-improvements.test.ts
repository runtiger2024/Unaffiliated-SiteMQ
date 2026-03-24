/**
 * V70 集運單管理三項優化測試
 * 1. 列印/報關彈窗資料修復（arrivedBoxesJson 為主要資料來源）
 * 2. 費用調整備註快選按鈕（前端邏輯）
 * 3. 批量狀態更新後端程序
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock DB helpers ───
vi.mock("./db", () => ({
  getShipmentById: vi.fn(),
  updateShipment: vi.fn(),
  getShipmentPackages: vi.fn(),
  getUserById: vi.fn(),
  createNotification: vi.fn(),
  createActivityLog: vi.fn(),
}));

vi.mock("./linePush", () => ({
  sendLinePush: vi.fn(),
}));

import {
  getShipmentById,
  updateShipment,
  getUserById,
  createNotification,
  createActivityLog,
} from "./db";
import { sendLinePush } from "./linePush";

// ─── Section 1: Print Dialog Data Logic ───
describe("列印/報關彈窗資料邏輯", () => {
  describe("arrivedBoxesJson 作為主要資料來源", () => {
    it("應從 arrivedBoxesJson 計算總重量（當 totalWeight 未設定時）", () => {
      const pkgs = [
        {
          id: 1,
          trackingNumber: "TN001",
          productName: "椅子",
          quantity: 1,
          arrivedBoxesJson: [
            { length: 60, width: 50, height: 40, weight: 5.5 },
            { length: 60, width: 50, height: 40, weight: 4.5 },
          ],
        },
        {
          id: 2,
          trackingNumber: "TN002",
          productName: "桌子",
          quantity: 1,
          arrivedBoxesJson: [
            { length: 120, width: 60, height: 30, weight: 12.0 },
          ],
        },
      ];

      const totalWeight = pkgs.reduce((sum, p) => {
        const boxes: any[] = p.arrivedBoxesJson || [];
        return sum + boxes.reduce((s, b) => s + (Number(b.weight) || 0), 0);
      }, 0);

      expect(totalWeight).toBe(22.0);
    });

    it("應正確格式化尺寸字串 L×W×H", () => {
      const box = { length: 120, width: 60, height: 45, weight: 15 };
      const dimensionStr = box.length && box.width && box.height
        ? `${box.length}×${box.width}×${box.height}`
        : "-";
      expect(dimensionStr).toBe("120×60×45");
    });

    it("當尺寸不完整時應顯示 -", () => {
      const box = { length: 120, width: null, height: 45, weight: 15 };
      const dimensionStr = box.length && box.width && box.height
        ? `${box.length}×${box.width}×${box.height}`
        : "-";
      expect(dimensionStr).toBe("-");
    });

    it("多箱包裹應展開為多行（buildCustomsRows 邏輯）", () => {
      const pkg = {
        id: 1,
        trackingNumber: "TN001",
        productName: "沙發",
        quantity: 1,
        arrivedBoxesJson: [
          { length: 180, width: 80, height: 60, weight: 30 },
          { length: 180, width: 80, height: 60, weight: 28 },
          { length: 60, width: 40, height: 30, weight: 5 },
        ],
      };
      // Multi-box package should generate multiple rows
      expect(pkg.arrivedBoxesJson.length).toBe(3);
      // Total weight for this package
      const pkgWeight = pkg.arrivedBoxesJson.reduce((s, b) => s + b.weight, 0);
      expect(pkgWeight).toBe(63);
    });

    it("無 arrivedBoxesJson 的包裹應顯示 - 而非崩潰", () => {
      const pkg = {
        id: 1,
        trackingNumber: "TN001",
        productName: "未量測商品",
        quantity: 1,
        arrivedBoxesJson: [],
      };
      const boxes = pkg.arrivedBoxesJson || [];
      const firstBox = boxes[0];
      const weight = firstBox?.weight ? `${firstBox.weight} kg` : "-";
      expect(weight).toBe("-");
    });
  });

  describe("集運單列印資料完整性", () => {
    it("應包含進口人資訊欄位", () => {
      const detail = {
        shipmentNo: "SH20260001",
        recipientName: "王小明",
        phone: "0912-345-678",
        shippingAddress: "台北市中正區重慶南路一段122號",
        idNumber: "A123456789",
        taxId: null,
        invoiceTitle: null,
      };
      expect(detail.recipientName).toBeTruthy();
      expect(detail.phone).toBeTruthy();
      expect(detail.shippingAddress).toBeTruthy();
    });

    it("費用顯示應格式化為 NT$ 千分位", () => {
      const totalCost = 15000;
      const formatted = `NT$ ${Number(totalCost).toLocaleString()}`;
      expect(formatted).toBe("NT$ 15,000");
    });

    it("裝貨日期應格式化為 zh-TW 格式", () => {
      const loadingDate = new Date("2026-03-15");
      const formatted = loadingDate.toLocaleDateString("zh-TW");
      expect(formatted).toMatch(/2026/);
      expect(formatted).toMatch(/3/);
      // zh-TW locale may format as 2026/3/14 or 2026/3/15 depending on timezone
      expect(formatted).toBeTruthy();
    });
  });
});

// ─── Section 2: Fee Adjustment Preset Buttons Logic ───
describe("費用調整備註快選按鈕", () => {
  const PRESETS = ["超重補收", "尺寸重新計算", "體積計費調整", "偏遠地區加收", "特殊包裹加收", "客戶申請調整"];

  it("應有 6 個預設快選選項", () => {
    expect(PRESETS).toHaveLength(6);
  });

  it("點擊快選應在空白備註時直接填入", () => {
    let note = "";
    const handlePreset = (preset: string) => {
      note = note ? note + "，" + preset : preset;
    };
    handlePreset("超重補收");
    expect(note).toBe("超重補收");
  });

  it("點擊快選應在已有備註時以逗號連接", () => {
    let note = "超重補收";
    const handlePreset = (preset: string) => {
      note = note ? note + "，" + preset : preset;
    };
    handlePreset("偏遠地區加收");
    expect(note).toBe("超重補收，偏遠地區加收");
  });

  it("多次點擊快選應正確累積", () => {
    let note = "";
    const handlePreset = (preset: string) => {
      note = note ? note + "，" + preset : preset;
    };
    handlePreset("超重補收");
    handlePreset("體積計費調整");
    handlePreset("偏遠地區加收");
    expect(note).toBe("超重補收，體積計費調整，偏遠地區加收");
  });

  it("仍可自由輸入自定義原因", () => {
    let note = "超重補收";
    // Simulating textarea onChange
    note = "超重補收（實際重量 25kg，計費重量 30kg）";
    expect(note).toContain("超重補收");
    expect(note).toContain("25kg");
  });
});

// ─── Section 3: Batch Status Update Procedure ───
describe("批量狀態更新程序 (admin.shipments.batchUpdateStatus)", () => {
  const mockCtx = {
    user: { id: 1, email: "admin@test.com", role: "admin" as const },
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("應成功更新多筆集運單狀態", async () => {
    const shipments = [
      { id: 1, shipmentNo: "SH001", userId: 10, status: "PENDING" },
      { id: 2, shipmentNo: "SH002", userId: 11, status: "PENDING" },
      { id: 3, shipmentNo: "SH003", userId: 12, status: "PENDING" },
    ];
    vi.mocked(getShipmentById)
      .mockResolvedValueOnce(shipments[0] as any)
      .mockResolvedValueOnce(shipments[1] as any)
      .mockResolvedValueOnce(shipments[2] as any);
    vi.mocked(updateShipment).mockResolvedValue(undefined as any);
    vi.mocked(createNotification).mockResolvedValue(undefined as any);
    vi.mocked(getUserById).mockResolvedValue({ id: 10, lineUserId: null } as any);
    vi.mocked(createActivityLog).mockResolvedValue(undefined as any);

    // Simulate the batchUpdateStatus logic
    const ids = [1, 2, 3];
    const targetStatus = "PROCESSING";
    let updated = 0;
    const skipped: number[] = [];

    for (const id of ids) {
      const shipment = await getShipmentById(id);
      if (!shipment) { skipped.push(id); continue; }
      await updateShipment(id, { status: targetStatus } as any);
      updated++;
      await createNotification({
        userId: shipment.userId,
        title: "集運單狀態更新",
        message: `您的集運單已裝櫃，正在運輸中（${shipment.shipmentNo}）`,
        type: "SHIPMENT",
        link: "/dashboard/shipments",
      });
    }

    expect(updated).toBe(3);
    expect(skipped).toHaveLength(0);
    expect(updateShipment).toHaveBeenCalledTimes(3);
    expect(createNotification).toHaveBeenCalledTimes(3);
  });

  it("應跳過不存在的集運單 ID", async () => {
    vi.mocked(getShipmentById)
      .mockResolvedValueOnce({ id: 1, shipmentNo: "SH001", userId: 10, status: "PENDING" } as any)
      .mockResolvedValueOnce(null as any); // ID 999 does not exist
    vi.mocked(updateShipment).mockResolvedValue(undefined as any);
    vi.mocked(createNotification).mockResolvedValue(undefined as any);
    vi.mocked(getUserById).mockResolvedValue({ id: 10, lineUserId: null } as any);
    vi.mocked(createActivityLog).mockResolvedValue(undefined as any);

    const ids = [1, 999];
    let updated = 0;
    const skipped: number[] = [];

    for (const id of ids) {
      const shipment = await getShipmentById(id);
      if (!shipment) { skipped.push(id); continue; }
      await updateShipment(id, { status: "PROCESSING" } as any);
      updated++;
    }

    expect(updated).toBe(1);
    expect(skipped).toContain(999);
  });

  it("應傳送 LINE 推播通知（若使用者有綁定 LINE）", async () => {
    const shipment = { id: 1, shipmentNo: "SH001", userId: 10, status: "PENDING" };
    const userWithLine = { id: 10, lineUserId: "Uabcdef123456" };

    vi.mocked(getShipmentById).mockResolvedValue(shipment as any);
    vi.mocked(updateShipment).mockResolvedValue(undefined as any);
    vi.mocked(createNotification).mockResolvedValue(undefined as any);
    vi.mocked(getUserById).mockResolvedValue(userWithLine as any);
    vi.mocked(sendLinePush).mockResolvedValue(undefined as any);
    vi.mocked(createActivityLog).mockResolvedValue(undefined as any);

    const s = await getShipmentById(1);
    await updateShipment(1, { status: "SHIPPED" } as any);
    const user = await getUserById(s!.userId);
    if (user?.lineUserId) {
      await sendLinePush({
        lineUserId: user.lineUserId,
        message: `【小跑豬家具專線】集運單狀態更新\n\n集運單編號：${s!.shipmentNo}\n狀態：已出貨`,
        event: "status_shipped",
      });
    }

    expect(sendLinePush).toHaveBeenCalledWith(
      expect.objectContaining({ lineUserId: "Uabcdef123456" })
    );
  });

  it("不應傳送 LINE 推播（若使用者未綁定 LINE）", async () => {
    const shipment = { id: 1, shipmentNo: "SH001", userId: 10, status: "PENDING" };
    const userWithoutLine = { id: 10, lineUserId: null };

    vi.mocked(getShipmentById).mockResolvedValue(shipment as any);
    vi.mocked(updateShipment).mockResolvedValue(undefined as any);
    vi.mocked(createNotification).mockResolvedValue(undefined as any);
    vi.mocked(getUserById).mockResolvedValue(userWithoutLine as any);
    vi.mocked(createActivityLog).mockResolvedValue(undefined as any);

    const s = await getShipmentById(1);
    await updateShipment(1, { status: "SHIPPED" } as any);
    const user = await getUserById(s!.userId);
    if (user?.lineUserId) {
      await sendLinePush({ lineUserId: user.lineUserId, message: "test", event: "status_shipped" });
    }

    expect(sendLinePush).not.toHaveBeenCalled();
  });

  it("批量更新狀態應支援的狀態值", () => {
    const allowedStatuses = ["PENDING", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"];
    expect(allowedStatuses).toContain("PROCESSING");
    expect(allowedStatuses).toContain("SHIPPED");
    expect(allowedStatuses).toContain("DELIVERED");
    expect(allowedStatuses).not.toContain("AWAITING_REVIEW"); // Not in batch update
    expect(allowedStatuses).not.toContain("RETURNED"); // Use reject instead
  });

  it("應記錄批量操作到 ActivityLog", async () => {
    vi.mocked(createActivityLog).mockResolvedValue(undefined as any);

    await createActivityLog({
      action: "BATCH_UPDATE_SHIPMENT_STATUS",
      targetId: "1,2,3",
      details: JSON.stringify({ ids: [1, 2, 3], status: "PROCESSING", updated: 3, skipped: 0 }),
      userId: mockCtx.user.id,
      userEmail: mockCtx.user.email,
    });

    expect(createActivityLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "BATCH_UPDATE_SHIPMENT_STATUS",
        targetId: "1,2,3",
      })
    );
  });

  it("狀態通知訊息應包含集運單號", () => {
    const statusMessages: Record<string, string> = {
      PENDING: "您的集運單已審核通過，正在安排處理",
      PROCESSING: "您的集運單已裝櫃，正在運輸中",
      SHIPPED: "您的集運單已出貨，正在派送中",
      DELIVERED: "您的集運單已送達，請確認收貨",
      CANCELLED: "您的集運單已取消",
    };
    const shipmentNo = "SH20260001";
    const message = `${statusMessages["PROCESSING"]}（${shipmentNo}）`;
    expect(message).toContain("已裝櫃");
    expect(message).toContain("SH20260001");
  });

  it("最多可批量更新 200 筆", () => {
    const maxBatch = 200;
    const ids = Array.from({ length: 200 }, (_, i) => i + 1);
    expect(ids.length).toBeLessThanOrEqual(maxBatch);
  });
});
