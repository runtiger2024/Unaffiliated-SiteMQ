import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildShipmentBoxManifest, formatShipmentNo, taipeiBusinessDate } from "./services/shipmentNumber";

describe("V381 台北日流水集運編號", () => {
  it("以台北營業日產生 LHYYYYMMDD011 起的編號", () => {
    expect(taipeiBusinessDate(new Date("2026-10-20T15:59:59.000Z"))).toBe("2026-10-20");
    expect(taipeiBusinessDate(new Date("2026-10-20T16:00:00.000Z"))).toBe("2026-10-21");
    expect(formatShipmentNo("2026-10-20", 11)).toBe("LH20261020011");
    expect(formatShipmentNo("2026-10-20", 12)).toBe("LH20261020012");
    expect(formatShipmentNo("2026-10-20", 13)).toBe("LH20261020013");
  });

  it("拒絕回繞或不符合規格的流水號", () => {
    expect(() => formatShipmentNo("2026/10/20", 11)).toThrow("營業日格式無效");
    expect(() => formatShipmentNo("2026-10-20", 10)).toThrow("流水號已達上限");
    expect(() => formatShipmentNo("2026-10-20", 1000)).toThrow("流水號已達上限");
  });

  it("單箱沿用母單號，多分箱依跨包裹實體順序使用 -1、-2 流水", () => {
    const single = buildShipmentBoxManifest("LH20261020011", [{ id: 80, arrivedBoxesJson: [{ boxNumber: 1, length: 100, width: 50, height: 40, weight: 20 }] }]);
    expect(single).toEqual(expect.arrayContaining([expect.objectContaining({ packageId: 80, sourceBoxNumber: 1, displaySequence: 1, shipmentBoxNo: "LH20261020011" })]));

    const multiple = buildShipmentBoxManifest("LH20261020011", [
      { id: 80, arrivedBoxesJson: [{ boxNumber: 2, length: 100, width: 50, height: 40, weight: 20 }, { boxNumber: 3, length: 80, width: 50, height: 40, weight: 10 }] },
      { id: 81, arrivedBoxesJson: [{ boxNumber: 1, length: 60, width: 40, height: 30, weight: 5 }] },
    ]);
    expect(multiple.map(({ shipmentBoxNo, displaySequence, packageId, sourceBoxNumber }) => ({ shipmentBoxNo, displaySequence, packageId, sourceBoxNumber }))).toEqual([
      { shipmentBoxNo: "LH20261020011-1", displaySequence: 1, packageId: 80, sourceBoxNumber: 2 },
      { shipmentBoxNo: "LH20261020011-2", displaySequence: 2, packageId: 80, sourceBoxNumber: 3 },
      { shipmentBoxNo: "LH20261020011-3", displaySequence: 3, packageId: 81, sourceBoxNumber: 1 },
    ]);
  });

  it("保留舊資料相容的單一虛擬分箱快照", () => {
    const boxes = buildShipmentBoxManifest("LH20261020011", [{ id: 80, arrivedBoxesJson: null }]);
    expect(boxes).toEqual([expect.objectContaining({ shipmentBoxNo: "LH20261020011", sourceBoxNumber: 1, displaySequence: 1 })]);
  });

  it("資料層以 PostgreSQL 原子 upsert 保留每日流水，並保存固定分箱快照", () => {
    const source = readFileSync(new URL("./db.ts", import.meta.url), "utf8");
    expect(source).toContain('INSERT INTO "shipment_number_counters"');
    expect(source).toContain('ON CONFLICT ("taipeiBusinessDate") DO UPDATE');
    expect(source).toContain('export async function createShipmentBoxes');

    const router = readFileSync(new URL("./routers/shipments.ts", import.meta.url), "utf8");
    expect(router).toContain("reserveNextShipmentNumber()");
    expect(router).toContain("buildShipmentBoxManifest(shipmentNo, validPkgs)");
    expect(router).toContain("await _tx.insert(shipmentBoxTable).values(shipmentBoxManifest.map((box) => ({ ...box, shipmentId: newId })))");
    expect(router).toContain("shipmentBoxNo: snapshot.shipmentBoxNo");
  });

  it("網站、iOS 與 Android 詳情均使用固定分箱物流編號，而非各頁自行重新編號", () => {
    const website = readFileSync(new URL("../client/src/pages/dashboard/Shipments.tsx", import.meta.url), "utf8");
    const admin = readFileSync(new URL("../client/src/pages/admin/AdminShipments.tsx", import.meta.url), "utf8");
    const mobile = readFileSync(new URL("../../piggy-mobile-full/app/shipment-detail.tsx", import.meta.url), "utf8");
    expect(website).toContain("shipmentBoxNoFor");
    expect(admin).toContain("shipmentBoxNoFor(pkg.id");
    expect(mobile).toContain("new Map((item?.shipmentBoxes || []).map((box) => [`${box.packageId}:${box.sourceBoxNumber}`, box]))");
    expect(mobile).toContain("shipmentBoxesBySource.get(`${pkg.id}:${sourceBoxNumber}`)");
    expect(mobile).toContain("const shipmentBoxNo = shipmentBox?.shipmentBoxNo");
    expect(mobile).toContain("{shipmentBoxNo || boxLabel(box, index)}");
  });
});
