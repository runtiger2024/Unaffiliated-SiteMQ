import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { SHIPMENT_STATUS_LABELS, SHIPMENT_STATUS_MESSAGES } from "./routers/admin/shared";

describe("V90：轉海快包裹中間狀態", () => {
  it("提供一致的客戶通知與管理端標籤", () => {
    expect(SHIPMENT_STATUS_LABELS.OCEAN_EXPRESS).toBe("轉海快包裹");
    expect(SHIPMENT_STATUS_MESSAGES.OCEAN_EXPRESS).toContain("海快包裹");
  });

  it("單筆與批量更新僅允許已審核集運單進入海快，並要求海快後先裝櫃或取消", () => {
    const source = readFileSync(resolve(__dirname, "routers/admin/shipments.ts"), "utf8");
    expect(source).toContain('input.status === "OCEAN_EXPRESS" && shipmentBefore?.status !== "PENDING"');
    expect(source).toContain('shipmentBefore?.status === "OCEAN_EXPRESS" && input.status');
    expect(source).toContain('z.enum(["PENDING", "OCEAN_EXPRESS", "PROCESSING"');
    expect(source).toContain('input.status === "OCEAN_EXPRESS" && shipment.status !== "PENDING"');
  });

  it("客戶與管理端時間軸都將海快狀態置於已審核與裝櫃之間", () => {
    const maps = readFileSync(resolve(__dirname, "../client/src/lib/statusMaps.ts"), "utf8");
    const mobile = readFileSync(resolve(__dirname, "../../piggy-mobile/app/shipments.tsx"), "utf8");
    expect(maps).toContain('OCEAN_EXPRESS: { label: "轉海快包裹"');
    expect(maps.indexOf('{ key: "PENDING"')).toBeLessThan(maps.indexOf('{ key: "OCEAN_EXPRESS"'));
    expect(maps.indexOf('{ key: "OCEAN_EXPRESS"')).toBeLessThan(maps.indexOf('{ key: "PROCESSING"'));
    expect(mobile).toContain('OCEAN_EXPRESS: "轉海快包裹"');
  });
});
