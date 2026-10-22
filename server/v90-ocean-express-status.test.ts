import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { SHIPMENT_STATUS_LABELS, SHIPMENT_STATUS_MESSAGES } from "./routers/admin/shared";
import { canTransitionShipmentStatus } from "./services/shipmentLifecycle";

describe("V90／V384：轉海快包裹中間狀態", () => {
  it("提供統一且可理解的客戶與管理端標籤", () => {
    expect(SHIPMENT_STATUS_LABELS.OCEAN_EXPRESS).toBe("已轉海快，待裝櫃");
    expect(SHIPMENT_STATUS_MESSAGES.OCEAN_EXPRESS).toContain("海快包裹");
  });

  it("僅允許已審核集運單轉海快，且海快後須先裝櫃或以受控取消處理", () => {
    const source = readFileSync(resolve(__dirname, "routers/admin/shipments.ts"), "utf8");
    expect(canTransitionShipmentStatus("PENDING", "OCEAN_EXPRESS")).toBe(true);
    expect(canTransitionShipmentStatus("OCEAN_EXPRESS", "PROCESSING")).toBe(true);
    expect(canTransitionShipmentStatus("OCEAN_EXPRESS", "SHIPPED")).toBe(false);
    expect(source).toContain('input.status === "OCEAN_EXPRESS" && shipmentBefore?.status !== "PENDING"');
    expect(source).toContain('shipmentBefore?.status === "OCEAN_EXPRESS" && input.status');
    expect(source).toContain("canTransitionShipmentStatus");
  });

  it("網站與 App 時間線都將海快狀態置於已審核與裝櫃之間", () => {
    const maps = readFileSync(resolve(__dirname, "../client/src/lib/statusMaps.ts"), "utf8");
    const mobile = readFileSync(resolve(__dirname, "../../piggy-mobile-full/src/lib/shipmentStatus.ts"), "utf8");
    expect(maps).toContain('OCEAN_EXPRESS: { label: "已轉海快，待裝櫃"');
    expect(maps.indexOf('{ key: "PENDING"')).toBeLessThan(maps.indexOf('{ key: "OCEAN_EXPRESS"'));
    expect(maps.indexOf('{ key: "OCEAN_EXPRESS"')).toBeLessThan(maps.indexOf('{ key: "PROCESSING"'));
    expect(mobile).toContain('OCEAN_EXPRESS: "已轉海快，待裝櫃"');
  });
});
