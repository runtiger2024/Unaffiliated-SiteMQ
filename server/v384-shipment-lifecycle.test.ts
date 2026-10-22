import { describe, expect, it } from "vitest";
import {
  SHIPMENT_STATUS_LABELS,
  buildShipmentTimeline,
  canTransitionShipmentStatus,
  cancellationBlockReason,
} from "./services/shipmentLifecycle";

describe("V384 集運生命週期與安全取消", () => {
  it("完整定義 App、網站與管理端共用的十種狀態中文", () => {
    expect(SHIPMENT_STATUS_LABELS.CUSTOMS_INSPECTION).toBe("海關查驗中");
    expect(SHIPMENT_STATUS_LABELS.OCEAN_EXPRESS).toBe("已轉海快，待裝櫃");
    expect(SHIPMENT_STATUS_LABELS.DELIVERED).toBe("已送達");
  });

  it("僅允許受控的海快與物流狀態轉換", () => {
    expect(canTransitionShipmentStatus("PENDING", "OCEAN_EXPRESS")).toBe(true);
    expect(canTransitionShipmentStatus("OCEAN_EXPRESS", "PROCESSING")).toBe(true);
    expect(canTransitionShipmentStatus("PROCESSING", "CUSTOMS_INSPECTION")).toBe(true);
    expect(canTransitionShipmentStatus("CUSTOMS_INSPECTION", "SHIPPED")).toBe(true);
    expect(canTransitionShipmentStatus("DELIVERED", "PROCESSING")).toBe(false);
    expect(canTransitionShipmentStatus("PROCESSING", "RETURNED")).toBe(false);
  });

  it("阻擋已付款、已開票或已裝櫃的直接取消", () => {
    expect(cancellationBlockReason({ status: "PENDING_PAYMENT" })).toBeNull();
    expect(cancellationBlockReason({ status: "PENDING", paymentStatus: "paid" })).toContain("付款");
    expect(cancellationBlockReason({ status: "AWAITING_REVIEW", paymentProof: "WALLET_PAY" })).toContain("付款");
    expect(cancellationBlockReason({ status: "PENDING", invoiceNumber: "AB12345678" })).toContain("發票");
    expect(cancellationBlockReason({ status: "PROCESSING" })).toContain("裝櫃");
  });

  it("以實際事件建立可讀物流時間線，沒有事件時不虛構時間", () => {
    const eventAt = new Date("2026-10-22T02:00:00.000Z");
    const timeline = buildShipmentTimeline("CUSTOMS_INSPECTION", new Date("2026-10-20T02:00:00.000Z"), [
      { status: "PENDING", createdAt: new Date("2026-10-20T02:00:00.000Z") },
      { status: "PROCESSING", createdAt: new Date("2026-10-21T02:00:00.000Z") },
      { status: "CUSTOMS_INSPECTION", createdAt: eventAt, reason: "海關抽驗" },
    ]);
    expect(timeline.find((item) => item.key === "CUSTOMS_INSPECTION")).toMatchObject({ active: true, occurredAt: eventAt, reason: "海關抽驗" });
    expect(timeline.find((item) => item.key === "SHIPPED")?.occurredAt).toBeNull();
  });
});
