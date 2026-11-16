import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ expiry: vi.fn(), setting: vi.fn() }));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => ({ getSettingByKey: mocks.setting, upsertSetting: vi.fn(), listAllShipments: vi.fn(), getUserById: vi.fn(), createActivityLog: vi.fn() }));
vi.mock("/home/ubuntu/piggy-code-review/server/linePush.ts", () => ({ sendLinePush: vi.fn() }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/mallReturns.ts", () => ({ expireMallOrders: mocks.expiry }));
import { runScheduledMaintenance } from "./scheduler";

describe("V394 existing scheduled maintenance mall expiry", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.setting.mockResolvedValue(null); mocks.expiry.mockResolvedValue({ expired: 2 }); });
  it("runs bounded expiry even when daily reminder is disabled", async () => {
    const result = await runScheduledMaintenance(new Date("2026-11-16T01:00:00Z"));
    expect(mocks.expiry).toHaveBeenCalledWith(100);
    expect(result.mallExpiry).toEqual({ expired: 2 });
    expect(result.overdueReminders.ran).toBe(false);
  });
  it("runs expiry on every callback rather than once a day", async () => {
    await runScheduledMaintenance(); await runScheduledMaintenance();
    expect(mocks.expiry).toHaveBeenCalledTimes(2);
  });
  it("propagates failure so external callback can retry, not report false success", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.expiry.mockRejectedValue(new Error("isolated transient failure"));
    await expect(runScheduledMaintenance()).rejects.toThrow("isolated transient failure");
    log.mockRestore();
  });
});
