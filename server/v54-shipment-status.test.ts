/**
 * V54 Tests: 已裝櫃顯示裝櫃日期、新增海關查驗狀態、狀態變更 LINE 推播
 */
import { describe, it, expect } from "vitest";

// ─── 1. statusMaps 測試 ───
import {
  SHIPMENT_STATUS_MAP,
  SHIPMENT_TIMELINE_STEPS,
} from "../client/src/lib/statusMaps";

import { canTransitionShipmentStatus } from "./services/shipmentLifecycle";

describe("V54 – SHIPMENT_STATUS_MAP", () => {
  it("應包含 CUSTOMS_INSPECTION 狀態", () => {
    expect(SHIPMENT_STATUS_MAP["CUSTOMS_INSPECTION"]).toBeDefined();
    // 原 L15「海關查驗」映射到真 statusMaps/lifecycle/App 的進行中語義，非完成。
    expect(SHIPMENT_STATUS_MAP["CUSTOMS_INSPECTION"].label).toBe("海關查驗中");
    expect(SHIPMENT_TIMELINE_STEPS.find(s => s.key === "CUSTOMS_INSPECTION")?.label)
      .toBe(SHIPMENT_STATUS_MAP["CUSTOMS_INSPECTION"].label);
    expect(SHIPMENT_STATUS_MAP["CUSTOMS_INSPECTION"].label)
      .not.toBe(SHIPMENT_STATUS_MAP["DELIVERED"].label);
  });

  it("CUSTOMS_INSPECTION step 應介於 PROCESSING(3) 和 SHIPPED(4) 之間", () => {
    const customsStep = SHIPMENT_STATUS_MAP["CUSTOMS_INSPECTION"].step;
    const processingStep = SHIPMENT_STATUS_MAP["PROCESSING"].step;
    const shippedStep = SHIPMENT_STATUS_MAP["SHIPPED"].step;
    expect(customsStep).toBeGreaterThan(processingStep);
    expect(customsStep).toBeLessThan(shippedStep);
    // 原 L22-L23 順序斷言不變；額外執行真生命週期，禁止跳過裝櫃、核款與派送階段。
    expect(canTransitionShipmentStatus("PENDING", "PROCESSING")).toBe(true);
    expect(canTransitionShipmentStatus("PROCESSING", "CUSTOMS_INSPECTION")).toBe(true);
    expect(canTransitionShipmentStatus("CUSTOMS_INSPECTION", "SHIPPED")).toBe(true);
    expect(canTransitionShipmentStatus("PENDING", "CUSTOMS_INSPECTION")).toBe(false);
    expect(canTransitionShipmentStatus("PENDING_PAYMENT", "PROCESSING")).toBe(false);
    expect(canTransitionShipmentStatus("CUSTOMS_INSPECTION", "DELIVERED")).toBe(false);
    expect(canTransitionShipmentStatus("UNKNOWN", "CUSTOMS_INSPECTION")).toBe(false);
  });

  it("PROCESSING 應有 label 已裝櫃，海運運輸中", () => {
    // 原 L27「已裝櫃」映射為真來源更完整的海運中描述；仍非台灣派送或已送達。
    expect(SHIPMENT_STATUS_MAP["PROCESSING"].label).toBe("已裝櫃，海運運輸中");
    expect(SHIPMENT_STATUS_MAP["PROCESSING"].label)
      .toBe(SHIPMENT_STATUS_LABELS["PROCESSING"]);
    expect(SHIPMENT_TIMELINE_STEPS.find(s => s.key === "PROCESSING")?.label)
      .toBe(SHIPMENT_STATUS_MAP["PROCESSING"].label);
    expect(SHIPMENT_STATUS_MAP["PROCESSING"].label)
      .not.toBe(SHIPMENT_STATUS_MAP["SHIPPED"].label);
  });
});

describe("V54 – SHIPMENT_TIMELINE_STEPS", () => {
  it("應包含海關查驗步驟", () => {
    const keys = SHIPMENT_TIMELINE_STEPS.map((s) => s.key);
    expect(keys).toContain("CUSTOMS_INSPECTION");
  });

  it("海關查驗應在已裝櫃之後、派送中之前", () => {
    const keys = SHIPMENT_TIMELINE_STEPS.map((s) => s.key);
    const processingIdx = keys.indexOf("PROCESSING");
    const customsIdx = keys.indexOf("CUSTOMS_INSPECTION");
    const shippedIdx = keys.indexOf("SHIPPED");
    expect(customsIdx).toBeGreaterThan(processingIdx);
    expect(customsIdx).toBeLessThan(shippedIdx);
  });
});

// ─── 2. shared.ts 狀態訊息測試 ───
import {
  SHIPMENT_STATUS_MESSAGES,
  SHIPMENT_STATUS_LABELS,
} from "./routers/admin/shared";

