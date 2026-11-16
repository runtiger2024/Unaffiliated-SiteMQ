import { beforeEach, describe, expect, it, vi } from "vitest";
import { getRemoteDeliveryOptions, validateRemoteDeliveryConfig } from "../shared/remoteDeliveryConfig";
import { detectRemoteArea } from "../shared/remoteAreaDetector";

const state = vi.hoisted(() => ({ config: undefined as any }));
vi.mock("./services/remoteDeliverySettings", () => ({
  loadRemoteDeliverySettings: vi.fn(async () => state.config),
}));
import { loadRemoteDeliverySettings } from "./services/remoteDeliverySettings";
import { remoteDeliverySelectionSchema, resolveRemoteDeliverySelectionRate } from "./services/remoteDeliverySelection";

const revision = "a".repeat(64);
const district = { id: "bamboo / stable", label: "竹南鎮", level: "remote_1" as const, fee: 2000, zipCodes: ["350"], areas: ["竹南鎮"] };
const rule = {
  id: "road / confirmed", label: "竹南中正路", scopeType: "road" as const,
  county: "苗栗縣", district: "竹南鎮", zipCodes: ["350"], matchTerms: ["中正路"],
};
function config(extra: Record<string, unknown> = {}) {
  return { ...validateRemoteDeliveryConfig({ zones: [district, { ...district, id: "same fee", label: "三芝區", zipCodes: ["252"], areas: ["三芝區"] }], ...extra }), revision };
}
function withRules(pending = false) {
  return { ...validateRemoteDeliveryConfig({ zones: [{ ...district, addressRules: [{ ...rule, requiresConfirmation: pending }] }] }), revision };
}
function resolve(remoteSelection?: any, deliveryLocationRate = 999999) {
  return resolveRemoteDeliverySelectionRate({ remoteSelection, deliveryLocationRate });
}
beforeEach(() => { vi.clearAllMocks(); state.config = config(); });

