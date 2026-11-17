import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Pool, type PoolClient } from "pg";
import { shipments } from "../drizzle/schema";
import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from "./services/pricing";
import {
  assertSeaSettlementReady, calculateConfirmedSeaSettlement,
  type FinalShipmentPackedUnit, type SeaSettlementContext,
} from "./services/seaExpressSettlement";

const io = vi.hoisted(() => {
  const forbidden = (..._args: unknown[]): never => { throw new Error("V398_PRECISION_UNINJECTED_IO_FORBIDDEN"); };
  return { forbidden: vi.fn(forbidden) };
});
vi.mock("./db", () => { throw new Error("V398_PRECISION_DEFAULT_DB_FORBIDDEN"); });
vi.mock("./db.ts", () => { throw new Error("V398_PRECISION_DEFAULT_DB_FORBIDDEN"); });
vi.mock("./db/core", () => { throw new Error("V398_PRECISION_DEFAULT_DB_CORE_FORBIDDEN"); });
vi.mock("./_core/env", () => ({ ENV: {} }));

const measurementColumns = ["totalWeight", "totalCbm", "totalCai"] as const;
type ReadyInput = Parameters<typeof assertSeaSettlementReady>[0];
function fixture(weight = 8) {
  const rates = normalizeRateConfig({ ...DEFAULT_RATE_CONFIG,
    categories: { ...DEFAULT_RATE_CONFIG.categories, express: { name: "QA明確海快", description: "Synthetic", pricingMode: "sea_express", weightRate: 52, volumeRate: 52 } },
    seaExpress: { ...DEFAULT_RATE_CONFIG.seaExpress, volumeDivisor: 9000, minWeightForFreeDelivery: 10, underweightDeliveryFee: 100, maxPackedWeight: 30, minimumCharge: 0 },
  });
  const context: SeaSettlementContext = { version: 398, mode: "sea_express", ratesSnapshot: rates, discountRate: 1, deliveryRate: 0, additionalServiceItems: [],
    sources: [1, 2].map(packageId => ({ packageId, sourceBoxNumber: 1, category: "express", weight: 4, trackingNumber: `QA_${packageId}`, productName: "QA source-only 4kg" })),
  };
  const unit: FinalShipmentPackedUnit = { id: "QA_FINAL", packingUnit: "final_packed_unit", measurementStatus: "measured", weight, length: 60, width: 30, height: 60,
    sources: context.sources.map(({ packageId, sourceBoxNumber }) => ({ packageId, sourceBoxNumber })),
  };
  const result = calculateConfirmedSeaSettlement(context, [unit]);
  const row: ReadyInput = { totalCost: result.totalCost, totalWeight: result.totalActualWeight, totalCbm: result.totalCbm, totalCai: result.totalVolumetricCai, warehouseId: 1, revision: 2, packageCount: 2,
    // Match persisted JSON: repeated source references become independent objects.
    breakdownJson: JSON.parse(JSON.stringify({ ...result.breakdown,
      warehouseSnapshot: { id: 1, code: "QA", name: "QA", recipient: "QA", phone: "QA_NOT_PHONE", address: "QA never deliver", postalCode: "" },
      packingVerification: { source: "warehouse_admin", actorUserId: 90, warehouseId: 1, measuredAt: "2026-11-17T00:00:00.000Z", note: "QA trustworthy warehouse measurement", confirmedRevision: 2 },
    })),
  };
  return { row, result };
}
function setPath(row: ReadyInput, path: string[], value: unknown) {
  let parent: unknown = row;
  for (const key of path.slice(0, -1)) {
    if (parent === null || typeof parent !== "object") throw new Error("QA_OBJECT_REQUIRED");
    parent = (parent as Record<string, unknown>)[key];
  }
  if (parent === null || typeof parent !== "object") throw new Error("QA_OBJECT_REQUIRED");
  (parent as Record<string, unknown>)[path[path.length - 1]] = value;
}
function rejected(row: ReadyInput) {
  expect(() => assertSeaSettlementReady(row)).toThrow(expect.objectContaining({ code: "PRECONDITION_FAILED" }));
}
/** Adjacent binary32 value, not an arbitrary epsilon. Fixtures are positive. */
function nextReal(value: number) {
  const view = new DataView(new ArrayBuffer(4));
  view.setFloat32(0, value); view.setUint32(0, view.getUint32(0) + 1);
  return view.getFloat32(0);
}
function subRealDoubleChange(value: number) {
  const changed = value + Math.abs(value) * Number.EPSILON;
  expect(changed).not.toBe(value);
  expect(Math.fround(changed)).toBe(Math.fround(value));
  return changed;
}

