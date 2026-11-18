import { describe, expect, it, vi } from "vitest";
import { detectRemoteArea } from "../shared/remoteAreaDetector";
const revision = "a".repeat(64);
const config = { version: 2 as const, revision, warnings: [], zones: [{ id: "normal", label: "一般地區", level: "normal" as const, fee: 0, areas: [], zipCodes: ["100", "600"] }, { id: "remote", label: "水里鄉", level: "remote_1" as const, fee: 1800, areas: ["水里鄉"], zipCodes: ["553"] }] };
vi.mock("./services/remoteDeliverySettings", () => ({ loadRemoteDeliverySettings: vi.fn(async () => config), REMOTE_SETTING_KEYS: [] }));
import { resolveV402CentralDelivery } from "./services/v402CentralDelivery";
describe("V403-02 Taiwan full-address regressions", () => {
  it.each(["１００ 臺北市中正區重慶南路１段１２３巷４弄５之１號６樓", "臺北市，中正區重慶南路一段12號", "嘉義市西區民生南路１２３號", "嘉義市東區公園路一號", "南投縣水里鄉新城村民權巷１２之３號"]) ("合法完整地址可解析與取得 server 費率：%s", async shippingAddress => {
    expect(detectRemoteArea(shippingAddress, config)).toMatchObject({ resolutionStatus: "matched", requiresConfirmation: false });
    expect(await resolveV402CentralDelivery({ shippingAddress, expectedRemoteRevision: revision })).toMatchObject({ requiresConfirmation: false, source: "auto" });
  });
  it.each(["臺北市中正區", "臺北市中正區重慶南路", "１００", "臺北市中正區5樓"]) ("建立集運地址不完整不得藉地區命中變成報價：%s", async shippingAddress => {
    await expect(resolveV402CentralDelivery({ shippingAddress })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("手選 canonical option 可通過但不能沿用另一地址的確認", async () => {
    const shippingAddress = "臺北市中正區重慶南路1號";
    expect(await resolveV402CentralDelivery({ shippingAddress, remoteSelection: { source: "manual", optionId: "normal", address: shippingAddress, expectedRevision: revision } })).toMatchObject({ source: "manual", deliveryLocationRate: 0 });
    await expect(resolveV402CentralDelivery({ shippingAddress: "臺北市中正區重慶南路2號", remoteSelection: { source: "manual", optionId: "normal", address: shippingAddress, expectedRevision: revision } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("舊版本、待客服與矛盾地址仍不接受", async () => {
    await expect(resolveV402CentralDelivery({ shippingAddress: "100基隆市仁愛區仁一路1號" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(resolveV402CentralDelivery({ shippingAddress: "臺北市中正區重慶南路1號", expectedRemoteRevision: "b".repeat(64) })).rejects.toMatchObject({ code: "CONFLICT" });
  });
});
