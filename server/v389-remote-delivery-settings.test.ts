import { beforeEach, describe, expect, it, vi } from "vitest";
import { systemSettings, activityLogs } from "../drizzle/schema";

const state = vi.hoisted(() => ({ rows: [] as any[], logs: [] as any[], permissions: [] as string[], failOnInsert: 0, inserts: 0, selects: 0, locks: 0 }));
vi.mock("./db", () => {
  let queue: Promise<unknown> = Promise.resolve();
  function read(dbRows: any[]) {
    return { select: () => ({ from: () => ({ where: () => { state.selects += 1; return Promise.resolve(structuredClone(dbRows)); } }) }) };
  }
  return {
    getDb: vi.fn(async () => read(state.rows)),
    getSettingByKey: vi.fn(async () => null),
    getUserPermissions: vi.fn(async () => state.permissions),
    upsertSetting: vi.fn(), createQuote: vi.fn(), getQuoteById: vi.fn(),
    withTransaction: vi.fn((callback: (tx: any) => Promise<unknown>) => {
      const run = queue.then(async () => {
        const rows = structuredClone(state.rows);
        const logs = structuredClone(state.logs);
        const write = (table: unknown, data: any) => {
          state.inserts += 1;
          if (state.failOnInsert === state.inserts) throw new Error("Simulated persistence failure");
          if (table === systemSettings) {
            const index = rows.findIndex((row: any) => row.key === data.key);
            if (index >= 0) rows[index] = structuredClone(data); else rows.push(structuredClone(data));
          } else if (table === activityLogs) logs.push(structuredClone(data));
          else throw new Error("Unexpected table");
        };
        const tx = {
          ...read(rows),
          execute: vi.fn(async () => { state.locks += 1; }),
          insert: (table: unknown) => ({ values: (data: unknown) => table === systemSettings
            ? { onConflictDoUpdate: async () => write(table, data) }
            : Promise.resolve().then(() => write(table, data)) }),
        };
        const result = await callback(tx);
        state.rows = rows;
        state.logs = logs;
        return result;
      });
      queue = run.catch(() => undefined);
      return run;
    }),
  };
});

import { router } from "./_core/trpc";
import { calculatorRouter } from "./routers/calculator";
import { assertUnifiedRemoteSettingsWrite, loadRemoteDeliverySettings, remoteConfigFromRows, remoteSettingsRevision, saveRemoteDeliverySettings } from "./services/remoteDeliverySettings";

const rootRouter = router({ calculator: calculatorRouter });
const zone = (extra: Record<string, unknown> = {}) => ({ id: "remote_2000", label: "竹南鎮", level: "remote_1" as const, fee: 2000, zipCodes: ["350"], areas: ["竹南鎮"], ...extra });
function caller(role: string | null = "admin") {
  return rootRouter.createCaller({ user: role ? { id: 17, role, email: "audit@example.test" } : null } as any).calculator;
}
beforeEach(() => {
  state.rows = [
    { key: "remote_area_zipcodes", value: { zones: [zone(), zone({ id: "hualien", label: "花蓮全區", fee: 4500, zipCodes: [], areas: ["花蓮全區"] })] } },
    { key: "remote_areas", value: { "2000": ["竹南鎮"], "4500": ["花蓮全區"] } },
  ];
  state.logs = []; state.permissions = []; state.failOnInsert = 0; state.inserts = 0; state.selects = 0; state.locks = 0;
});

