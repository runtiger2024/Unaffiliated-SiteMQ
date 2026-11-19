import { describe, expect, it } from "vitest";
import { assertSameWarehouse } from "../shared/warehouse";
import { sameShipmentWarehouse } from "./services/warehouses";

describe("V409 explicit warehouse correction, never a hidden default", () => {
  it("reproduces missing legacy binding mixed with target warehouse rejection", () => {
    expect(() => sameShipmentWarehouse([{ warehouseId: null }, { warehouseId: 1 }], 1)).toThrow("包裹倉庫不同或尚未確認");
  });
  it("explicitly normalized package rows pass the real shipment warehouse helper", () => {
    expect(sameShipmentWarehouse([{ warehouseId: 1 }, { warehouseId: 1 }], 1)).toBe(1);
  });
  it("all legacy remains null and is not silently treated as target", () => {
    expect(sameShipmentWarehouse([{ warehouseId: null }, { warehouseId: null }])).toBeNull();
    expect(() => sameShipmentWarehouse([{ warehouseId: null }], 1)).toThrow("選擇的倉庫與包裹不一致");
  });
  it("future genuinely different warehouses still cannot merge", () => {
    expect(() => sameShipmentWarehouse([{ warehouseId: 1 }, { warehouseId: 2 }], 1)).toThrow();
    expect(() => sameShipmentWarehouse([{ warehouseId: 1 }], 2)).toThrow();
  });
  it("empty selection and invalid binding stay rejected", () => {
    expect(() => assertSameWarehouse([])).toThrow("請選擇包裹");
    for (const id of [0, -1, NaN, 1.5]) expect(() => assertSameWarehouse([id])).toThrow("倉庫資料無效");
  });
});
