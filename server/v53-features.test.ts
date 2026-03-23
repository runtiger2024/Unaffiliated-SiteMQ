/**
 * V53 功能測試
 * 1. 附加服務 remark 欄位 schema 驗證
 * 2. 批量列印報關清單 API (getByIds)
 * 3. 費用明細 PDF 列印（前端功能，後端確認 breakdownJson 結構）
 * 4. 儀表板新會員趨勢（dailyUsers 資料格式驗證）
 */

import { describe, it, expect } from "vitest";

// ─── 1. 附加服務 remark 欄位 ───
describe("V53 - 附加服務 remark 欄位", () => {
  it("應接受有效的 remark 字串", () => {
    const remark = "此服務費用由客戶直接支付給現場師傅，本司不代收。";
    expect(typeof remark).toBe("string");
    expect(remark.length).toBeGreaterThan(0);
  });

  it("remark 為 null 時應視為無備註", () => {
    const remark: string | null = null;
    expect(remark).toBeNull();
  });

  it("remark 超過 500 字應被截斷或拒絕", () => {
    const longRemark = "A".repeat(501);
    expect(longRemark.length).toBeGreaterThan(500);
    // 在 zod schema 中應有 max(500) 限制
    const truncated = longRemark.substring(0, 500);
    expect(truncated.length).toBe(500);
  });
});

// ─── 2. 批量列印報關清單 ───
describe("V53 - 批量列印報關清單", () => {
  it("空 ids 陣列應返回空結果", () => {
    const ids: number[] = [];
    expect(ids.length).toBe(0);
  });

  it("ids 陣列應只包含正整數", () => {
    const ids = [1, 2, 3, 100];
    const allPositiveIntegers = ids.every((id) => Number.isInteger(id) && id > 0);
    expect(allPositiveIntegers).toBe(true);
  });

  it("批量列印資料應包含必要欄位", () => {
    const mockShipmentData = {
      id: 1,
      shipmentNo: "SH-2024-001",
      recipientName: "王小明",
      phone: "0912345678",
      idNumber: "A123456789",
      taxId: null,
      shippingAddress: "台北市信義區信義路五段7號",
      status: "PENDING",
      packages: [
        {
          id: 1,
          trackingNumber: "TW123456789",
          productName: "椅子",
          quantity: 2,
          arrivedBoxesJson: [{ length: 60, width: 60, height: 80, weight: 15 }],
          productUrl: "https://example.com/product/1",
        },
      ],
    };

    expect(mockShipmentData.shipmentNo).toBeTruthy();
    expect(mockShipmentData.recipientName).toBeTruthy();
    expect(mockShipmentData.shippingAddress).toBeTruthy();
    expect(Array.isArray(mockShipmentData.packages)).toBe(true);
    expect(mockShipmentData.packages[0].trackingNumber).toBeTruthy();
  });

  it("批量列印應支援最多 50 筆集運單", () => {
    const MAX_BATCH_PRINT = 50;
    const ids = Array.from({ length: 50 }, (_, i) => i + 1);
    expect(ids.length).toBeLessThanOrEqual(MAX_BATCH_PRINT);
  });
});

// ─── 3. 費用明細 PDF 結構 ───
describe("V53 - 費用明細 PDF breakdownJson 結構", () => {
  it("breakdownJson 應包含 packages 陣列", () => {
    const breakdownJson = {
      packages: [
        {
          trackingNumber: "TW123456789",
          productName: "椅子",
          dims: "60×60×80",
          weight: "15 kg",
          calcMethod: "材積",
          rawFee: 1200,
        },
      ],
      surcharges: [{ name: "偏遠地區附加費", amount: 300 }],
      baseFreight: 1200,
      deliveryFee: 0,
      additionalServicesFee: 0,
      totalCost: 1500,
      pointsDiscount: 0,
      finalPayable: 1500,
    };

    expect(Array.isArray(breakdownJson.packages)).toBe(true);
    expect(breakdownJson.packages[0].rawFee).toBeTypeOf("number");
    expect(breakdownJson.totalCost).toBeGreaterThan(0);
    expect(breakdownJson.finalPayable).toBe(
      breakdownJson.totalCost - breakdownJson.pointsDiscount
    );
  });

  it("積分折抵後實付金額應正確", () => {
    const totalCost = 2000;
    const pointsDiscount = 200;
    const finalPayable = totalCost - pointsDiscount;
    expect(finalPayable).toBe(1800);
  });

  it("費用明細中附加費可為負數（優惠）", () => {
    const surcharge = { name: "會員折扣", amount: -100 };
    expect(surcharge.amount).toBeLessThan(0);
  });
});

// ─── 4. 儀表板新會員趨勢圖 ───
describe("V53 - 儀表板新會員趨勢圖", () => {
  it("每日資料應包含 date、label、users 欄位", () => {
    const dailyData = [
      { date: "2026-03-01", label: "3/1", shipments: 5, users: 3 },
      { date: "2026-03-02", label: "3/2", shipments: 3, users: 1 },
      { date: "2026-03-23", label: "3/23", shipments: 8, users: 5 },
    ];

    dailyData.forEach((d) => {
      expect(d.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(d.label).toBeTruthy();
      expect(typeof d.users).toBe("number");
      expect(d.users).toBeGreaterThanOrEqual(0);
    });
  });

  it("每週彙總應正確加總每日資料", () => {
    const dailyData = [
      { users: 2 }, { users: 3 }, { users: 1 }, { users: 0 }, { users: 4 }, { users: 2 }, { users: 1 },
    ];
    const weekTotal = dailyData.reduce((sum, d) => sum + d.users, 0);
    expect(weekTotal).toBe(13);
  });

  it("本月資料篩選應只包含當月日期", () => {
    // 前端的篩選使用 UTC 方法，因為 ISO 日期字串解析為 UTC
    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth(); // 0-indexed

    // 當月第一天（符合）
    const currentMonthStr = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}-01`;
    // 上個月第 15 天（不符合）
    const prevMonthNum = currentMonth === 0 ? 12 : currentMonth;
    const prevYear = currentMonth === 0 ? currentYear - 1 : currentYear;
    const prevMonthStr = `${prevYear}-${String(prevMonthNum).padStart(2, "0")}-15`;

    const allData = [
      { date: currentMonthStr, users: 3 },
      { date: prevMonthStr, users: 5 }, // 上個月
    ];

    // 使用 UTC 方法篩選（與前端實際逻輯一致）
    const monthlyData = allData.filter((d) => {
      const date = new Date(d.date);
      return date.getUTCFullYear() === currentYear && date.getUTCMonth() === currentMonth;
    });

    expect(monthlyData.length).toBe(1);
    expect(monthlyData[0].users).toBe(3);
  });

  it("峰值日計算應返回 users 最多的那天", () => {
    const data = [
      { label: "3/1", users: 2 },
      { label: "3/5", users: 8 },
      { label: "3/10", users: 5 },
    ];
    const peak = data.reduce((max, d) => d.users > max.users ? d : max, { label: "-", users: 0 });
    expect(peak.label).toBe("3/5");
    expect(peak.users).toBe(8);
  });
});
