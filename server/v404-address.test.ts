import { beforeEach, describe, expect, it, vi } from "vitest";
import { TW_ZIPCODE_MAP } from "../shared/remoteAreaData";
import { hasTaiwanDeliveryDetail, normalizeTaiwanPostalCode, taiwanAddressPostalPrefix } from "../shared/taiwanAddress";
import { detectByZipCode, detectRemoteArea } from "../shared/remoteAreaDetector";
import { recipientSchema } from "../shared/mall";
const state = vi.hoisted(() => ({ config: null as any, failed: false }));
vi.mock("./services/remoteDeliverySettings", () => ({ loadRemoteDeliverySettings: vi.fn(async () => { if (state.failed) throw new Error("OFFLINE_FAILURE"); return state.config; }), REMOTE_SETTING_KEYS: [] }));
import { resolveV402CentralDelivery } from "./services/v402CentralDelivery";
import { resolveRemoteDeliverySelectionRate } from "./services/remoteDeliverySelection";
const revision = "a".repeat(64);
const normal = { id: "normal", label: "一般地區", level: "normal" as const, fee: 0, areas: [], zipCodes: ["100"] };
const remote = { id: "water", label: "水里鄉", level: "remote_1" as const, fee: 1800, areas: ["水里鄉"], zipCodes: ["553"] };
const local = (extra: any = {}) => ({ id: "local", label: "局部範圍", level: "remote_1" as const, fee: 2400, zipCodes: [], areas: [], addressRules: [{ id: "village", label: "湖田里", scopeType: "village", county: "台北市", district: "北投區", zipCodes: ["112"], matchTerms: ["湖田里"], ...extra }] });
const complete = ["３０００９１新竹市東區光復路二段一百零一號", "５５３０１２南投縣水里鄉民權巷十二之三號二樓", "３００－０９１ 新竹市東區光復路二段一百零二號七樓", "100-01 臺北市中正區一號之二三樓", "100 001 台北市中正區12之3號", "553 南投縣水里鄉十二之三號二樓", "嘉義市西區民生南路一號", "臺中市中區自由路一百號", "新竹縣竹北市中華路十二號"];
beforeEach(() => { state.failed = false; state.config = { version: 2, revision, warnings: [], coveragePolicy: "confirmed_only", zones: [normal, remote, local()] }; });
describe("V404 full-address grammar and exact source preservation", () => {
  it.each(complete)("full input is accepted without rewriting %s", async address => {
    expect(hasTaiwanDeliveryDetail(address)).toBe(true);
    expect(recipientSchema.parse({ name: "收件人", phone: "0900000000", address }).address).toBe(address);
    const result = await resolveV402CentralDelivery({ shippingAddress: address, expectedRemoteRevision: revision });
    expect(result.deliveryLocationRate).toBe(address.includes("水里鄉") ? 1800 : 0);
  });
  it("all existing administrative areas accept actual Chinese house numbers without mandatory villages/roads", () => {
    for (const { city, district } of Object.values(TW_ZIPCODE_MAP)) expect(hasTaiwanDeliveryDetail(`${city}${district}十二之三號二樓`), `${city}${district}`).toBe(true);
  });
  it.each(["臺北市中正區", "100", "臺北市中正區重慶南路", "臺北市中正區五樓", "台北市不存在區中山路1號", "台北市中山路1號"])("incomplete or unidentifiable input never becomes a quote %s", async shippingAddress => {
    expect(hasTaiwanDeliveryDetail(shippingAddress)).toBe(false);
    await expect(resolveV402CentralDelivery({ shippingAddress })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it.each(["１００", "１０００１", "１００００１", "１００－０１", "１００－００１", "100 001"])("postal variants are presentation only %s", postal => {
    expect(normalizeTaiwanPostalCode(postal)).toMatch(/^100(?:01|001)?$/);
    expect(taiwanAddressPostalPrefix(`${postal} 臺北市中正區一號`)).toBe(normalizeTaiwanPostalCode(postal));
    expect(detectByZipCode(postal, state.config)).toMatchObject({ fee: 0, resolutionStatus: "matched" });
  });
});
describe("V404 explicit exceptions rather than a normal-area whitelist", () => {
  it.each([undefined, "legacy", "confirmed_only"])("unlisted complete regions are normal under %s", coveragePolicy => {
    for (const address of ["新竹市東區光復路二段一百零一號", "台北市北投區中央路十二號", "台中市和平區中正路十二號"]) expect(detectRemoteArea(address, { ...state.config, coveragePolicy })).toMatchObject({ isRemote: false, fee: 0, resolutionStatus: "matched", requiresConfirmation: false });
  });
  it("a village exception does not require any other address to invent a village", () => {
    expect(detectRemoteArea("台北市北投區中央路十二號", state.config)).toMatchObject({ isRemote: false, fee: 0, resolutionStatus: "matched" });
    expect(detectRemoteArea("台北市北投區湖田里十二號", state.config)).toMatchObject({ isRemote: true, fee: 2400, matchedRuleId: "village" });
  });
  it("a configured 梨山 name does not block unrelated complete 和平 addresses", () => {
    state.config.zones = [normal, { id: "lishan", label: "梨山", areas: ["梨山"], zipCodes: [], level: "remote_1", fee: 3000 }];
    expect(detectRemoteArea("台中市和平區中正路十二號", state.config)).toMatchObject({ isRemote: false, fee: 0, resolutionStatus: "matched" });
    expect(detectRemoteArea("台中市和平區梨山十二號", state.config)).toMatchObject({ requiresConfirmation: true, resolutionStatus: "config_gap" });
    expect(detectByZipCode("424", state.config).requiresConfirmation).toBe(true);
  });
  it("an existing 香山-only coarse ZIP cannot cover 東/北區 or hide 香山 pending scope", () => {
    state.config.zones = [normal, { id: "hs", label: "香山區", areas: ["香山區"], zipCodes: ["300"], level: "remote_1", fee: 2500 }];
    for (const district of ["東區", "北區"]) expect(detectRemoteArea(`３００－０９１ 新竹市${district}中山路十二號`, state.config)).toMatchObject({ isRemote: false, fee: 0, resolutionStatus: "matched" });
    expect(detectRemoteArea("新竹市香山區中山路十二號", state.config).requiresConfirmation).toBe(true);
  });
});
describe("V404 exact remote/pending matching may never be downgraded", () => {
  it.each(["南投縣水里鄉十二號", "台北市北投區湖田里十二號"])("manual normal cannot override exact remote %s", async shippingAddress => {
    await expect(resolveV402CentralDelivery({ shippingAddress, remoteSelection: { source: "manual", optionId: "normal", address: shippingAddress, expectedRevision: revision } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(resolveRemoteDeliverySelectionRate({ deliveryLocationRate: 0, remoteSelection: { source: "manual", optionId: "normal", address: shippingAddress, expectedRevision: revision } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("pending literal scopes remain pending even with manual normal", async () => {
    state.config.zones = [normal, local({ requiresConfirmation: true })];
    const shippingAddress = "台北市北投區湖田里十二號";
    expect(detectRemoteArea(shippingAddress, state.config).requiresConfirmation).toBe(true);
    await expect(resolveV402CentralDelivery({ shippingAddress, remoteSelection: { source: "manual", optionId: "normal", address: shippingAddress, expectedRevision: revision } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(resolveRemoteDeliverySelectionRate({ deliveryLocationRate: 0, remoteSelection: { source: "manual", optionId: "normal", address: shippingAddress, expectedRevision: revision } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("failed settings, stale revision and changed address never become a zero quote", async () => {
    const shippingAddress = complete[0];
    state.failed = true;
    await expect(resolveV402CentralDelivery({ shippingAddress })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    state.failed = false;
    await expect(resolveV402CentralDelivery({ shippingAddress, expectedRemoteRevision: "b".repeat(64) })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(resolveV402CentralDelivery({ shippingAddress, remoteSelection: { source: "manual", optionId: "normal", address: complete[2], expectedRevision: revision } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    for (const config of [{ zones: [] }, { zones: [normal], warnings: [{ code: "missing_config" }] }, { zones: [{ ...normal, fee: NaN }] }]) expect(detectRemoteArea(shippingAddress, config as any).requiresConfirmation).toBe(true);
  });
});
