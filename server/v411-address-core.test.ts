import { beforeEach, describe, expect, it, vi } from "vitest";
import { TW_ZIPCODE_MAP } from "../shared/remoteAreaData";
import { hasTaiwanDeliveryDetail, normalizeTaiwanAddress, normalizeTaiwanPostalCode, taiwanAddressPostalPrefix } from "../shared/taiwanAddress";
import { detectRemoteArea } from "../shared/remoteAreaDetector";
const state = vi.hoisted(() => ({ config: null as any, failed: false }));
vi.mock("./services/remoteDeliverySettings", () => ({ loadRemoteDeliverySettings: vi.fn(async () => { if (state.failed) throw new Error("OFFLINE_CONFIG_FAILURE"); return state.config; }), REMOTE_SETTING_KEYS: [] }));
import { resolveV402CentralDelivery, v402CentralAddressFields } from "./services/v402CentralDelivery";
import { resolveRemoteDeliverySelectionRate } from "./services/remoteDeliverySelection";
import { z } from "zod";
const revision = "a".repeat(64);
const normal = { id: "normal", label: "一般地區", level: "normal", fee: 0, zipCodes: ["100"], areas: [] };
const district = { id: "synthetic-taitung", label: "台東市", level: "remote_2", fee: 2400, zipCodes: ["950"], areas: ["台東市"] };
const local = { id: "synthetic-road", label: "仁五街範圍", level: "remote_1", fee: 3100, zipCodes: [], areas: [], addressRules: [{ id: "synthetic-road-rule", label: "仁五街範圍", scopeType: "road", county: "臺東縣", district: "臺東市", zipCodes: ["950"], matchTerms: ["仁五街"] }] };
beforeEach(() => { state.failed = false; state.config = { version: 2, revision, warnings: [], coveragePolicy: "confirmed_only", zones: [normal, district] }; });
describe("V411 address canonical input only", () => {
  it.each(["台東市仁五街九百零七號", "臺東市仁五街９０７號", "950 臺東市仁五街九百零七號", "９５０－０１２ 台東市仁五街９０７號", "95001台東市仁五街907號", "950012臺東市仁五街907號"])("uniquely supplements county without mutating source %s", input => {
    const canonical = normalizeTaiwanAddress(input);
    expect(canonical).toContain("台東縣台東市仁五街");
    expect(normalizeTaiwanAddress(canonical)).toBe(canonical);
    expect(hasTaiwanDeliveryDetail(input)).toBe(true);
    expect({ address: input }.address).toBe(input);
  });
  it("derives every unique county-city from existing postal mapping rather than a stem list", () => {
    const names = new Set(Object.values(TW_ZIPCODE_MAP).map(a => a.city));
    for (const { city, district } of Object.values(TW_ZIPCODE_MAP).filter(a => a.city.endsWith("縣") && a.district.endsWith("市") && !names.has(a.district))) {
      const owners = new Set(Object.values(TW_ZIPCODE_MAP).filter(a => a.district === district).map(a => a.city));
      if (owners.size !== 1) continue;
      expect(normalizeTaiwanAddress(`${district}九百零七號`)).toBe(`${city}${district}九百零七號`);
      expect(hasTaiwanDeliveryDetail(`${district}九百零七號`)).toBe(true);
    }
  });
  it.each(["新竹市東區合成路907號", "嘉義市西區合成路907號", "新竹縣竹北市合成路907號", "台東縣台東市仁五街907號", "屏東縣台東市仁五街907號"])("never overwrites explicitly given top-level city/county %s", input => expect(normalizeTaiwanAddress(input)).toBe(input));
  it.each(["東區合成路907號", "中正區合成路907號", "屏東縣台東市仁五街907號", "台東市台北市中正區907號", "100台東市仁五街907號", "台東市仁五街", "台東市路907號"])("ambiguous/conflicting/incomplete grammar never passes complete-address guard %s", input => expect(hasTaiwanDeliveryDetail(input)).toBe(false));
  it.each(["９５０", "９５００１", "９５００１２", "９５０－０１", "９５０－０１２", "950 012"])("retains 3/5/6 postal and presentation compatibility %s", postal => {
    expect(normalizeTaiwanPostalCode(postal)).toMatch(/^950(?:01|012)?$/);
    expect(taiwanAddressPostalPrefix(`${postal} 臺東市仁五街九百零七號`)).toBe(normalizeTaiwanPostalCode(postal));
  });
});
describe("V411 true remote resolver canonical/rule parity", () => {
  it("abbreviated and explicit county produce identical paid geography including configured district label", () => {
    const short = detectRemoteArea("臺東市仁五街九百零七號", state.config);
    const full = detectRemoteArea("臺東縣臺東市仁五街九百零七號", state.config);
    expect(short).toEqual(full);
    expect(short).toMatchObject({ fee: 2400, isRemote: true, matchedCity: "台東縣", matchedDistrict: "台東市", resolutionStatus: "matched", requiresConfirmation: false });
  });
  it("road rule keeps district name unaugmented and overrides broad scope identically", () => {
    state.config.zones.push(local);
    const result = detectRemoteArea("９５０－０１２ 臺東市仁五街９０７號", state.config);
    expect(result).toEqual(detectRemoteArea("９５０－０１２ 臺東縣臺東市仁五街９０７號", state.config));
    expect(result).toMatchObject({ fee: 3100, matchedRuleId: "synthetic-road-rule", requiresConfirmation: false });
  });
  it.each(["東區合成路907號", "中正區合成路907號"])("ambiguous remains pending %s", input => expect(detectRemoteArea(input, state.config)).toMatchObject({ requiresConfirmation: true, resolutionStatus: "ambiguous" }));
  it.each(["屏東縣台東市仁五街907號", "100台東市仁五街907號", "950 100 台東市仁五街907號", "台東市台北市中正區907號"])("contradiction stays conflict %s", input => expect(detectRemoteArea(input, state.config)).toMatchObject({ requiresConfirmation: true, resolutionStatus: "conflict" }));
});
describe("V411 central preview resolver binding, CAS and downgrade protection", () => {
  it.each(["auto", "manual"] as const)("current %s selection binds equivalent abbreviated/explicit county and keeps source", async source => {
    const input = { shippingAddress: "臺東市仁五街９０７號", expectedRemoteRevision: revision, remoteSelection: { source, address: "台東縣台東市仁五街907號", optionId: "zone:synthetic-taitung:area:台東市", expectedRevision: revision } };
    // For manual use the real generated option ID, not a fabricated client fee.
    const options = (await resolveV402CentralDelivery({ shippingAddress: input.shippingAddress })).manualOptions;
    input.remoteSelection.optionId = options.find(option => option.fee === 2400)!.id;
    const parsed = z.object(v402CentralAddressFields).parse(input);
    expect(parsed.shippingAddress).toBe(input.shippingAddress);
    expect(await resolveV402CentralDelivery(parsed)).toMatchObject({ deliveryLocationRate: 2400, source, requiresConfirmation: false });
    expect(input.shippingAddress).toBe("臺東市仁五街９０７號");
  });
  it("true reference quote rate and central preview use the same augmented rule geography", async () => {
    state.config.zones.push(local);
    const address = "臺東市仁五街九百零七號";
    const remoteSelection = { source: "auto" as const, address, expectedRevision: revision };
    const central = await resolveV402CentralDelivery({ shippingAddress: address, remoteSelection });
    expect(central.deliveryLocationRate).toBe(3100);
    expect(await resolveRemoteDeliverySelectionRate({ deliveryLocationRate: 0, remoteSelection })).toBe(central.deliveryLocationRate);
  });
  it.each(["auto", "manual"] as const)("a real changed address invalidates %s binding", async source => {
    await expect(resolveV402CentralDelivery({ shippingAddress: "台東市仁五街908號", remoteSelection: { source, address: "台東縣台東市仁五街907號", optionId: "normal", expectedRevision: revision } })).rejects.toMatchObject({ code: "BAD_REQUEST", message: "請依目前收件地址重新確認派送地區。" });
  });
  it.each(["台東市仁五街907號", "100台東市仁五街907號", "屏東縣台東市仁五街907號", "東區合成路907號"])("manual general cannot hide remote/conflicting/ambiguous %s", async address => {
    const remoteSelection = { source: "manual" as const, address, optionId: "normal", expectedRevision: revision };
    await expect(resolveV402CentralDelivery({ shippingAddress: address, remoteSelection })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(resolveRemoteDeliverySelectionRate({ deliveryLocationRate: 0, remoteSelection })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("pending local rule cannot become free via normal/manual or auto", async () => {
    state.config.zones.push({ ...local, addressRules: [{ ...local.addressRules[0], requiresConfirmation: true }] });
    const shippingAddress = "台東市仁五街907號";
    expect(detectRemoteArea(shippingAddress, state.config)).toMatchObject({ requiresConfirmation: true, resolutionStatus: "config_gap" });
    for (const source of ["auto", "manual"] as const) await expect(resolveV402CentralDelivery({ shippingAddress, remoteSelection: { source, address: shippingAddress, optionId: "normal", expectedRevision: revision } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("supplemented county never bypasses current revision or offline configuration guard", async () => {
    const shippingAddress = "台東市仁五街907號";
    await expect(resolveV402CentralDelivery({ shippingAddress, expectedRemoteRevision: "b".repeat(64) })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(resolveV402CentralDelivery({ shippingAddress, expectedRemoteRevision: revision, remoteSelection: { source: "auto", address: shippingAddress, expectedRevision: "b".repeat(64) } })).rejects.toMatchObject({ code: "CONFLICT" });
    state.failed = true;
    await expect(resolveV402CentralDelivery({ shippingAddress })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});
