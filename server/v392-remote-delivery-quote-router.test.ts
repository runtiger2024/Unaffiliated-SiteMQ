import { beforeEach, describe, expect, it, vi } from "vitest";
import { detectRemoteArea, detectByZipCode } from "../shared/remoteAreaDetector";
import { getRemoteDeliveryOptions } from "../shared/remoteDeliveryConfig";

const state = vi.hoisted(() => ({ rows: [] as any[], selects: 0, hasDb: true }));
const dbMocks = vi.hoisted(() => ({
  getDb: vi.fn(async () => state.hasDb ? {
    select: () => ({ from: () => ({ where: async () => { state.selects += 1; return structuredClone(state.rows); } }) }),
  } : undefined),
  getSettingByKey: vi.fn(async () => null),
  upsertSetting: vi.fn(async () => undefined),
  createQuote: vi.fn(async () => 392),
  getQuoteById: vi.fn(async () => null),
  getUserPermissions: vi.fn(async () => []),
  withTransaction: vi.fn(),
}));
vi.mock("./db", () => dbMocks);
vi.mock("./db.ts", () => dbMocks);
vi.mock("./_core/sdk", () => ({ sdk: {} }));
import { createQuote, upsertSetting } from "./db";
import { router } from "./_core/trpc";
import { calculatorRouter } from "./routers/calculator";
import { remoteConfigFromRows, remoteSettingsRevision } from "./services/remoteDeliverySettings";

const root = router({ calculator: calculatorRouter });
let requestCounter = 0;
function caller() {
  return root.createCaller({ user: null, req: { headers: {}, ip: `v392-selection-${++requestCounter}` } } as any).calculator;
}
const zone = { id: "bamboo / stable", label: "竹南鎮", level: "remote_1" as const, fee: 2000, zipCodes: ["350"], areas: ["竹南鎮"] };
const road = {
  id: "confirmed road", label: "竹南中正路", scopeType: "road" as const,
  county: "苗栗縣", district: "竹南鎮", zipCodes: ["350"], matchTerms: ["中正路"],
};
function setConfig(fineRules = false, pending = false, coveragePolicy?: "legacy" | "confirmed_only") {
  state.rows = [{ key: "remote_area_zipcodes", value: {
    version: 2, zones: [{ ...zone, ...(fineRules ? { addressRules: [{ ...road, requiresConfirmation: pending }] } : {}) }],
    ...(coveragePolicy ? { coveragePolicy } : {}),
  } }];
}
function manual(optionId = "normal") {
  return { source: "manual" as const, optionId, expectedRevision: remoteSettingsRevision(state.rows) };
}
function auto(address = "苗栗縣竹南鎮中正路1號") {
  return { source: "auto" as const, address, expectedRevision: remoteSettingsRevision(state.rows) };
}
const item = { name: "測試包裹", weight: 20, length: 50, width: 40, height: 30 };
const modes = ["calculateSea", "calculateSeaExpress"] as const;
beforeEach(() => { vi.clearAllMocks(); state.selects = 0; state.hasDb = true; setConfig(); });