describe("V389 統一偏遠設定 API 與交易", () => {
  it("以同一 SELECT 讀取地名及郵碼，保留空郵碼收費群組", async () => {
    const config = await loadRemoteDeliverySettings();
    expect(state.selects).toBe(1);
    expect(config.zones.find(item => item.id === "remote_2000")?.areas).toContain("竹南鎮");
    expect(config.zones.find(item => item.id === "hualien")).toMatchObject({ fee: 4500, zipCodes: [], areas: ["花蓮全區"] });
    expect(config.revision).toMatch(/^[a-f0-9]{64}$/);
  });
  it("config、地區查詢與竹南簡稱判別讀取同一資料源", async () => {
    const publicApi = caller(null);
    const full = await publicApi.config();
    const remote = await publicApi.getRemoteAreaConfig();
    expect(full.remoteDeliveryConfig).toEqual(remote);
    expect(full.remoteAreas["4500"]).toContain("花蓮全區");
    expect(full.remoteDeliveryDisclaimer).toBe("偏遠地區派送費僅供參考，實際費用依客服提供為準");
    expect(await publicApi.detectRemoteArea({ address: "竹南" })).toMatchObject({ fee: 2000, requiresConfirmation: false });
  });
  it("沒有設定才使用 fallback，不用預設取代已存在的空郵碼地區", () => {
    const onlyLegacy = remoteConfigFromRows([{ key: "remote_areas", value: { "4500": ["花蓮全區"] } }]);
    expect(onlyLegacy.zones.some(item => item.fee === 4500 && item.areas.includes("花蓮全區"))).toBe(true);
    expect(onlyLegacy.zones.some(item => item.zipCodes.includes("350"))).toBe(false);
  });
  it("損壞設定不能被一般地區預設靜默取代", () => {
    expect(() => remoteConfigFromRows([{ key: "remote_area_zipcodes", value: "{broken" }])).toThrow();
  });
  it("兩份設定及活動日誌在同一交易成功保存，同價不同群組不覆蓋", async () => {
    const before = remoteSettingsRevision(state.rows);
    const result = await caller().updateRemoteAreaConfig({ zones: [zone(), zone({ id: "other", label: "三芝區", areas: ["三芝區"], zipCodes: ["252"] })], expectedRevision: before });
    expect(result.success).toBe(true);
    expect(state.rows.find(item => item.key === "remote_areas")?.value["2000"]).toEqual(expect.arrayContaining(["竹南鎮", "三芝區"]));
    expect(state.rows.find(item => item.key === "remote_area_zipcodes")?.value.zones.map((item: any) => item.id)).toEqual(["remote_2000", "other"]);
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0]).toMatchObject({ action: "UPDATE_REMOTE_DELIVERY_SETTINGS", userId: 17 });
    expect(state.locks).toBe(1);
    expect(result.revision).toBe(remoteSettingsRevision(state.rows));
  });
  it.each([2, 3])("第 %i 次寫入失敗時兩份設定與稽核全部回滾", async failOnInsert => {
    const initial = structuredClone(state.rows);
    state.failOnInsert = failOnInsert;
    await expect(saveRemoteDeliverySettings({ zones: [zone({ fee: 2300 })] }, { id: 17 })).rejects.toThrow("Simulated persistence failure");
    expect(state.rows).toEqual(initial);
    expect(state.logs).toHaveLength(0);
  });
  it("舊版本編輯者不能覆蓋較新的收費設定", async () => {
    const oldRevision = remoteSettingsRevision(state.rows);
    await saveRemoteDeliverySettings({ zones: [zone({ fee: 2100 })], expectedRevision: oldRevision }, { id: 17 });
    await expect(saveRemoteDeliverySettings({ zones: [zone({ fee: 2200 })], expectedRevision: oldRevision }, { id: 18 })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(state.rows.find(item => item.key === "remote_area_zipcodes")?.value.zones[0].fee).toBe(2100);
    expect(state.logs).toHaveLength(1);
  });
  it("同一版本的兩個並行保存只有第一個能提交", async () => {
    const revision = remoteSettingsRevision(state.rows);
    const result = await Promise.allSettled([
      saveRemoteDeliverySettings({ zones: [zone({ fee: 2100 })], expectedRevision: revision }, { id: 17 }),
      saveRemoteDeliverySettings({ zones: [zone({ fee: 2400 })], expectedRevision: revision }, { id: 18 }),
    ]);
    expect(result.map(item => item.status)).toEqual(["fulfilled", "rejected"]);
    expect(state.logs).toHaveLength(1);
  });
  it.each([null, "user", "warehouse"])("未授權身分 %s 不可保存偏遠設定", async role => {
    await expect(caller(role).updateRemoteAreaConfig({ zones: [zone()] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(state.inserts).toBe(0);
  });
  it("既有 settings 管理職務能使用統一入口但不需要全域管理員權限", async () => {
    state.permissions = ["settings"];
    await expect(caller("user").updateRemoteAreaConfig({ zones: [zone()] })).resolves.toMatchObject({ success: true });
  });
  it("只有 packages 權限不能變更偏遠收費", async () => {
    state.permissions = ["packages"];
    await expect(caller("user").updateRemoteAreaConfig({ zones: [zone()] })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it.each(["remote_areas", "remote_area_zipcodes"])("分開寫入 %s 被拒絕但其他設定仍可使用既有入口", key => {
    expect(() => assertUnifiedRemoteSettingsWrite(key)).toThrow("統一儲存");
    expect(() => assertUnifiedRemoteSettingsWrite("announcement")).not.toThrow();
  });
  it.each([
    [zone({ fee: -1 })],
    [zone({ zipCodes: ["999"] })],
    [zone(), zone({ id: "different", zipCodes: ["350"] })],
    [zone(), zone({ zipCodes: [] })],
  ])("不合法費率、郵碼、跨組郵碼或身份重複在寫入前拒絕", async zones => {
    await expect(saveRemoteDeliverySettings({ zones: zones as any }, { id: 17 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(state.inserts).toBe(0);
  });
});
