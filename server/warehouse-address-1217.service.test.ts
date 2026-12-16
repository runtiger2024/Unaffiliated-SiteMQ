import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { TrpcContext } from "./_core/context";
const h = vi.hoisted(() => ({ getDb: vi.fn(), withTransaction: vi.fn(), getUserPermissions: vi.fn() }));
vi.mock("./db", () => h);
import { warehousesRouter } from "./routers/warehouses";
import { router } from "./_core/trpc";
import { getSelectableWarehouses, listAdminWarehouses, saveWarehouse } from "./services/warehouses";
import { buildWarehouse, warehouseDraft } from "../client/src/pages/admin/v394/helpers";
import { WAREHOUSE_RECIPIENT_TEMPLATE } from "../client/src/lib/warehouseRecipient";
import { publicWarehouse, type WarehouseDTO } from "../shared/warehouse";
const dialect = new PgDialect(), now = new Date("2026-12-16T00:00:00Z");
type Row = Record<string, any>;
/** Synthetic state only. No driver, sockets or real DB. Original service and router remain unmocked. */
class MemoryDb {
  rows: Record<string, Row[]> = { warehouses: [], system_settings: [], activity_logs: [], users: [], admin_roles: [], admin_role_assignments: [] };
  calls: string[] = []; failAudit = false; commits = 0; rollbacks = 0;
  matches(row: Row, condition?: SQL) {
    if (!condition) return true;
    const q = dialect.sqlToQuery(condition);
    if (q.sql.includes('"settingKey" in')) return q.params.includes(row.key);
    for (const key of ["isActive", "id", "userId"]) if (q.sql.includes(`"${key}" =`)) return row[key] === q.params[0];
    throw Error("Unhandled synthetic predicate " + q.sql);
  }
  select(projection?: Row) {
    const state: { table: string; condition?: SQL; limit?: number } = { table: "" };
    const chain = {
      from: (table: any) => { state.table = getTableName(table); return chain; },
      where: (condition: SQL) => { state.condition = condition; return chain; }, orderBy: (..._: any[]) => chain,
      limit: (limit: number) => { state.limit = limit; return chain; },
      innerJoin: (..._: any[]) => chain,
      for: (mode: string) => { this.calls.push(`lock:${state.table}:${mode}`); return chain; },
      then: (resolve: any, reject: any) => Promise.resolve().then(() => {
        this.calls.push("select:" + state.table);
        let rows = this.rows[state.table].filter(row => this.matches(row, state.condition));
        if (state.limit) rows = rows.slice(0, state.limit);
        return rows.map(row => projection ? Object.fromEntries(Object.keys(projection).map(key => [key, row[key]])) : { ...row });
      }).then(resolve, reject),
    }; return chain;
  }
  insert(table: any) {
    const name = getTableName(table); let fields: Row; let result: Row[] | undefined;
    const apply = () => { if (result) return result; if (name === "activity_logs" && this.failAudit) throw Error("SYN_AUDIT_FAILED"); this.calls.push("insert:" + name); result = [{ id: this.rows[name].length + 1, revision: 1, isDefault: false, createdAt: now, updatedAt: now, ...fields }]; this.rows[name].push(...result); return result.map(row => ({ ...row })); };
    const chain = { values: (value: Row) => { fields = value; return chain; }, returning: () => Promise.resolve().then(apply), then: (resolve: any, reject: any) => Promise.resolve().then(apply).then(resolve, reject) }; return chain;
  }
  update(table: any) {
    const name = getTableName(table); let fields: Row, condition: SQL;
    const chain = { set: (value: Row) => { fields = value; return chain; }, where: (value: SQL) => { condition = value; return chain; }, returning: async () => { this.calls.push("update:" + name); return this.rows[name].filter(row => this.matches(row, condition)).map(row => { Object.assign(row, fields); return { ...row }; }); } }; return chain;
  }
  async execute(query: SQL) { expect(dialect.sqlToQuery(query).sql).toContain("pg_advisory_xact_lock"); this.calls.push("advisory-lock"); return []; }
  async transaction<T>(fn: (tx: MemoryDb) => Promise<T>) {
    const before = Object.fromEntries(Object.entries(this.rows).map(([key, rows]) => [key, rows.map(row => ({ ...row }))]));
    try { const result = await fn(this); this.commits++; return result; } catch (error) { this.rows = before; this.rollbacks++; throw error; }
  }
}
const raw: WarehouseDTO = { id: 81, code: "SYN_RAW_81", name: "合成原倉", recipient: "小跑豬+[您的姓名]", phone: "SYN_PHONE", postalCode: "SYN_POST", address: "合成原完整地址", isActive: true, isDefault: true, revision: 17, createdAt: now.toISOString(), updatedAt: now.toISOString() };
const persisted = () => ({ ...raw, createdAt: now, updatedAt: now });
const actor = { id: 99, email: "qa@example.invalid", role: "admin", isActive: true };
let db: MemoryDb;
const context = (user: Row | null = actor) => ({ user, req: {}, res: {} }) as TrpcContext;
beforeEach(() => { vi.clearAllMocks(); db = new MemoryDb(); db.rows.users = [{ ...actor }]; db.rows.warehouses = [persisted()]; h.getDb.mockResolvedValue(db); h.withTransaction.mockImplementation(fn => db.transaction(fn)); h.getUserPermissions.mockResolvedValue([]); });
describe("1217 original save service and public DTO (isolated synthetic transactions)", () => {
  it("new UI payload traverses real route/service; default false, revision and persisted actor audit remain original", async () => {
    const payload = buildWarehouse({ ...warehouseDraft(), code: "syn_new", name: "合成新倉", phone: "SYN_NEW_PHONE", postalCode: "SYN_NEW_POST", address: "合成新完整地址" });
    const row = await warehousesRouter.createCaller(context()).save(payload);
    expect(row).toMatchObject({ ...payload, code: "SYN_NEW", isDefault: false, revision: 1 });
    expect(db.rows.warehouses[0]).toEqual(persisted()); expect(db.rows.activity_logs[0]).toMatchObject({ action: "CREATE_WAREHOUSE", userId: actor.id, userEmail: actor.email });
    expect(db.calls).toContain("advisory-lock"); expect(db.commits).toBe(1);
  });
  it("legacy edit uses original id/CAS, normalizes only explicit row, leaves contact/code/default untouched", async () => {
    const row = await warehousesRouter.createCaller(context()).save(buildWarehouse(warehouseDraft(raw)));
    const { updatedAt: _previousTime, ...unchanged } = raw;
    expect(row).toMatchObject({ ...unchanged, recipient: WAREHOUSE_RECIPIENT_TEMPLATE, revision: 18 });
    expect(new Date(row.updatedAt).getTime()).toBeGreaterThan(now.getTime());
    expect(db.calls.indexOf("lock:warehouses:update")).toBeLessThan(db.calls.indexOf("update:warehouses"));
    expect(JSON.parse(db.rows.activity_logs[0].details)).toMatchObject({ previousRevision: 17, revision: 18 });
  });
  it("stale original CAS cannot overwrite newer raw row or audit", async () => {
    db.rows.warehouses[0].revision = 18;
    await expect(saveWarehouse(buildWarehouse(warehouseDraft(raw)), actor)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows.warehouses[0].recipient).toBe(raw.recipient); expect(db.calls).not.toContain("update:warehouses"); expect(db.rows.activity_logs).toEqual([]);
  });
  it("missing edit CAS is rejected by original strict schema before any service write", async () => {
    await expect(warehousesRouter.createCaller(context()).save({ ...buildWarehouse(warehouseDraft(raw)), expectedRevision: undefined })).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect(db.calls).not.toContain("update:warehouses");
  });
  it("unknown transaction failure rolls back fields and audit together, no automatic retry", async () => {
    db.failAudit = true; await expect(saveWarehouse(buildWarehouse(warehouseDraft(raw)), actor)).rejects.toThrow("SYN_AUDIT_FAILED"); expect(db.rows.warehouses).toEqual([persisted()]); expect(db.rows.activity_logs).toEqual([]); expect(h.withTransaction).toHaveBeenCalledOnce(); expect(db.rollbacks).toBe(1);
  });
  it("public/admin reads preserve raw historical template and fixed public DTO without backfill or metadata leak", async () => {
    expect(await getSelectableWarehouses()).toEqual([publicWarehouse(raw)]); expect((await listAdminWarehouses())[0]).toEqual(raw);
    expect(Object.keys((await getSelectableWarehouses())[0]).sort()).toEqual(["address", "code", "id", "isDefault", "name", "phone", "postalCode", "recipient"].sort());
    expect(db.rows.warehouses).toEqual([persisted()]); expect(db.calls.every(call => call.startsWith("select:"))).toBe(true); expect(h.withTransaction).not.toHaveBeenCalled();
  });
});
describe("1217 original persistent actor authority", () => {
  it("anonymous, ordinary persistent user and disabled persisted admin cannot save regardless of session admin claim", async () => {
    const payload = buildWarehouse(warehouseDraft(raw));
    await expect(warehousesRouter.createCaller(context(null)).save(payload)).rejects.toMatchObject({ code: "FORBIDDEN" });
    db.rows.users[0] = { ...actor, role: "user" }; await expect(warehousesRouter.createCaller(context()).save(payload)).rejects.toMatchObject({ code: "FORBIDDEN" });
    db.rows.users[0] = { ...actor, isActive: false }; await expect(warehousesRouter.createCaller(context()).save(payload)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.rows.warehouses).toEqual([persisted()]); expect(h.withTransaction).not.toHaveBeenCalled();
  });
  it("granted original warehouses module can save; unrelated permission cannot", async () => {
    db.rows.users[0] = { ...actor, role: "user" }; h.getUserPermissions.mockResolvedValue(["users"]);
    const namespaced = router({ warehouses: warehousesRouter }).createCaller(context());
    await expect(namespaced.warehouses.save(buildWarehouse(warehouseDraft(raw)))).rejects.toMatchObject({ code: "FORBIDDEN" });
    h.getUserPermissions.mockResolvedValue(["warehouses"]); await expect(namespaced.warehouses.save(buildWarehouse(warehouseDraft(raw)))).resolves.toMatchObject({ revision: 18 });
  });
  it("database unavailable denies management, never substitutes synthetic or session authority", async () => {
    h.getDb.mockResolvedValue(null); await expect(warehousesRouter.createCaller(context()).save(buildWarehouse(warehouseDraft(raw)))).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" }); expect(h.withTransaction).not.toHaveBeenCalled();
  });
});
