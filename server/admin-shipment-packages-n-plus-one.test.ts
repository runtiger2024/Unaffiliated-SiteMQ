import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

describe("管理端集運單批次詳情查詢效能", () => {
  it("以單次批次包裹查詢和 shipmentId Map 取代逐筆 getShipmentPackages", () => {
    const db = readFileSync(resolve(__dirname, "db/shipments.ts"), "utf-8");
    const router = readFileSync(resolve(__dirname, "routers/admin/shipments.ts"), "utf-8");
    expect(db).toContain("export async function getShipmentPackagesByShipmentIds(shipmentIds: number[])");
    expect(db).toContain("where(inArray(packages.shipmentId, uniqueIds))");
    expect(router).toContain("await getShipmentPackagesByShipmentIds(shipmentsData.map");
    expect(router).toContain("const packagesByShipmentId = new Map");
    expect(router).not.toContain("shipmentsData.map(async (s) => {\n          const pkgs = await getShipmentPackages(s.id)");
  });
});
