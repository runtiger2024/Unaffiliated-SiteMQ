import { describe, expect, it } from "vitest";
import { detectByZipCode, detectRemoteArea, type RemoteAreaConfig } from "../shared/remoteAreaDetector";
import { isRemoteResultUsable, validateRemoteDeliveryConfig, type RemoteDeliveryAddressRule } from "../shared/remoteDeliveryConfig";
import { resolveDeliveryDecision, publicRemoteOptions } from "../client/src/lib/remoteDeliveryUi";

// Entirely synthetic selectors and fees. No DB, saved configuration or provider calls.
const paid = { id: "synthetic-paid", label: "竹南鎮", level: "remote_1" as const, fee: 137, zipCodes: ["350"], areas: ["竹南鎮"] };
const config = validateRemoteDeliveryConfig({ zones: [paid] });
const rule = (scopeType: "road" | "village", term: string): RemoteDeliveryAddressRule => ({ id: `synthetic-${scopeType}`, label: term, scopeType, county: "台北市", district: "北投區", zipCodes: ["112"], matchTerms: [term] });
const local = (scopeType: "road" | "village", term: string) => validateRemoteDeliveryConfig({ zones: [paid, { id: "synthetic-local", label: "局部測試", level: "remote_2", fee: 271, zipCodes: [], areas: [], addressRules: [rule(scopeType, term)] }] });
const pending = (value: ReturnType<typeof detectRemoteArea>) => {
  expect(value.requiresConfirmation).toBe(true);
  expect(value.resolutionStatus).not.toBe("matched");
  expect(isRemoteResultUsable(value)).toBe(false);
  expect(resolveDeliveryDecision(publicRemoteOptions(config), null, value).status).toBe("unknown");
};

describe("14:48 followup synthetic remote exceptions and safety boundaries", () => {
  it.each([undefined, "legacy", "confirmed_only"] as const)("valid unlisted full address is general under %s compatibility policy", coveragePolicy => {
    const value = detectRemoteArea("台北市中正區中山路1號", { ...config, coveragePolicy });
    expect(value).toMatchObject({ isRemote: false, level: "normal", fee: 0, label: "一般地區", resolutionStatus: "matched", requiresConfirmation: false });
    expect(resolveDeliveryDecision(publicRemoteOptions(config), null, value)).toMatchObject({ status: "ready", source: "automatic", fee: 0 });
  });
  it("does not require a general ZIP whitelist", () => expect(detectByZipCode("100", config)).toMatchObject({ fee: 0, resolutionStatus: "matched" }));
  it("bare coarse city also stays pending with an explicit zero group, while positive city ownership survives", () => {
    pending(detectRemoteArea("嘉義市", { zones: [{ ...paid, id: "normal", label: "一般地區", level: "normal", fee: 0, zipCodes: ["600"] }] }));
    expect(detectRemoteArea("嘉義市", { zones: [{ ...paid, zipCodes: ["600"] }] })).toMatchObject({ isRemote: true, fee: 137, resolutionStatus: "matched" });
  });
  it.each(["台南市東區崇道路100號", "台東市仁五街231號", "臺東縣臺東市文化里中山路276號"])("specified valid unlisted address remains general: %s", address => {
    expect(detectRemoteArea(address, config)).toMatchObject({ isRemote: false, fee: 0, resolutionStatus: "matched", requiresConfirmation: false });
  });
  it.each([
    ["台東市仁五街231號", "950"],
    ["臺東縣臺東市文化里中山路276號", "950"],
    ["花蓮縣壽豐鄉中山路100號", "974"],
    ["澎湖縣馬公市中正路100號", "880"],
    ["臺東縣蘭嶼鄉椰油村100號", "952"],
  ])("specified remote address retains its positive synthetic ZIP ownership: %s", (address, zip) => {
    const c = { zones: [{ ...paid, id: `synthetic-${zip}`, label: "合成已確認範圍", areas: ["合成已確認範圍"], zipCodes: [zip], level: ["880", "952"].includes(zip) ? "island" as const : "remote_2" as const, fee: 271 }] };
    expect(detectRemoteArea(address, c)).toMatchObject({ isRemote: true, fee: 271, resolutionStatus: "matched", requiresConfirmation: false, matchedZipCode: zip });
  });
  it.each(["", "台北市", "新竹市", "嘉義市", "不存在縣不存在區", "台北市竹南鎮中山路1號", "350台北市中正區中山路1號", "112 111", "99999台北市中正區中山路1號"])("incomplete/conflicting address is not a confirmed normal quote: %s", address => pending(detectRemoteArea(address, config)));
  it("known positive remote ownership is never downgraded", () => expect(detectRemoteArea("苗栗縣竹南鎮中山路1號", config)).toMatchObject({ fee: 137, isRemote: true, resolutionStatus: "matched", matchedZoneId: paid.id }));
  it.each([["road", "中山路", "台北市北投區中山路1號"], ["village", "測試里", "台北市北投區測試里和平路1號"]] as const)("retains positive local %s rules", (kind, term, address) => expect(detectRemoteArea(address, local(kind, term))).toMatchObject({ fee: 271, isRemote: true, resolutionStatus: "matched", matchedRuleId: `synthetic-${kind}` }));
  it("valid detailed nonmatching road is general, bare local district stays pending", () => {
    const c = local("road", "中山路");
    expect(detectRemoteArea("台北市北投區和平路1號", c)).toMatchObject({ fee: 0, resolutionStatus: "matched" });
    pending(detectRemoteArea("台北市北投區", c));
  });
  it("bare district does not exclude a village exception", () => pending(detectRemoteArea("台北市北投區", local("village", "測試里"))));
  it.each([
    null,
    { zones: [] },
    { ...config, warnings: [{ code: "missing_config", message: "synthetic not loaded" }] },
    { zones: [{ ...paid, fee: Number.NaN }] },
    { zones: [{ ...paid, level: "invalid" }] },
    { zones: [{ ...paid, id: "" }] },
    { zones: [{ ...paid, label: "" }] },
    { zones: [{ ...paid, zipCodes: ["999"] }] },
    { zones: [{ ...paid, zipCodes: [350] }] },
    { zones: [{ ...paid, areas: [123] }] },
    { zones: [null] },
    { zones: [paid, { ...paid }] },
    { ...config, coveragePolicy: "invalid" },
    { zones: [{ ...paid, addressRules: [rule("road", "中山路"), rule("road", "中山路")] }] },
  ])("invalid/missing configuration must fail closed without throwing: %j", value => {
    const resolved = detectRemoteArea("台北市中正區中山路1號", value as RemoteAreaConfig);
    pending(resolved);
    expect(resolved.resolutionStatus).toBe("config_gap");
  });
  it("remote conflict remains pending", () => pending(detectByZipCode("350", { zones: [paid, { ...paid, id: "synthetic-other", fee: 271 }] })));
  it("pending local rule is not transformed into general", () => {
    const c = local("road", "中山路"); c.zones[1].addressRules![0].requiresConfirmation = true;
    pending(detectRemoteArea("台北市北投區中山路1號", c));
  });
  it("does not mutate configuration or substitute any synthetic price", () => {
    const before = JSON.stringify(config); detectRemoteArea("台北市中正區中山路1號", config); expect(JSON.stringify(config)).toBe(before);
  });
});