describe("V392 reference remote-delivery selection resolver", () => {
  it("loads the config once even for old naked reference pricing", async () => {
    await expect(resolve(undefined, 3210)).resolves.toBe(3210);
    expect(loadRemoteDeliverySettings).toHaveBeenCalledTimes(1);
  });
  it("passes legacy defaults through to the single loader call", async () => {
    const defaults = { "0": ["一般地區"] };
    await resolveRemoteDeliverySelectionRate({ deliveryLocationRate: 0 }, defaults);
    expect(loadRemoteDeliverySettings).toHaveBeenCalledTimes(1);
    expect(loadRemoteDeliverySettings).toHaveBeenCalledWith(defaults);
  });
  it.each([undefined, "legacy"])("empty fine-rule arrays with policy %s preserve naked pricing", async coveragePolicy => {
    state.config = config({ coveragePolicy });
    state.config.zones[0].addressRules = [];
    await expect(resolve(undefined, 1800)).resolves.toBe(1800);
  });
  it.each([undefined, "legacy", "confirmed_only"])("fine rules reject omitted selection under policy %s", async coveragePolicy => {
    state.config = { ...withRules(), coveragePolicy };
    await expect(resolve(undefined, 0)).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("更新至最新版") });
    expect(loadRemoteDeliverySettings).toHaveBeenCalledTimes(1);
  });
  it("confirmed-only policy without fine rules also blocks omitted selection", async () => {
    state.config = config({ coveragePolicy: "confirmed_only" });
    await expect(resolve(undefined, 2000)).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("重新確認") });
  });
  it.each(["manual", "auto"])("stale %s selection is rejected against the loaded revision", async source => {
    await expect(resolve({ source, optionId: "normal", address: "350", expectedRevision: "b".repeat(64) })).rejects.toMatchObject({ code: "CONFLICT", message: expect.stringContaining("已更新") });
    expect(loadRemoteDeliverySettings).toHaveBeenCalledTimes(1);
  });
  it("canonical explicit manual normal remains zero even under confirmed-only policy", async () => {
    state.config = { ...withRules(), coveragePolicy: "confirmed_only" };
    await expect(resolve({ source: "manual", optionId: "normal", expectedRevision: revision })).resolves.toBe(0);
  });
  it.each([0, 1, 999999])("manual exact encoded stable ID ignores client rate %i", async clientRate => {
    const optionId = getRemoteDeliveryOptions(state.config).find(option => option.zoneId === district.id)!.id;
    expect(optionId).toContain("%2F");
    await expect(resolve({ source: "manual", optionId, expectedRevision: revision }, clientRate)).resolves.toBe(2000);
    expect(loadRemoteDeliverySettings).toHaveBeenCalledTimes(1);
  });
  it("same-price zones retain distinct canonical option identities", async () => {
    const options = getRemoteDeliveryOptions(state.config).filter(option => option.fee === 2000);
    expect(new Set(options.map(option => option.id)).size).toBe(2);
    for (const option of options) {
      await expect(resolve({ source: "manual", optionId: option.id, expectedRevision: revision })).resolves.toBe(option.fee);
    }
  });
  it.each(["2000", "竹南鎮", district.id, "normal ", "zone:missing:area:missing"])("manual identity %s cannot substitute a fee, label, zone or near match", async optionId => {
    await expect(resolve({ source: "manual", optionId, expectedRevision: revision })).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("重新選擇") });
  });
  it("pending canonical rule cannot be manually priced", async () => {
    state.config = withRules(true);
    const option = getRemoteDeliveryOptions(state.config).find(item => item.ruleId === rule.id)!;
    await expect(resolve({ source: "manual", optionId: option.id, expectedRevision: revision }, 0)).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("需客服確認") });
  });
  it("confirmed manual rule resolves its current parent zone fee", async () => {
    state.config = withRules();
    const option = getRemoteDeliveryOptions(state.config).find(item => item.ruleId === rule.id)!;
    await expect(resolve({ source: "manual", optionId: option.id, expectedRevision: revision }, 0)).resolves.toBe(2000);
  });
  it("auto re-detects the address and ignores both a bogus option and client fee", async () => {
    state.config = withRules();
    await expect(resolve({ source: "auto", address: "苗栗縣竹南鎮中正路1號", optionId: "normal", expectedRevision: revision }, 0)).resolves.toBe(2000);
    expect(loadRemoteDeliverySettings).toHaveBeenCalledTimes(1);
  });
  it("auto matched legacy normal remains a valid zero reference rate", async () => {
    await expect(resolve({ source: "auto", address: "台北市中正區忠孝西路1號", expectedRevision: revision })).resolves.toBe(0);
  });
  it.each([
    ["unknown text", "unresolved"],
    ["中正區", "ambiguous"],
    ["350台北市中正區", "conflict"],
  ])("auto blocks %s result (%s), never converting its zero into free pricing", async (address, status) => {
    expect(detectRemoteArea(address, state.config).resolutionStatus).toBe(status);
    await expect(resolve({ source: "auto", address, expectedRevision: revision })).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("尚未確認") });
  });
  it("auto pending fine rule is blocked as a config gap", async () => {
    state.config = withRules(true);
    const address = "苗栗縣竹南鎮中正路1號";
    expect(detectRemoteArea(address, state.config)).toMatchObject({ resolutionStatus: "config_gap", requiresConfirmation: true });
    await expect(resolve({ source: "auto", address, expectedRevision: revision })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("auto cannot bypass required address by calling the typed helper directly", async () => {
    await expect(resolve({ source: "auto", address: "   ", expectedRevision: revision })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("missing canonical configuration cannot authorize manual normal", async () => {
    state.config = { version: 2, zones: [], warnings: [{ code: "missing_config", message: "missing" }], revision };
    await expect(resolve({ source: "manual", optionId: "normal", expectedRevision: revision })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("config load errors fail closed with a client-readable reconfirm message", async () => {
    vi.mocked(loadRemoteDeliverySettings).mockRejectedValueOnce(new Error("broken config"));
    await expect(resolve(undefined, 0)).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("聯絡客服") });
  });
});

describe("V392 remoteSelection schema", () => {
  it.each([
    { source: "manual", optionId: "normal", expectedRevision: revision },
    { source: "auto", address: "350", expectedRevision: revision },
  ])("accepts source-specific required data %#", selection => {
    expect(remoteDeliverySelectionSchema.safeParse(selection).success).toBe(true);
  });
  it.each([
    { source: "manual", optionId: "normal" },
    { source: "manual", expectedRevision: revision },
    { source: "auto", expectedRevision: revision },
    { source: "auto", address: "  ", expectedRevision: revision },
    { source: "unknown", address: "350", expectedRevision: revision },
    { source: "manual", optionId: "normal", expectedRevision: "x".repeat(64) },
    { source: "manual", optionId: "normal", expectedRevision: "a".repeat(63) },
    { source: "manual", optionId: "normal", expectedRevision: revision, fee: 0 },
  ])("rejects incomplete, malformed or fee-bearing selection %#", selection => {
    expect(remoteDeliverySelectionSchema.safeParse(selection).success).toBe(false);
  });
});