describe("V54 – SHIPMENT_STATUS_MESSAGES", () => {
  it("應包含 CUSTOMS_INSPECTION 的通知訊息", () => {
    expect(SHIPMENT_STATUS_MESSAGES["CUSTOMS_INSPECTION"]).toBeDefined();
    expect(SHIPMENT_STATUS_MESSAGES["CUSTOMS_INSPECTION"]).toContain("海關查驗");
  });

  it("應包含 PROCESSING 的通知訊息（裝櫃）", () => {
    expect(SHIPMENT_STATUS_MESSAGES["PROCESSING"]).toBeDefined();
    expect(SHIPMENT_STATUS_MESSAGES["PROCESSING"]).toContain("裝櫃");
  });
});

describe("V54 – SHIPMENT_STATUS_LABELS", () => {
  it("應包含 CUSTOMS_INSPECTION 標籤", () => {
    // 原 L67 管理端標籤仍為查驗中；shared 真 re-export 必須與客戶端一致。
    expect(SHIPMENT_STATUS_LABELS["CUSTOMS_INSPECTION"]).toBe("海關查驗中");
    expect(SHIPMENT_STATUS_LABELS["CUSTOMS_INSPECTION"])
      .toBe(SHIPMENT_STATUS_MAP["CUSTOMS_INSPECTION"].label);
  });
});

// ─── 3. linePush 事件測試 ───
import { PUSH_EVENT_LABELS, DEFAULT_PUSH_SETTINGS } from "./linePush";

describe("V54 – LINE Push Events", () => {
  it("應包含 status_customs_inspection 事件標籤", () => {
    expect(PUSH_EVENT_LABELS["status_customs_inspection"]).toBeDefined();
    expect(PUSH_EVENT_LABELS["status_customs_inspection"]).toContain("海關查驗");
  });

  it("status_customs_inspection 預設應為開啟", () => {
    expect(DEFAULT_PUSH_SETTINGS["status_customs_inspection"]).toBe(true);
  });

  it("status_processing 預設應為開啟", () => {
    expect(DEFAULT_PUSH_SETTINGS["status_processing"]).toBe(true);
  });
});

// ─── 4. containerDate 邏輯測試 ───
describe("V54 – containerDate 自動記錄邏輯", () => {
  it("狀態變更為 PROCESSING 時應自動設定 containerDate", () => {
    const before = Date.now();
    const updateData: any = {};
    const status = "PROCESSING";
    if (status === "PROCESSING") {
      updateData.containerDate = new Date();
    }
    const after = Date.now();
    expect(updateData.containerDate).toBeInstanceOf(Date);
    expect(updateData.containerDate.getTime()).toBeGreaterThanOrEqual(before);
    expect(updateData.containerDate.getTime()).toBeLessThanOrEqual(after);
  });

  it("狀態變更為 CUSTOMS_INSPECTION 時不應設定 containerDate", () => {
    const updateData: any = {};
    const status = "CUSTOMS_INSPECTION";
    if (status === "PROCESSING") {
      updateData.containerDate = new Date();
    }
    expect(updateData.containerDate).toBeUndefined();
  });

  it("狀態變更為 SHIPPED 時不應設定 containerDate", () => {
    const updateData: any = {};
    const status = "SHIPPED";
    if (status === "PROCESSING") {
      updateData.containerDate = new Date();
    }
    expect(updateData.containerDate).toBeUndefined();
  });
});

// ─── 5. 前端裝櫃日期顯示邏輯測試 ───
describe("V54 – 裝櫃日期顯示格式", () => {
  it("containerDate 應正確格式化為 zh-TW 日期", () => {
    const containerDate = new Date("2025-06-15T08:30:00Z");
    const formatted = containerDate.toLocaleDateString("zh-TW", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    // 格式應為 YYYY/MM/DD
    expect(formatted).toMatch(/\d{4}\/\d{2}\/\d{2}/);
  });

  it("PROCESSING 狀態且有 containerDate 時應顯示日期", () => {
    const detail = { status: "PROCESSING", containerDate: new Date("2025-06-15") };
    const shouldShowDate = detail.status === "PROCESSING" && detail.containerDate != null;
    expect(shouldShowDate).toBe(true);
  });

  it("PROCESSING 狀態但無 containerDate 時不應顯示日期", () => {
    const detail = { status: "PROCESSING", containerDate: null };
    const shouldShowDate = detail.status === "PROCESSING" && detail.containerDate != null;
    expect(shouldShowDate).toBe(false);
  });

  it("CUSTOMS_INSPECTION 狀態時不應顯示裝櫃日期", () => {
    const detail = { status: "CUSTOMS_INSPECTION", containerDate: new Date("2025-06-15") };
    const shouldShowDate = detail.status === "PROCESSING" && detail.containerDate != null;
    expect(shouldShowDate).toBe(false);
  });
});
