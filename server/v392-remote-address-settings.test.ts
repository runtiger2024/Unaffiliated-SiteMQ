import { beforeEach, describe, expect, it, vi } from "vitest";
import { systemSettings, activityLogs } from "../drizzle/schema";
const state = vi.hoisted(() => ({ rows: [] as any[], logs: [] as any[], fail: false }));
vi.mock("./db", () => {
  const read = (rows: any[]) => ({ select: () => ({ from: () => ({ where: async () => structuredClone(rows) }) }) });
  return {
    getDb: vi.fn(async () => read(state.rows)),
    withTransaction: vi.fn(async (callback: (tx: any) => Promise<unknown>) => {
      const rows = structuredClone(state.rows), logs = structuredClone(state.logs);
      const write = (table: unknown, data: any) => {
        if (state.fail && table === activityLogs) throw new Error("audit failure");
        if (table === systemSettings) {
          const index = rows.findIndex((x: any) => x.key === data.key);
          if (index >= 0) rows[index] = structuredClone(data); else rows.push(structuredClone(data));
        } else logs.push(structuredClone(data));
      };
      const tx = { ...read(rows), execute: async () => {}, insert: (table: unknown) => ({ values: (data: any) => table === systemSettings ? { onConflictDoUpdate: async () => write(table, data) } : Promise.resolve().then(() => write(table, data)) }) };
      const result = await callback(tx);
      state.rows = rows; state.logs = logs;
      return result;
    }),
  };
});
import { loadRemoteDeliverySettings, remoteDeliveryUpdateSchema, remoteSettingsRevision, saveRemoteDeliverySettings } from "./services/remoteDeliverySettings";
const rule = () => ({ id: "beitou-yangmingshan", label: "北投區陽明山（範圍待確認）", county: "台北市", district: "北投區", zipCodes: ["112"], scopeType: "landmark" as const, matchTerms: ["陽明山"], requiresConfirmation: true, note: "不是全北投區" });
const zone = (rules: any[] = []) => ({ id: "4500", label: "陽明山", fee: 4500, level: "remote_1" as const, areas: ["陽明山"], zipCodes: [] as string[], addressRules: rules });
// Simulate the new editor binding every save to the exact snapshot it loaded.
const save = (input: Parameters<typeof saveRemoteDeliverySettings>[0], actor = { id: 17 }) => saveRemoteDeliverySettings({ expectedRevision: remoteSettingsRevision(state.rows), ...input }, actor);
beforeEach(() => { state.rows = [{ key: "remote_area_zipcodes", value: { version: 2, zones: [zone()] } }, { key: "remote_areas", value: { "4500": ["陽明山"] } }]; state.logs = []; state.fail = false; });
describe("V392 詳細地址設定交易", () => {
  it("公布詳細規則支援能力，仍維持version2", async () => { expect(await loadRemoteDeliverySettings()).toMatchObject({ version: 2, addressRuleSupport: 1 }); });
  it("zod保留完整規則與明確編輯旗標", () => { const x = remoteDeliveryUpdateSchema.parse({ zones: [zone([rule()])], acknowledgeAddressRules: true, coveragePolicy: "confirmed_only" }); expect(x.zones[0].addressRules).toEqual([rule()]); expect(x.acknowledgeAddressRules).toBe(true); expect(x.coveragePolicy).toBe("confirmed_only"); });
  it("規則未知欄位不被默默丟掉", () => { expect(() => remoteDeliveryUpdateSchema.parse({ zones: [zone([{ ...rule(), arbitraryRegex: ".*" }])] })).toThrow(); });
  it("在同一交易保存規則與稽核，並可完整讀回", async () => { const saved = await save({ zones: [zone([rule()])] }); expect(saved.success).toBe(true); expect((await loadRemoteDeliverySettings()).zones[0].addressRules).toEqual([rule()]); expect(state.logs[0].details).toContain("beitou-yangmingshan"); });
  it("audit失敗時不留下半套細地址資料", async () => { const before = structuredClone(state.rows); state.fail = true; await expect(save({ zones: [zone([rule()])] })).rejects.toThrow("audit failure"); expect(state.rows).toEqual(before); expect(state.logs).toEqual([]); });
  it("規則改動包含於revision", async () => { const before = remoteSettingsRevision(state.rows); await save({ zones: [zone([rule()])] }); expect(remoteSettingsRevision(state.rows)).not.toBe(before); });
  it("拒絕舊客戶端省略既有細規則", async () => { await save({ zones: [zone([rule()])] }); const old: any = zone(); delete old.addressRules; await expect(save({ zones: [old] }, { id: 18 })).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect((await loadRemoteDeliverySettings()).zones[0].addressRules).toHaveLength(1); });
  it("相同完整規則的費率編輯帶版本仍相容", async () => { await save({ zones: [zone([rule()])] }); await expect(save({ zones: [{ ...zone([rule()]), fee: 4600 }] }, { id: 18 })).resolves.toMatchObject({ success: true }); });
  it("新版後台明確確認允許刪除規則", async () => { await save({ zones: [zone([rule()])] }); await expect(save({ zones: [zone()], acknowledgeAddressRules: true }, { id: 18 })).resolves.toMatchObject({ success: true }); expect((await loadRemoteDeliverySettings()).zones[0].addressRules).toEqual([]); });
  it("仍拒絕舊revision覆蓋新版規則", async () => { const before = remoteSettingsRevision(state.rows); await save({ zones: [zone([rule()])] }); await expect(save({ zones: [zone()], expectedRevision: before, acknowledgeAddressRules: true }, { id: 18 })).rejects.toMatchObject({ code: "CONFLICT" }); });
  it("首次啟用規則也必須附上版本", async () => { await expect(saveRemoteDeliverySettings({ zones: [zone([rule()])] }, { id: 17 })).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect(state.logs).toEqual([]); });
  it("既有規則即使完全相同仍拒絕無版本覆蓋", async () => { await save({ zones: [zone([rule()])] }); await expect(saveRemoteDeliverySettings({ zones: [zone([rule()])] }, { id: 18 })).rejects.toMatchObject({ code: "BAD_REQUEST" }); });
  it("規則清除仍必須帶版本與明確確認", async () => { await save({ zones: [zone([rule()])] }); await expect(saveRemoteDeliverySettings({ zones: [zone()], acknowledgeAddressRules: true }, { id: 18 })).rejects.toMatchObject({ code: "BAD_REQUEST" }); });
  it("覆蓋政策與兩份設定及稽核同交易保存", async () => { await save({ zones: [zone([rule()])], coveragePolicy: "confirmed_only" }); expect((await loadRemoteDeliverySettings()).coveragePolicy).toBe("confirmed_only"); expect(state.logs[0].details).toContain("confirmed_only"); });
  it("編輯器省略政策不會移除已保存的防誤收政策", async () => { await save({ zones: [zone([rule()])], coveragePolicy: "confirmed_only" }); await save({ zones: [{ ...zone([rule()]), fee: 4600 }] }); expect((await loadRemoteDeliverySettings()).coveragePolicy).toBe("confirmed_only"); });
  it("只有覆蓋政策且無規則也拒絕無版本更新", async () => { await save({ zones: [zone()], coveragePolicy: "confirmed_only" }); await expect(saveRemoteDeliverySettings({ zones: [zone()] }, { id: 18 })).rejects.toMatchObject({ code: "BAD_REQUEST" }); });
});
