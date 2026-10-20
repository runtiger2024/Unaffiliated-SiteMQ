import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

describe("V381 正式集運流水 migration", () => {
  it("要求明確 production 確認並拒絕 staging 執行", () => {
    const script = read("../scripts/ensure-production-shipment-numbering.mjs");
    expect(script).toContain('const confirmation = "YES_I_UNDERSTAND_SHIPMENT_NUMBERING_MIGRATION"');
    expect(script).toContain('process.env.STAGING_MODE === "true"');
    expect(script).toContain("RUN_PRODUCTION_SHIPMENT_NUMBERING_MIGRATION");
    expect(script).toContain('await client.query("BEGIN")');
    expect(script).toContain('await client.query("COMMIT")');
    expect(script).toContain('await client.query("ROLLBACK")');
  });

  it("以可重複執行的結構新增流水、分箱快照與唯一性約束", () => {
    const script = read("../scripts/ensure-production-shipment-numbering.mjs");
    expect(script).toContain('CREATE TABLE IF NOT EXISTS "shipment_boxes"');
    expect(script).toContain('CREATE TABLE IF NOT EXISTS "shipment_number_counters"');
    expect(script).toContain('ADD COLUMN IF NOT EXISTS "numberScheme"');
    expect(script).toContain('CREATE UNIQUE INDEX IF NOT EXISTS "shipmentBoxes_shipment_displaySequence_unique"');
    expect(script).toContain('CREATE UNIQUE INDEX IF NOT EXISTS "shipments_taipeiBusinessDate_dailySequence_unique"');

    const pkg = read("../package.json");
    expect(pkg).toContain('"db:ensure:production-shipment-numbering": "node scripts/ensure-production-shipment-numbering.mjs"');
  });
});
