import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig } from "drizzle-orm/pg-core";
import { eq } from "drizzle-orm";
import * as schema from "../drizzle/schema";
const seam = vi.hoisted(() => ({ db: null as any, getDb: vi.fn(), withTransaction: vi.fn(), getUserPermissions: vi.fn(), listPackagesByUser: vi.fn(), getPackageById: vi.fn() }));
vi.mock("./db", () => seam);
import { router } from "./_core/trpc";
import { packagesRouter } from "./routers/packages";
import { warehousesRouter } from "./routers/warehouses";
import { issueWarehouseIconReceipt, enrichPackageWarehouseIdentity } from "./services/warehouseIcons";
import { ENV } from "./_core/env";
let pool: Pool, db: any;
const root = "/home/ubuntu/reports/home-orders-warehouse-20261217-0352/";
function tableSQL(table: any) {
  const cfg = getTableConfig(table);
  const columns = cfg.columns.map(c => { const t = c.getSQLType(); const type = /^(serial|integer|bigint|boolean|json|jsonb|text|timestamp|varchar|numeric|real|double)/.test(t) ? t : "text"; return `"${c.name}" ${type}${c.primary ? " PRIMARY KEY" : ""}`; });
  return `CREATE TABLE "${cfg.name}" (${columns.join(",")})`;
}
const fields = (code: string) => ({ code, name: `合成${code}倉`, recipient: "原固定模板", phone: "TEST_NOT_PHONE", postalCode: "", address: "synthetic address only", isActive: true });
const url = (suffix: string) => `https://res.cloudinary.com/test/image/upload/v1/warehouse-icons/30/${suffix}.png`;
const ctx = (id = 30) => ({ user: { id, role: "admin", email: "synthetic@example.invalid" }, req: {}, res: {} } as any);
const caller = (id = 30) => router({ warehouses: warehousesRouter }).createCaller(ctx(id)).warehouses;
const icon = (value: string, id = 30) => ({ iconUrl: value, iconUploadToken: issueWarehouseIconReceipt(id, value) });
beforeAll(async () => {
  const socket = process.env.WAREHOUSE_ICON_PG_SOCKET;
  if (!socket?.startsWith(root) || !socket.endsWith("/socket") || process.env.DATABASE_URL) throw Error("EXPLICIT_OWNED_SOCKET_ONLY_REQUIRED_NO_DATABASE_URL");
  const port = Number(process.env.WAREHOUSE_ICON_PG_PORT);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("EXPLICIT_LOCAL_PORT_REQUIRED");
  pool = new Pool({ host: socket, port, user: "ubuntu", database: "postgres", max: 4, connectionTimeoutMillis: 2000, options: "-c search_path=warehouse_icon_1217" });
  expect((await pool.query("SHOW listen_addresses")).rows[0].listen_addresses).toBe("");
  expect((await pool.query("SHOW server_version")).rows[0].server_version).toMatch(/^17\./);
  await pool.query("CREATE SCHEMA warehouse_icon_1217");
  for (const table of [schema.users, schema.adminRoles, schema.adminRoleAssignments, schema.warehouses, schema.activityLogs, schema.systemSettings]) await pool.query(tableSQL(table));
  await pool.query(`CREATE UNIQUE INDEX icon_setting_key ON system_settings("settingKey"); CREATE UNIQUE INDEX icon_warehouse_code ON warehouses(code);
    ALTER TABLE warehouses ALTER COLUMN revision SET DEFAULT 1, ALTER COLUMN "isDefault" SET DEFAULT false, ALTER COLUMN "createdAt" SET DEFAULT now(), ALTER COLUMN "updatedAt" SET DEFAULT now();
    ALTER TABLE system_settings ALTER COLUMN "updatedAt" SET DEFAULT now();
    INSERT INTO users(id,role,"isActive",permissions,email) VALUES (30,'admin',true,'[]','synthetic@example.invalid'),(31,'user',true,'[]','member@example.invalid'),(32,'user',true,'["warehouses"]','delegated@example.invalid'),(33,'admin',false,'[]','disabled@example.invalid');`);
  db = drizzle(pool); seam.db = db; seam.getDb.mockImplementation(async () => db); seam.withTransaction.mockImplementation((fn: any) => db.transaction(fn));
  seam.getUserPermissions.mockImplementation(async (id: number) => (await db.select().from(schema.users).where(eq(schema.users.id, id)))[0]?.permissions ?? []);
  ENV.cookieSecret = "synthetic-icon-test-only-secret";
  console.log("WAREHOUSE_ICON_PG17", JSON.stringify({ socket, port, version: (await pool.query("SHOW server_version")).rows[0].server_version, syntheticOnly: true, providerRequests: 0 }));
}, 30000);
afterAll(async () => { if (pool) { await pool.query("DROP SCHEMA IF EXISTS warehouse_icon_1217 CASCADE"); await pool.end(); } });
describe("warehouse icon real router and isolated PostgreSQL17", () => {
  it("anonymous save is denied by original admin guard with zero writes", async () => {
    const snapshot = async () => (await pool.query(`SELECT jsonb_build_object('warehouses',(SELECT count(*) FROM warehouses),'settings',(SELECT count(*) FROM system_settings),'audits',(SELECT count(*) FROM activity_logs)) AS value`)).rows[0].value;
    const before = await snapshot();
    const anonymous = router({ warehouses: warehousesRouter }).createCaller({ user: null, req: {}, res: {} } as any);
    await expect(anonymous.warehouses.save({ ...fields("ANONYMOUS"), iconUrl: null })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await snapshot()).toEqual(before);
  });
  it("committed icon is verified on a distinct simultaneously held PostgreSQL connection", async () => {
    const saved = await caller().save({ ...fields("SEPARATE"), ...icon(url("abc123")) });
    const first = await pool.connect();
    let second: Awaited<ReturnType<Pool["connect"]>> | undefined;
    try {
      second = await pool.connect();
      const p1 = (await first.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
      const p2 = (await second.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
      expect(p1).not.toBe(p2);
      const row = (await second.query(`SELECT w.id,w.name,w.revision,s.value FROM warehouses w JOIN system_settings s ON s."settingKey"='warehouse_icon:' || w.id::text WHERE w.id=$1`, [saved.id])).rows[0];
      expect(row).toMatchObject({ id: saved.id, name: saved.name, revision: saved.revision, value: { iconUrl: saved.iconUrl } });
      console.log("WAREHOUSE_ICON_SEPARATE_CONNECTION", JSON.stringify({ firstPid: p1, secondPid: p2, warehouseId: saved.id, confirmed: true }));
    } finally { second?.release(); first.release(); }
  });
  it("persists after reread, CAS preserves each warehouse, omitted keeps icon, explicit null removes, audit is atomic", async () => {
    let a = await caller().save({ ...fields("A"), ...icon(url("aaaa")) });
    const b = await caller().save({ ...fields("B"), ...icon(url("bbbb")) });
    expect((await caller().adminList()).find(w => w.id === a.id)?.iconUrl).toBe(url("aaaa"));
    expect((await caller().list()).find(w => w.id === b.id)?.iconUrl).toBe(url("bbbb"));
    a = await caller().save({ ...fields("A"), id: a.id, expectedRevision: a.revision, name: "改名不改圖" });
    expect(a.iconUrl).toBe(url("aaaa"));
    await expect(caller().save({ ...fields("A"), id: a.id, expectedRevision: 1, iconUrl: null })).rejects.toMatchObject({ code: "CONFLICT" });
    a = await caller().save({ ...fields("A"), id: a.id, expectedRevision: a.revision, iconUrl: null });
    expect(a.iconUrl).toBeNull(); expect((await caller().list()).find(w => w.id === b.id)?.iconUrl).toBe(url("bbbb"));
    const logs = (await pool.query(`SELECT details FROM activity_logs WHERE "targetId"=$1 ORDER BY id`, [String(a.id)])).rows;
    expect(logs.some(r => JSON.parse(r.details).iconRemoved === true)).toBe(true);
    await pool.query(`CREATE FUNCTION reject_icon_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_AUDIT_FAILURE'; END $$; CREATE TRIGGER reject_icon_audit BEFORE INSERT ON activity_logs FOR EACH ROW EXECUTE FUNCTION reject_icon_audit();`);
    const before = (await pool.query(`SELECT row_to_json(w) data FROM warehouses w ORDER BY id`)).rows;
    const settingsBefore = (await pool.query(`SELECT row_to_json(s) data FROM system_settings s ORDER BY id`)).rows;
    await expect(caller().save({ ...fields("ROLLBACK"), ...icon(url("cccc")) })).rejects.toThrow();
    await expect(caller().save({ ...fields("A"), id: a.id, expectedRevision: a.revision, ...icon(url("dddd")) })).rejects.toThrow();
    expect((await pool.query(`SELECT row_to_json(w) data FROM warehouses w ORDER BY id`)).rows).toEqual(before);
    expect((await pool.query(`SELECT row_to_json(s) data FROM system_settings s ORDER BY id`)).rows).toEqual(settingsBefore);
    await pool.query("DROP TRIGGER reject_icon_audit ON activity_logs; DROP FUNCTION reject_icon_audit()");
  });
  it("denies stale session admin, disabled actor, cross-account receipt, forged URL and expiry while delegated warehouses remains valid", async () => {
    const before = (await pool.query("SELECT count(*) n FROM warehouses")).rows;
    for (const id of [31,33]) await expect(caller(id).save({ ...fields(`DENY${id}`), ...icon(url("eeee"), id) })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller(32).save({ ...fields("CROSS"), ...icon(url("eeee"), 30) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().save({ ...fields("URL"), iconUrl: "http://127.0.0.1/private" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().save({ ...fields("EXP"), iconUrl: url("eeee"), iconUploadToken: issueWarehouseIconReceipt(30, url("eeee"), Date.now() - 7200000) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await pool.query("SELECT count(*) n FROM warehouses")).rows).toEqual(before);
    const valid = await caller(32).save({ ...fields("DELEGATED"), ...icon(url("ffff"), 32) }); expect(valid.iconUrl).toBe(url("ffff"));
  });
  it("serializes concurrent saves by original revision without losing another warehouse icon", async () => {
    const base = await caller().save({ ...fields("RACE"), ...icon(url("abcabc")) });
    const results = await Promise.allSettled([caller().save({ ...fields("RACE"), id: base.id, expectedRevision: base.revision, ...icon(url("abcaaa")) }), caller().save({ ...fields("RACE"), id: base.id, expectedRevision: base.revision, ...icon(url("abcbbb")) })]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1); expect(results.filter(r => r.status === "rejected")).toHaveLength(1);
    const saved = (await caller().adminList()).find(w => w.id === base.id)!; expect(saved.revision).toBe(2); expect([url("abcaaa"), url("abcbbb")]).toContain(saved.iconUrl);
  });
  it("actual member package routers return minimal historical identity and reject another account before reading warehouse", async () => {
    const w = (await caller().list())[0];
    const owned = { id: 801, userId: 31, warehouseId: w.id, status: "PENDING", productName: "合成包裹", trackingNumber: "SYNTHETIC", arrivedBoxesJson: null };
    seam.listPackagesByUser.mockImplementation(async (id: number) => ({ data: id === 31 ? [owned] : [], total: id === 31 ? 1 : 0, page: 1, limit: 20 }));
    seam.getPackageById.mockResolvedValue(owned);
    const member = packagesRouter.createCaller(ctx(31));
    const list = await member.list({}); expect(list.data[0].warehouse).toEqual({ id: w.id, code: w.code, name: w.name, ...(w.iconUrl !== undefined ? { iconUrl: w.iconUrl } : {}) });
    expect((await member.getById({ id: 801 })).warehouse).not.toHaveProperty("address");
    await expect(packagesRouter.createCaller(ctx(32)).getById({ id: 801 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await packagesRouter.createCaller(ctx(32)).list({})).data).toEqual([]);
  });
  it("inactive historical identity resolves actual ID without private fields; unknown/null never becomes default", async () => {
    const rows = await caller().list(); const old = rows[0];
    await pool.query(`UPDATE warehouses SET "isActive"=false WHERE id=$1`, [old.id]);
    const identities = await enrichPackageWarehouseIdentity(db, [{ id: 1, warehouseId: old.id }, { id: 2, warehouseId: 999999 }, { id: 3, warehouseId: null }]);
    expect(identities[0].warehouse).toEqual({ id: old.id, code: old.code, name: old.name, ...(old.iconUrl !== undefined ? { iconUrl: old.iconUrl } : {}) });
    expect(identities[0].warehouse).not.toHaveProperty("address"); expect(identities[1].warehouse).toBeNull(); expect(identities[2].warehouse).toBeNull();
    expect((await caller().list()).some(w => w.id === old.id)).toBe(false);
  });
});