const measuredFinal = { packingUnit: "final_packed_unit" as const, measurementStatus: "estimated" as const, length: 50, width: 40, height: 30, weight: 20 };
for (const mode of modes) {
  const finalPacking = mode === "calculateSeaExpress" ? { packedUnits: [measuredFinal] } : {};
  describe(`V392 ${mode} reference remoteSelection`, () => {
    it("canonical manual fee overrides the submitted fee in result and persisted quote", async () => {
      setConfig(true);
      const option = getRemoteDeliveryOptions(remoteConfigFromRows(state.rows)).find(option => option.ruleId === road.id)!;
      const result = await caller()[mode]({ items: [item], ...finalPacking, deliveryLocationRate: 0, remoteSelection: manual(option.id) });
      expect(result).toMatchObject({ success: true, quoteId: 392, calculationResult: { remoteAreaRate: 2000 } });
      expect(result.calculationResult.remoteFee).toBeGreaterThan(0);
      expect(createQuote).toHaveBeenCalledTimes(1);
      expect(createQuote).toHaveBeenCalledWith(expect.objectContaining({ calculationResult: expect.objectContaining({ remoteAreaRate: 2000, remoteFee: result.calculationResult.remoteFee }) }));
      expect(state.selects).toBe(1);
    });
    it("auto fee is re-detected without trusting client zero or a supplied normal ID", async () => {
      setConfig(true);
      const result = await caller()[mode]({ items: [item], ...finalPacking, deliveryLocationRate: 0, remoteSelection: { ...auto(), optionId: "normal" } });
      expect(result.calculationResult.remoteAreaRate).toBe(2000);
      expect(result.calculationResult.remoteFee).toBeGreaterThan(0);
      expect(state.selects).toBe(1);
    });
    it("explicit manual normal remains zero even with client overcharge and confirmed-only policy", async () => {
      setConfig(true, false, "confirmed_only");
      const result = await caller()[mode]({ items: [item], ...finalPacking, deliveryLocationRate: 999999, remoteSelection: manual() });
      expect(result.calculationResult).toMatchObject({ remoteAreaRate: 0, remoteFee: 0 });
    });
    it("selection can omit the now-untrusted deliveryLocationRate field", async () => {
      setConfig(true);
      const result = await caller()[mode]({ items: [item], ...finalPacking, remoteSelection: auto() });
      expect(result.calculationResult.remoteAreaRate).toBe(2000);
    });
    it.each([0, 3210])("legacy naked rate %i is retained when no fine rules exist", async deliveryLocationRate => {
      const result = await caller()[mode]({ items: [item], ...finalPacking, deliveryLocationRate });
      expect(result.calculationResult.remoteAreaRate).toBe(deliveryLocationRate);
      expect(createQuote).toHaveBeenCalledTimes(1);
      expect(state.selects).toBe(1);
    });
    it("no-selection old mock DB with no config continues reference-pricing compatibility", async () => {
      state.hasDb = false;
      const result = await caller()[mode]({ items: [item], ...finalPacking, deliveryLocationRate: 1800 });
      expect(result).toMatchObject({ success: true, calculationResult: { remoteAreaRate: 1800 } });
      expect(createQuote).toHaveBeenCalledTimes(1);
    });
    it.each(["legacy", "confirmed_only"] as const)("fine rules reject naked requests before any writes with policy %s", async policy => {
      setConfig(true, false, policy);
      await expect(caller()[mode]({ items: [item], ...finalPacking, deliveryLocationRate: 0 })).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("更新至最新版") });
      expect(createQuote).not.toHaveBeenCalled();
      expect(upsertSetting).not.toHaveBeenCalled();
    });
    it("confirmed-only policy without fine rules also prevents naked writes", async () => {
      setConfig(false, false, "confirmed_only");
      await expect(caller()[mode]({ items: [item], ...finalPacking })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(createQuote).not.toHaveBeenCalled();
      expect(upsertSetting).not.toHaveBeenCalled();
    });
    it.each(["auto", "manual"] as const)("stale %s revision prevents both quote and usage writes", async source => {
      const selection = source === "manual" ? manual() : auto();
      selection.expectedRevision = "0".repeat(64);
      await expect(caller()[mode]({ items: [item], ...finalPacking, remoteSelection: selection })).rejects.toMatchObject({ code: "CONFLICT", message: expect.stringContaining("重新確認派送地區") });
      expect(createQuote).not.toHaveBeenCalled();
      expect(upsertSetting).not.toHaveBeenCalled();
      expect(state.selects).toBe(1);
    });
    it("forged manual identity cannot be persisted", async () => {
      await expect(caller()[mode]({ items: [item], ...finalPacking, remoteSelection: manual("2000") })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(createQuote).not.toHaveBeenCalled();
      expect(upsertSetting).not.toHaveBeenCalled();
    });
    it.each(["auto", "manual"] as const)("pending %s rule cannot yield a quote", async source => {
      setConfig(true, true);
      const option = getRemoteDeliveryOptions(remoteConfigFromRows(state.rows)).find(option => option.ruleId === road.id)!;
      const selection = source === "manual" ? manual(option.id) : auto();
      await expect(caller()[mode]({ items: [item], ...finalPacking, remoteSelection: selection })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(createQuote).not.toHaveBeenCalled();
      expect(upsertSetting).not.toHaveBeenCalled();
    });
    it.each(["unknown text", "中正區", "350台北市中正區"])("unusable auto address %s cannot persist a quote", async address => {
      await expect(caller()[mode]({ items: [item], ...finalPacking, remoteSelection: auto(address) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(createQuote).not.toHaveBeenCalled();
      expect(upsertSetting).not.toHaveBeenCalled();
    });
    it.each([
      { source: "manual", optionId: "normal" },
      { source: "manual", optionId: "normal", expectedRevision: "not-a-revision" },
      { source: "manual", expectedRevision: "a".repeat(64) },
      { source: "auto", address: " ", expectedRevision: "a".repeat(64) },
    ])("malformed selection %# is rejected at the schema before DB reads or writes", async remoteSelection => {
      await expect(caller()[mode]({ items: [item], ...finalPacking, remoteSelection: remoteSelection as any })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(state.selects).toBe(0);
      expect(createQuote).not.toHaveBeenCalled();
      expect(upsertSetting).not.toHaveBeenCalled();
    });
  });
}

describe("V392 detection configRevision contract", () => {
  it.each([
    ["350", "matched"],
    ["unknown text", "unresolved"],
    ["中正區", "ambiguous"],
    ["350台北市中正區", "conflict"],
    ["花蓮縣花蓮市中正路1號", "config_gap"],
  ])("address %s keeps every core result field (%s) with its loaded revision", async (address, status) => {
    state.rows[0].value.zones.push({ ...zone, id: "hualien", fee: 4500, label: "花蓮全區", areas: ["花蓮全區"], zipCodes: [] });
    const config = remoteConfigFromRows(state.rows);
    const core = detectRemoteArea(address, config);
    expect(core.resolutionStatus).toBe(status);
    expect(await caller().detectRemoteArea({ address })).toEqual({ ...core, configRevision: remoteSettingsRevision(state.rows) });
    expect(state.selects).toBe(1);
  });
  it.each(["350", "999", "abc", "300"])("ZIP endpoint preserves existing three-character token %s and result fields", async zipCode => {
    const core = detectByZipCode(zipCode, remoteConfigFromRows(state.rows));
    expect(await caller().detectByZipCode({ zipCode })).toEqual({ ...core, configRevision: remoteSettingsRevision(state.rows) });
    expect(state.selects).toBe(1);
  });
  it.each(["35", "35000", "350000"])("ZIP schema does not broaden the existing three-token contract to %s", async zipCode => {
    await expect(caller().detectByZipCode({ zipCode })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(state.selects).toBe(0);
  });
  it("a revision from detection works only for that snapshot, then becomes stale", async () => {
    setConfig(true);
    const detected = await caller().detectRemoteArea({ address: "苗栗縣竹南鎮中正路1號" });
    const selection = { ...auto(), expectedRevision: detected.configRevision };
    const result = await caller().calculateSea({ items: [item], remoteSelection: selection });
    expect(result.calculationResult.remoteAreaRate).toBe(detected.fee);
    state.rows[0].value.zones[0].fee = 3000;
    vi.mocked(createQuote).mockClear();
    vi.mocked(upsertSetting).mockClear();
    await expect(caller().calculateSea({ items: [item], remoteSelection: selection })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(createQuote).not.toHaveBeenCalled();
    expect(upsertSetting).not.toHaveBeenCalled();
  });
});