describe("V398 exact persistence contract (offline, no database)", () => {
  it("schema contract is real for only the three non-monetary measurement aggregates", () => {
    for (const key of measurementColumns) expect(shipments[key].getSQLType()).toBe("real");
  });
  it("canonical 724 quote and original full evidence remain unchanged and unmutated", () => {
    const { row, result } = fixture(); const before = structuredClone(row);
    expect(result.totalCost).toBe(724); expect(result.totalVolumetricCai).toBe(3.8139633435745313);
    expect(result.breakdown.packages[0]).toMatchObject({ freight: 624, deliveryFee: 100, weight: 8, volumetricWeight: 12, volumeCm3: 108000 });
    expect(assertSeaSettlementReady(row)?.finalTotal).toBe(724); expect(row).toEqual(before);
  });
  it("accepts the actual PostgreSQL shortest-decimal 724 representation without rewriting it", () => {
    const { row } = fixture(); row.totalCbm = 0.11; row.totalCai = 3.8139634;
    expect(row.totalCai).not.toBe(fixture().result.totalVolumetricCai);
    const before = structuredClone(row);
    expect(assertSeaSettlementReady(row)?.finalTotal).toBe(724); expect(row).toEqual(before);
  });
  it("all three persisted binary32 aggregates may differ from JS doubles; JSON originals stay exact", () => {
    const { row } = fixture(8.01);
    for (const key of measurementColumns) {
      const canonical = row[key]; expect(typeof canonical).toBe("number");
      row[key] = Math.fround(canonical as number); expect(row[key]).not.toBe(canonical);
    }
    const before = structuredClone(row);
    expect(assertSeaSettlementReady(row)?.packedUnits[0].weight).toBe(8.01); expect(row).toEqual(before);
  });
  it.each(measurementColumns)("rejects an adjacent persisted real for %s", key => {
    const { row } = fixture(8.01); row[key] = nextReal(row[key] as number); rejected(row);
  });
  const invalidValues: Array<[string, unknown]> = [["NaN", NaN], ["Infinity", Infinity], ["-Infinity", -Infinity], ["null", null], ["undefined", undefined], ["numeric string", "8"], ["boolean", true], ["array", [8]], ["object", {}], ["boxed number", new Number(8)], ["finite overflow", Number.MAX_VALUE], ["negative overflow", -Number.MAX_VALUE], ["nonzero underflow", Number.MIN_VALUE], ["negative underflow", -Number.MIN_VALUE]];
  for (const key of measurementColumns) {
    it.each(invalidValues)(`rejects ${key} %s before real comparison`, (_name, value) => {
      const { row } = fixture(); setPath(row, [key], value); rejected(row);
    });
    it(`rejects zero ${key} for a positive canonical aggregate`, () => { const { row } = fixture(); row[key] = 0; rejected(row); });
  }
  it("rejects a finite canonical CAI overflowing binary32 even when both doubles match", () => {
    const { row } = fixture(); setPath(row, ["breakdownJson", "seaSettlementContext", "ratesSnapshot", "seaExpress", "caiVolumeDivisor"], 1e-35);
    const data = row.breakdownJson as ReturnType<typeof fixture>["result"]["breakdown"];
    const result = calculateConfirmedSeaSettlement(data.seaSettlementContext, [{ id: "QA_FINAL", packingUnit: "final_packed_unit", measurementStatus: "measured", length: 60, width: 30, height: 60, weight: 8, sources: [{ packageId: 1, sourceBoxNumber: 1 }, { packageId: 2, sourceBoxNumber: 1 }] }]);
    Object.assign(row.breakdownJson, result.breakdown); row.totalCai = result.totalVolumetricCai;
    expect(Number.isFinite(row.totalCai)).toBe(true); expect(Math.fround(row.totalCai)).toBe(Infinity); rejected(row);
  });
  it("rejects nonzero canonical CAI underflowing binary32 instead of treating it as persisted zero", () => {
    const { row } = fixture(); const data = row.breakdownJson as ReturnType<typeof fixture>["result"]["breakdown"];
    data.seaSettlementContext.ratesSnapshot.seaExpress.caiVolumeDivisor = 1e308;
    const result = calculateConfirmedSeaSettlement(data.seaSettlementContext, [{ id: "QA_FINAL", packingUnit: "final_packed_unit", measurementStatus: "measured", length: 60, width: 30, height: 60, weight: 8, sources: [{ packageId: 1, sourceBoxNumber: 1 }, { packageId: 2, sourceBoxNumber: 1 }] }]);
    Object.assign(row.breakdownJson, result.breakdown); row.totalCai = 0;
    expect(result.totalVolumetricCai).toBeGreaterThan(0); expect(Math.fround(result.totalVolumetricCai)).toBe(0); rejected(row);
  });
  it.each(["totalCost", "finalTotal", "both"])("money %s remains strictly exact even inside the same real bucket", target => {
    const { row } = fixture(); const changed = subRealDoubleChange(724);
    if (target !== "finalTotal") row.totalCost = changed;
    if (target !== "totalCost") setPath(row, ["breakdownJson", "finalTotal"], changed);
    rejected(row);
  });
  const exactFields: Array<[string, string[], number]> = [
    ["raw weight", ["packages", "0", "weight"], 8], ["raw length", ["packages", "0", "length"], 60],
    ["raw width", ["packages", "0", "width"], 30], ["raw height", ["packages", "0", "height"], 60],
    ["derived CAI", ["packages", "0", "volumeCai"], 3.8139633435745313], ["raw total CBM", ["totalVolumeCbm"], 0.108],
    ["freight", ["packages", "0", "freight"], 624], ["delivery fee", ["packages", "0", "deliveryFee"], 100],
    ["subtotal", ["subtotal"], 624], ["surcharge", ["surcharges", "0", "amount"], 100],
    ["applied rate", ["packages", "0", "ratePerKg"], 52], ["applied rule", ["packages", "0", "rulesApplied", "caiVolumeDivisor"], 28317],
    ["frozen rate", ["seaSettlementContext", "ratesSnapshot", "categories", "express", "weightRate"], 52],
    ["frozen divisor", ["seaSettlementContext", "ratesSnapshot", "seaExpress", "caiVolumeDivisor"], 28317],
    ["source weight", ["seaSettlementContext", "sources", "0", "weight"], 4],
    ["source copy", ["packages", "0", "sourceBoxes", "0", "weight"], 4],
  ];
  it.each(exactFields)("JSON %s is not rounded/tolerated even within one real bucket", (_name, path, value) => {
    const { row } = fixture(); setPath(row, ["breakdownJson", ...path], subRealDoubleChange(value)); rejected(row);
  });
  it.each(["source reference", "missing detail", "missing source", "invalid rate", "verification source"])("complete evidence rejects %s", target => {
    const { row } = fixture();
    if (target === "source reference") setPath(row, ["breakdownJson", "packages", "0", "sourceBoxes", "0", "packageId"], 999);
    if (target === "missing detail") setPath(row, ["breakdownJson", "packages", "0", "freight"], undefined);
    if (target === "missing source") setPath(row, ["breakdownJson", "packages", "0", "sourceBoxes"], []);
    if (target === "invalid rate") setPath(row, ["breakdownJson", "seaSettlementContext", "ratesSnapshot", "categories", "express", "weightRate"], "52");
    if (target === "verification source") setPath(row, ["breakdownJson", "packingVerification", "source"], "customer");
    rejected(row);
  });
  it.each([{ mode: "sea_furniture", settlementVersion: 398 }, { mode: "sea_express", settlementVersion: 397 }, { finalTotal: 99 }])("does not recalculate or mutate other sea/historical snapshots %#", breakdownJson => {
    const row = { breakdownJson, totalCost: 99, totalCai: NaN }; const before = structuredClone(row);
    expect(assertSeaSettlementReady(row)).toBeNull(); expect(row).toEqual(before);
  });
});

