import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { SQL, eq } from "drizzle-orm";
import { PgDialect, getTableConfig } from "drizzle-orm/pg-core";
import * as s from "../drizzle/schema";
const h = vi.hoisted(() => ({ db: null as any }));
vi.mock("./db", () => ({ getDb: async () => { if (!h.db) throw Error("UNOWNED_DB_FORBIDDEN"); return h.db; }, withTransaction: async (run: any) => { if (!h.db) throw Error("UNOWNED_DB_FORBIDDEN"); return h.db.transaction(run); }, getUserPermissions: async () => ["warehouse_find", "warehouse_scan", "warehouse_scope:1"], getPackageById: async (id: number) => (await h.db.select().from(s.packages).where(eq(s.packages.id,id)))[0], getUserById: async (id:number) => (await h.db.select().from(s.users).where(eq(s.users.id,id)))[0], getAdminUsersWithLine: async()=>[], getSettingByKey: async()=>null }));
vi.mock("./db/core", () => ({ getDb: async()=>h.db, withTransaction: async(run:any)=>h.db.transaction(run) }));
vi.mock("./linePush", () => ({ sendLinePush: async()=>{throw Error("PROVIDER_FORBIDDEN");}, getSiteUrl: async()=>{throw Error("PROVIDER_FORBIDDEN");} }));
vi.mock("./services/ecpay", () => ({ creditCardRefund: () => { throw Error("PROVIDER_FORBIDDEN"); } }));
import { warehouseShelfSearchInput, warehousePackageSearchWhere, createWarehouseCompletionService } from "./services/warehouseCompletion";
import { warehouseRouter } from "./routers/warehouse";
import { warehouseShelfLocationSchema } from "./services/warehouseIntake";
import { shelfLocationPayload } from "../client/src/components/warehousePhotoScan/controller";
const bin = "/home/ubuntu/reports/warehouse-fix-20261127-1452/tests/pg17-toolchain/installed/bin";
const env = { HOME: "/home/ubuntu", PATH: "/usr/bin:/bin", LANG: "C.UTF-8", LD_LIBRARY_PATH: `${bin}/../lib` };
const pg = (name: string, args: string[]) => execFileSync(join(bin, name), args, { env, timeout: 30000, encoding: "utf8" });
let owned = "", started = false, pool: Pool | undefined, db: any, service: ReturnType<typeof createWarehouseCompletionService>;
const tables = [s.users, s.adminRoles, s.adminRoleAssignments, s.warehouses, s.packages, s.packageBoxes, s.shipments, s.activityLogs, s.mallOrders, s.mallOrderItems, s.mallFulfillmentGroups, s.systemSettings];
const dialect = new PgDialect(), trace: { sql: string; params: unknown[] }[] = [];
function ddl(table: any) {
 const config = getTableConfig(table);
 return `CREATE TABLE "${config.name}" (${config.columns.map(col => {
  const type = col.getSQLType(); let def = "";
  if (col.default !== undefined && type !== "serial") {
   if (col.default instanceof SQL) { const q = dialect.sqlToQuery(col.default); if (q.params.length) throw Error("DDL_PARAMS"); def = q.sql; }
   else if (typeof col.default === "number" || typeof col.default === "boolean") def = String(col.default);
   else def = `'${String(typeof col.default === "string" ? col.default : JSON.stringify(col.default)).replaceAll("'", "''")}'`;
  }
  return `"${col.name}" ${(col as any).enum ? "text" : type}${col.primary ? " PRIMARY KEY" : ""}${col.notNull ? " NOT NULL" : ""}${def ? ` DEFAULT ${def}` : ""}`;
 }).join(",")})`;
}
async function cleanup() {
 h.db = null;
 try { await pool?.end(); } finally {
  try { if (started) { pg("pg_ctl", ["-D", `${owned}/d`, "-m", "fast", "-w", "stop"]); started = false; } }
  finally { if (owned && existsSync(`${owned}/d/postmaster.pid`)) throw Error("OWNED_PG1508_STILL_RUNNING"); if (owned) rmSync(owned, { recursive: true, force: true }); console.log("SHELF1508_OWNED_PG_STOPPED"); }
 }
}
const input = (patch: any = {}) => ({ warehouseId: 1, keyword: "", shelfFilter: "filled", ...patch });
describe("1508 Unicode80 literal shelf input", () => {
 it.each(["A區-03", "　A區-03　", String.fromCodePoint(0x20000).repeat(80), "📦".repeat(80)])("accepts codepoint-bound input %s on client/server/search", value => {
  expect(shelfLocationPayload(value).shelfLocation).toBe(warehouseShelfLocationSchema.parse(value));
  expect(warehouseShelfSearchInput.parse(input({ shelfKeyword: value })).shelfKeyword).toBe(value.trim());
 });
 it.each(["A\n", "\tA", "A\0B", "A\u007f", "A\u0085", "A\u200b", "A\u202e", "A\u2028", "A\u2029", "架".repeat(81), "📦".repeat(81)])("rejects controls and 81 codepoints before trim %j", value => {
  expect(() => shelfLocationPayload(value)).toThrow(); expect(warehouseShelfLocationSchema.safeParse(value).success).toBe(false); expect(warehouseShelfSearchInput.safeParse(input({ shelfKeyword: value })).success).toBe(false);
 });
 it("empty remains omitted for writes, all-empty search is rejected, filters require explicit scope", () => {
  expect(shelfLocationPayload("　 ")).toEqual({});
  expect(warehouseShelfSearchInput.safeParse({ warehouseId: 1 }).success).toBe(false);
  for (const raw of [{ shelfFilter: "filled" }, input({ warehouseId: 2, actorId: 9 }), input({ shelfFilter: "bogus" }), input({ limit: 51 })]) expect(warehouseShelfSearchInput.safeParse(raw).success).toBe(false);
 });
 it.each(["%", "_", "\\", "A%_\\", "x' OR true --"])("binds and escapes literal keyword %s", shelfKeyword => {
  const q = dialect.sqlToQuery(warehousePackageSearchWhere(warehouseShelfSearchInput.parse(input({ shelfKeyword })))!);
  expect(q.params[0]).toBe(1); expect(q.params).toContain(`%${shelfKeyword.replace(/[\\%_]/g, "\\$&")}%`); expect(q.sql).toContain("ESCAPE"); expect(q.sql).not.toContain(shelfKeyword === "\\" ? "OR true" : shelfKeyword);
 });
});
describe("1508 owned unix-only PostgreSQL persisted warehouse scope and full-query shelf filters", () => {
 beforeAll(async () => {
  if (process.env.DATABASE_URL || Object.keys(process.env).some(k => /^PG(HOST|PORT|DATABASE|USER|PASSWORD|SERVICE)/.test(k))) throw Error("PRODUCTION_ENV_FORBIDDEN");
  owned = mkdtempSync("/tmp/shelf1508-"); mkdirSync(`${owned}/s`, { mode: 0o700 });
  try {
   expect(pg("postgres", ["--version"]).trim()).toBe("postgres (PostgreSQL) 17.9");
   pg("initdb", ["-D", `${owned}/d`, "-U", "ubuntu", "-A", "trust", "--no-locale", "--encoding=UTF8"]);
   pg("pg_ctl", ["-D", `${owned}/d`, "-l", `${owned}/pg.log`, "-o", `-k ${owned}/s -p 21508 -c listen_addresses=''`, "-w", "start"]); started = true;
   pool = new Pool({ host: `${owned}/s`, port: 21508, user: "ubuntu", database: "postgres", ssl: false, connectionTimeoutMillis: 3000, options: "-c statement_timeout=10000 -c lock_timeout=3000" });
   expect((await pool.query("SHOW listen_addresses")).rows[0].listen_addresses).toBe("");
   for (const table of tables) await pool.query(ddl(table));
   db = drizzle(pool, { logger: { logQuery(sql, params) { trace.push({ sql, params }); } } }); h.db = db; service = createWarehouseCompletionService({ transaction: fn => db.transaction(fn) });
   console.log("SHELF1508_OWNED_UNIX_ONLY_PG", owned);
  } catch (error) { await cleanup(); throw error; }
 }, 30000);
 afterAll(cleanup, 30000);
 beforeEach(async () => {
  await pool!.query(`TRUNCATE ${tables.map(t => `"${getTableConfig(t).name}"`).join(",")} RESTART IDENTITY`);
  await db.insert(s.users).values([{ id: 10, openId: "SYN1508-owner", role: "user", memberNo: "RP150800", name: "合成姓名" }, { id: 31, openId: "SYN1508-staff", role: "user", isActive: true, permissions: ["warehouse_find", "warehouse_scope:1"] }, { id: 32, openId: "SYN1508-admin", role: "admin", isActive: true }]);
  await db.insert(s.warehouses).values([1,2].map(id => ({ id, code: `SYN1508-${id}`, name: `合成倉${id}`, recipient: "合成", phone: "0", address: "local", isActive: true })));
  await db.insert(s.packages).values(Array.from({ length: 29 }, (_, i) => ({ id: i+1, trackingNumber: `SYN1508-${i+1}`, productName: "合成貨物", userId: 10, warehouseId: i === 28 ? 2 : 1, status: "RECEIVED", shelfLocation: i < 25 ? `A區-${String(i).padStart(2,"0")}` : i === 25 ? null : i === 26 ? "" : i === 27 ? "A%_\\" : "未授權秘密位", createdAt: new Date("2026-12-09T00:00:00Z") })));
  trace.length = 0;
 });
 it("filled/empty totals and exact suggestions come from whole authorized scope, beyond page 20", async () => {
  const all = await service.searchPackages(31, input({ limit: 20 })); expect(all.total).toBe(26); expect(all.data).toHaveLength(20); expect(all.shelfSuggestions).not.toContain("未授權秘密位");
  const p2 = await service.searchPackages(31, input({ page: 2 })); expect(p2.data.map(r => r.id)).toEqual([21,22,23,24,25,28]);
  const empty = await service.searchPackages(31, input({ shelfFilter: "empty" })); expect(empty.total).toBe(2); expect(empty.data.map(r => r.id)).toEqual([26,27]); expect(empty.shelfSuggestions).toEqual([]);
  const far = await service.searchPackages(31, input({ shelfKeyword: "A區-24" })); expect(far.data.map(r => r.id)).toEqual([25]); expect(far.shelfSuggestions).toEqual(["A區-24"]);
 });
 it.each(["%", "_", "\\", "A%_\\"])("actual SQL matches only literal %s rather than wildcard whole warehouse", async shelfKeyword => {
  const r = await service.searchPackages(31, input({ shelfKeyword })); expect(r.total).toBe(1); expect(r.data[0].id).toBe(28);
 });
 it("ANDs original RP/name/tracking criteria and exact location without treating exact as fuzzy", async () => {
  for (const [field, keyword] of [["memberNo","RP150800"], ["name","合成姓名"], ["tracking","SYN1508-25"]]) expect((await service.searchPackages(31, input({ field, keyword, shelfExact: "A區-24" }))).data.map(r => r.id)).toEqual([25]);
  expect((await service.searchPackages(31, input({ shelfExact: "A區-2" }))).total).toBe(0);
  expect((await service.searchPackages(31, input({ keyword: "OTHER", shelfExact: "A區-24" }))).total).toBe(0);
 });
 it("keyset cursor retains identical shelf/scope filtering and stable tie order", async () => {
  const first = await service.searchPackages(31, input({ shelfKeyword: "A區", limit: 10 })); const second = await service.searchPackages(31, input({ shelfKeyword: "A區", limit: 10, page: 2, after: first.nextCursor }));
  expect(second.total).toBe(25); expect(second.data.map(r => r.id)).toEqual([11,12,13,14,15,16,17,18,19,20]); expect(second.data.every(r => r.warehouseId === 1)).toBe(true);
 });
 it("wrong persisted scope rejects before any package/shelf/box query", async () => {
  await expect(service.searchPackages(31, input({ warehouseId: 2 }))).rejects.toMatchObject({ code: "FORBIDDEN" }); expect(trace.some(q => q.sql.includes('from "packages"') || q.sql.includes('from "package_boxes"'))).toBe(false);
 });
 it("revoked scope and inactive accounts/warehouse reject the next identical query without old data", async () => {
  await service.searchPackages(31, input()); await db.update(s.users).set({ permissions: ["warehouse_find"] }).where(eq(s.users.id,31)); trace.length=0;
  await expect(service.searchPackages(31,input())).rejects.toMatchObject({ code:"FORBIDDEN" }); expect(trace.some(q=>q.sql.includes('from "packages"'))).toBe(false);
  await db.update(s.users).set({ isActive:false }).where(eq(s.users.id,32)); await expect(service.searchPackages(32,input())).rejects.toMatchObject({ code:"FORBIDDEN" });
  await db.update(s.users).set({ isActive:true }).where(eq(s.users.id,32)); await db.update(s.warehouses).set({ isActive:false }).where(eq(s.warehouses.id,1)); await expect(service.searchPackages(32,input())).rejects.toThrow("停用");
 });
 it("active assigned-role scope is re-read and inactive roles cannot authorize", async () => {
  await db.update(s.users).set({ permissions: [] }).where(eq(s.users.id,31)); await db.insert(s.adminRoles).values({ id:1,name:"SYN1508",permissions:["warehouse_find","warehouse_scope:1"],isActive:true }); await db.insert(s.adminRoleAssignments).values({userId:31,roleId:1,assignedBy:32});
  expect((await service.searchPackages(31,input())).total).toBe(26); await db.update(s.adminRoles).set({isActive:false}).where(eq(s.adminRoles.id,1)); await expect(service.searchPackages(31,input())).rejects.toMatchObject({code:"FORBIDDEN"});
 });
 it("fresh snapshot requires original same-actor scoped intake audit, never status alone",async()=>{
  const at="2026-12-09T00:00:00.000Z", c=warehouseRouter.createCaller({user:{id:31,role:"user"},req:{headers:{}},res:{}} as any);
  const args={warehouseId:1,packageId:1,committedAt:at};
  expect((await c.intakeSnapshot(args))?.sourceConfirmed).toBe(false);
  await db.insert(s.activityLogs).values({action:"SCAN_IN_PACKAGE",targetId:"1",userId:31,userEmail:"synthetic@invalid",details:JSON.stringify({warehouseId:1,shelfLocation:"A區-00"}),createdAt:new Date(at)});
  expect(await c.intakeSnapshot(args)).toMatchObject({id:1,warehouseId:1,shelfLocation:"A區-00",sourceConfirmed:true});
  await db.update(s.packages).set({shelfLocation:"OTHER"}).where(eq(s.packages.id,1));expect((await c.intakeSnapshot(args))?.sourceConfirmed).toBe(false);
  trace.length=0;await expect(c.intakeSnapshot({...args,warehouseId:2})).rejects.toMatchObject({code:"FORBIDDEN"});expect(trace.some(q=>q.sql.includes('from "packages"'))).toBe(false);
 });
 it("scoped snapshot does not expose a foreign package using an authorized warehouse ID",async()=>{
  const c=warehouseRouter.createCaller({user:{id:31,role:"user"},req:{headers:{}},res:{}} as any);
  expect(await c.intakeSnapshot({warehouseId:1,packageId:29,committedAt:"2026-12-09T00:00:00.000Z"})).toBeNull();
 });

 it("original scanIn committed ACK agrees with a fresh persisted scoped source snapshot",async()=>{
  await db.update(s.packages).set({status:"PENDING"}).where(eq(s.packages.id,1));
  await db.update(s.users).set({permissions:["warehouse_find","warehouse_scan","warehouse_scope:1"]}).where(eq(s.users.id,31));
  const c=warehouseRouter.createCaller({user:{id:31,role:"user",email:"synthetic@invalid"},req:{headers:{}},res:{}} as any);
  const ack=await c.scanIn({packageId:1,warehouseId:1,shelfLocation:" A區-03 "});
  expect(ack).toMatchObject({success:true,packageId:1,warehouseId:1,shelfLocation:"A區-03"});expect(Number.isFinite(Date.parse(ack.committedAt))).toBe(true);
  expect(await c.intakeSnapshot({warehouseId:1,packageId:1,committedAt:ack.committedAt})).toMatchObject({status:"RECEIVED",shelfLocation:"A區-03",sourceConfirmed:true});
 });
 it("lookup exact and fuzzy queries never read foreign warehouse package data",async()=>{
  const c=warehouseRouter.createCaller({user:{id:31,role:"user"},req:{headers:{}},res:{}} as any);
  expect(await c.scanLookup({trackingNo:"SYN1508-29",warehouseId:1})).toMatchObject({found:false});
  expect(await c.findByTracking({trackingNo:"SYN1508-29",warehouseId:1})).toMatchObject({found:false});
  expect(await c.scanLookup({trackingNo:"SYN1508-1",warehouseId:1})).toMatchObject({found:true,pkg:{warehouseId:1}});
  trace.length=0;await expect(c.scanLookup({trackingNo:"SYN1508-29",warehouseId:2})).rejects.toMatchObject({code:"FORBIDDEN"});expect(trace.some(q=>q.sql.includes('from "packages"'))).toBe(false);
 });

});
