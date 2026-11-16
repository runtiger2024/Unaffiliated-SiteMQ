import { beforeEach, describe, expect, it, vi } from "vitest";
import { getRemoteDeliveryOptions, validateRemoteDeliveryConfig } from "../shared/remoteDeliveryConfig";
import { CUSTOMER_DELIVERY_RELOAD_MESSAGE, CUSTOMER_DELIVERY_UNAVAILABLE_MESSAGE } from "../shared/remoteDeliveryCustomerCopy";

const state = vi.hoisted(() => ({ config: undefined as any }));
vi.mock("./services/remoteDeliverySettings", () => ({ loadRemoteDeliverySettings: vi.fn(async () => state.config) }));
import { loadRemoteDeliverySettings } from "./services/remoteDeliverySettings";
import { remoteDeliverySelectionSchema, resolveRemoteDeliverySelectionRate } from "./services/remoteDeliverySelection";
const revision = "a".repeat(64);
const originalLabel = "每方NT$2,000起（依四張圖表）";
beforeEach(() => {
  vi.clearAllMocks();
  state.config = {
    ...validateRemoteDeliveryConfig({ coveragePolicy: "confirmed_only", zones: [{ id: "chart-2000", label: originalLabel, level: "remote_1", fee: 2000, zipCodes: ["252"], areas: ["新北市三芝區"] }] }),
    revision,
  };
});
async function rejected(input: Parameters<typeof resolveRemoteDeliverySelectionRate>[0]) {
  try { await resolveRemoteDeliverySelectionRate(input); throw new Error("Expected a rejected quote"); }
  catch (error) {
    const result = error as { code?: string; message: string };
    expect(result.code).toBeDefined();
    expect(result.message).not.toMatch(/四張|圖表|設定版本|版本鎖|confirmed_only|config_gap|canonical|revision|V392/i);
    return result;
  }
}
describe("V393 customer-safe remote quote errors retain pricing guards", () => {
  it("rejects missing selection with an App action, not rollout diagnostics", async () => {
    expect(await rejected({ deliveryLocationRate: 0 })).toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("重新確認派送地區") });
  });
  it("rejects stale revision with only customer rate-refresh copy", async () => {
    expect(await rejected({ deliveryLocationRate: 0, remoteSelection: { source: "manual", optionId: "normal", expectedRevision: "b".repeat(64) } })).toMatchObject({ code: "CONFLICT", message: CUSTOMER_DELIVERY_RELOAD_MESSAGE });
  });
  it("does not echo loader diagnostics to customers", async () => {
    vi.mocked(loadRemoteDeliverySettings).mockRejectedValueOnce(new Error("V392 canonical config failed: source charts"));
    expect(await rejected({ deliveryLocationRate: 0 })).toMatchObject({ code: "BAD_REQUEST", message: CUSTOMER_DELIVERY_UNAVAILABLE_MESSAGE });
  });
  it("preserves exact current option ID, original fee, and internal source data", async () => {
    const before = JSON.stringify(state.config);
    const option = getRemoteDeliveryOptions(state.config).find((item) => item.zoneId === "chart-2000")!;
    await expect(resolveRemoteDeliverySelectionRate({ deliveryLocationRate: 0, remoteSelection: { source: "manual", optionId: option.id, expectedRevision: revision } })).resolves.toBe(2000);
    expect(state.config.zones[0].label).toBe(originalLabel);
    expect(JSON.stringify(state.config)).toBe(before);
  });
  it("still rejects malformed revision without exposing implementation names", () => {
    const parsed = remoteDeliverySelectionSchema.safeParse({ source: "manual", optionId: "normal", expectedRevision: "bad" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues[0].message).toBe(CUSTOMER_DELIVERY_RELOAD_MESSAGE);
  });
});