function authorized(value: string | undefined) {
  if (!value) throw new Error("V398_PRECISION_DEDICATED_URL_REQUIRED");
  const url = new URL(value);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || url.hostname !== "127.0.0.1" || url.port !== "5432" || url.pathname !== "/v394_qa" || url.search || url.hash) throw new Error("V398_PRECISION_UNAUTHORIZED_TARGET");
  return value;
}
let pool: Pool | undefined, client: PoolClient | undefined, locked = false, rolledBack = false;
describe.skipIf(process.env.V394_MALL_POSTGRES_QA !== "1" || process.env.V398_SEA_PRECISION_POSTGRES_QA !== "1")("V398 actual dedicated PostgreSQL precision roundtrip", () => {
  beforeAll(async () => {
    const connect = Socket.prototype.connect;
    vi.spyOn(Socket.prototype, "connect").mockImplementation(function (this: Socket, ...args: unknown[]): Socket {
      const first = Array.isArray(args[0]) ? args[0][0] : args[0];
      const options = first !== null && typeof first === "object" ? first as Record<string, unknown> : null;
      const host = options?.host ?? (typeof first === "number" ? args[1] : undefined), port = options?.port ?? first;
      if (host !== "127.0.0.1" || String(port) !== "5432" || options?.path !== undefined) return io.forbidden();
      return Reflect.apply(connect, this, args) as Socket;
    });
    vi.spyOn(http, "request").mockImplementation(io.forbidden); vi.spyOn(http, "get").mockImplementation(io.forbidden);
    vi.spyOn(https, "request").mockImplementation(io.forbidden); vi.spyOn(https, "get").mockImplementation(io.forbidden); vi.stubGlobal("fetch", io.forbidden);
    pool = new Pool({ connectionString: authorized(process.env.V394_TEST_DATABASE_URL), ssl: false, max: 1, connectionTimeoutMillis: 5000, options: "-c statement_timeout=15000 -c lock_timeout=8000 -c timezone=UTC" });
    client = await pool.connect();
    expect((await client.query("SELECT current_database() AS db, host(inet_server_addr()) AS host, inet_server_port() AS port")).rows).toEqual([{ db: "v394_qa", host: "127.0.0.1", port: 5432 }]);
    await client.query("SELECT pg_advisory_lock(hashtext('v394:test-global'))"); locked = true;
    await client.query("BEGIN");
  }, 30000);
  afterAll(async () => {
    try { if (client) { await client.query("ROLLBACK"); rolledBack = true; } expect(io.forbidden).not.toHaveBeenCalled(); }
    finally {
      try { if (client && locked) { expect((await client.query("SELECT pg_advisory_unlock(hashtext('v394:test-global')) AS unlocked")).rows).toEqual([{ unlocked: true }]); locked = false; } }
      finally { client?.release(); await pool?.end(); vi.restoreAllMocks(); vi.unstubAllGlobals(); }
      console.log(`V398_PRECISION_POSTGRES CLEANUP rollback=${rolledBack} advisoryReleased=${!locked} writes=0 remoteCalls=${io.forbidden.mock.calls.length}`);
    }
  });
  it("verifies live schema and real/JSONB roundtrip; 724 remains ready and adjacent-real tampering fails", async () => {
    if (!client) throw new Error("V398_PRECISION_CLIENT_REQUIRED");
    const types = await client.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='shipments' AND column_name = ANY($1::text[]) ORDER BY column_name", [[...measurementColumns]]);
    expect(types.rows).toEqual([{ column_name: "totalCai", data_type: "real" }, { column_name: "totalCbm", data_type: "real" }, { column_name: "totalWeight", data_type: "real" }]);
    for (const weight of [8, 8.01]) {
      const { row, result } = fixture(weight), before = structuredClone(row.breakdownJson);
      const saved = await client.query('SELECT $1::real AS "totalWeight", $2::real AS "totalCbm", $3::real AS "totalCai", $4::jsonb AS "breakdownJson"', [row.totalWeight, row.totalCbm, row.totalCai, JSON.stringify(row.breakdownJson)]);
      Object.assign(row, saved.rows[0]);
      expect(row.breakdownJson).toEqual(before);
      expect(assertSeaSettlementReady(row)?.finalTotal).toBe(724);
      console.log(`V398_PRECISION_POSTGRES REAL_ROUNDTRIP weight=${weight} storedWeight=${row.totalWeight} storedCbm=${row.totalCbm} storedCai=${row.totalCai} canonicalCai=${result.totalVolumetricCai} totalCost=${row.totalCost} ready=true`);
      for (const key of measurementColumns) { const changed = structuredClone(row); changed[key] = nextReal(row[key] as number); rejected(changed); }
      const money = structuredClone(row); money.totalCost = subRealDoubleChange(724); rejected(money);
      const evidence = structuredClone(row); setPath(evidence, ["breakdownJson", "packages", "0", "volumeCai"], Math.fround(result.totalVolumetricCai)); rejected(evidence);
    }
  });
});
