import { describe, expect, it, vi } from "vitest";
import { applyShipmentNumberingSchema } from "./services/shipmentNumberingSchema";

describe("V381 集運流水啟動 schema 驗證", () => {
  it("在單一交易內建立所有可重複執行的結構", async () => {
    const execute = vi.fn(async () => undefined);

    await applyShipmentNumberingSchema(execute);

    const statements = execute.mock.calls.map(([statement]) => statement as string);
    expect(statements[0]).toBe("BEGIN");
    expect(statements.at(-1)).toBe("COMMIT");
    expect(statements).toContain('ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "dailySequence" integer');
    expect(statements.some(statement => statement.includes('CREATE TABLE IF NOT EXISTS "shipment_boxes"'))).toBe(true);
    expect(statements.some(statement => statement.includes('CREATE TABLE IF NOT EXISTS "shipment_number_counters"'))).toBe(true);
    expect(statements.some(statement => statement.includes('CREATE UNIQUE INDEX IF NOT EXISTS "shipments_taipeiBusinessDate_dailySequence_unique"'))).toBe(true);
  });

  it("任一結構操作失敗時會回滾交易", async () => {
    const execute = vi.fn(async (statement: string) => {
      if (statement.includes('CREATE TABLE IF NOT EXISTS "shipment_number_counters"')) {
        throw new Error("simulated migration failure");
      }
    });

    await expect(applyShipmentNumberingSchema(execute)).rejects.toThrow("simulated migration failure");
    expect(execute.mock.calls.map(([statement]) => statement)).toContain("ROLLBACK");
  });
});
