import { randomInt } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join, isAbsolute } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, SQL, sql } from "drizzle-orm";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import * as s from "../drizzle/schema";

const h = vi.hoisted(() => ({ db: null as any, staleRead: null as any, providers: 0, forbid: () => { throw Error("INTAKE1209_NONLOCAL_IO_FORBIDDEN"); } }));
vi.mock("../server/db", () => new Proxy({
  getDb: async () => h.db ?? h.forbid(),
  withTransaction: async (fn: any) => h.db ? h.db.transaction(fn) : h.forbid(),
  getPackageById: async (id: number) => { if (h.staleRead) { const p = h.staleRead; h.staleRead = null; return p; } return (await h.db.select().from(s.packages).where(eq(s.packages.id, id)))[0]; },
  getUserById: async (id: number) => (await h.db.select().from(s.users).where(eq(s.users.id, id)))[0],
  getUserPermissions: async (id: number) => (await h.db.select().from(s.users).where(eq(s.users.id, id)))[0]?.permissions ?? [],
  listPackageBoxes: async (id: number) => h.db.select().from(s.packageBoxes).where(eq(s.packageBoxes.packageId, id)),
  getAdminUsersWithLine: async () => [], getUserAdminRoles: async () => [],
  getSettingByKey: async () => ({ value: { categories: { general: { name: "general", weightRate: 1, volumeRate: 1 } } } }),
}, { get(target, key) { if (key in target) return Reflect.get(target, key); return key === "then" ? undefined : h.forbid; } }));
vi.mock("../server/db/core", () => ({ getDb: async () => h.db ?? h.forbid(), withTransaction: async (fn: any) => h.db.transaction(fn) }));
vi.mock("../server/_core/env", () => ({ ENV: {} }));
vi.mock("../server/linePush", () => ({ sendLinePush: async () => { h.providers++; h.forbid(); }, getSiteUrl: h.forbid }));
import { warehouseRouter } from "../server/routers/warehouse";
import { packagesRouter } from "../server/routers/packages";
import { createWarehouseCompletionService } from "../server/services/warehouseCompletion";
import { warehouseShelfLocationSchema } from "../server/services/warehouseIntake";

const ROOT = "/home/ubuntu/reports/warehouse-intake-20261209-1255/web";
const notes = mkdtempSync("/home/ubuntu/reports/warehouse-intake-20261209-1255/tests/shelf-local-");
const bin = process.env.PIGGY_LOCAL_PG17_BIN ?? "/home/ubuntu/reports/warehouse-fix-20261127-1452/tests/pg17-toolchain/installed/bin";
const safeEnv = { NODE_ENV: "test" as const, HOME: "/home/ubuntu", PATH: "/usr/bin:/bin", LANG: "C.UTF-8", LD_LIBRARY_PATH: `${bin}/../lib` };
const pg = (cmd: string, args: string[]) => execFileSync(join(bin, cmd), args, { env: safeEnv, encoding: "utf8", timeout: 30000 });
let pool: Pool | undefined, root = "", socket = "", started = false;
const trace: string[] = [];
const tables = [s.users, s.warehouses, s.packages, s.packageBoxes, s.activityLogs, s.adminRoles, s.adminRoleAssignments, s.mallOrders, s.mallOrderItems, s.mallFulfillmentGroups, s.systemSettings, s.shipments, s.wallets, s.transactions, s.payments, s.invoices, s.bankTransfers];
const financeTables = [s.shipments, s.wallets, s.transactions, s.payments, s.invoices, s.bankTransfers];
const dialect = new PgDialect();
function ddl(table: any, beforeShelf = false) {
  const c = getTableConfig(table);
  return `CREATE TABLE public."${c.name}" (${c.columns.filter(col => !beforeShelf || col.name !== "shelfLocation").map(col => {
    const t = col.getSQLType(), type = (col as any).enum ? "text" : t;
    let def = "";
    if (col.default !== undefined && t !== "serial") {
      if (col.default instanceof SQL) { const q = dialect.sqlToQuery(col.default); if (q.params.length) throw Error("UNSUPPORTED_SYNTHETIC_DEFAULT"); def = q.sql; }
      else if (typeof col.default === "number" || typeof col.default === "boolean") def = String(col.default);
      else def = `'${String(typeof col.default === "string" ? col.default : JSON.stringify(col.default)).replaceAll("'", "''")}'`;
    }
    return `"${col.name}" ${type}${col.primary ? " PRIMARY KEY" : ""}${col.notNull ? " NOT NULL" : ""}${def ? ` DEFAULT ${def}` : ""}`;
  }).join(",")})`;
}
const caller = (id = 30, role = "admin") => warehouseRouter.createCaller({ user: { id, role, email: "synthetic@invalid.test" }, req: { headers: {} }, res: {} } as any);
const at = new Date("2026-12-08T01:00:00Z");
async function pkg(id = 1) { return (await h.db.select().from(s.packages).where(eq(s.packages.id, id)))[0]; }
async function snapshot(ts = tables) { const out: any = {}; for (const table of ts) out[getTableConfig(table).name] = await h.db.select().from(table).orderBy(sameOrder()); return out; }
function sameOrder() { return sql`1`; }
async function unchanged(fn: () => Promise<unknown>, code?: string) { const before = await snapshot(); if (code) await expect(fn()).rejects.toMatchObject({ code }); else await expect(fn()).rejects.toThrow(); expect(await snapshot()).toEqual(before); expect(h.providers).toBe(0); }
async function cleanup() {
  h.db = null; h.staleRead = null;
  try { await pool?.end(); } finally {
    if (started) { pg("pg_ctl", ["-D", `${root}/data`, "-m", "fast", "-w", "stop"]); started = false; }
    if (root && existsSync(`${root}/data/postmaster.pid`)) throw Error("OWNED_INTAKE1209_PG_STILL_RUNNING");
    if (root && existsSync(`${root}/postgres.log`)) writeFileSync(`${notes}/backend-shelf-pg17-server-1209.log`, readFileSync(`${root}/postgres.log`));
    if (socket) rmSync(socket, { recursive: true, force: true }); if (root) rmSync(root, { recursive: true, force: true });
    console.log("INTAKE1209_PG17_STOPPED_CLEANED");
  }
}

describe("1209 shelf free-form input contract", () => {
  it("trims nonempty UTF-8 free-form locations and counts Unicode characters up to varchar80", () => {
    expect(warehouseShelfLocationSchema.parse("　A區 / 北牆 3層；臨時位 #2　")).toBe("A區 / 北牆 3層；臨時位 #2");
    expect(warehouseShelfLocationSchema.parse("架".repeat(80))).toHaveLength(80);
    expect(Array.from(warehouseShelfLocationSchema.parse("📦".repeat(80)))).toHaveLength(80);
    for (const value of ["", "　 ", "架".repeat(81), "📦".repeat(81), "A\n", "\tA", "A\u0000B", "A\u007fB", "A\u0085B", "A\u200bB", "A\u202eB", "A\u2028B"]) expect(warehouseShelfLocationSchema.safeParse(value).success).toBe(false);
    expect(warehouseShelfLocationSchema.safeParse(null).success).toBe(false);
  });
});

describe.skipIf(process.env.INTAKE1209_LOCAL_PG_QA !== "1")("1209 original tRPC / Drizzle / owned PostgreSQL17.9 shelf column", () => {
  beforeAll(async () => {
    if (!isAbsolute(bin) || process.env.DATABASE_URL || Object.keys(process.env).some(k => /^PG(HOST|PORT|DATABASE|USER|PASSWORD|SERVICE)/.test(k))) throw Error("INTAKE1209_LOCAL_BINARY_ONLY_NO_DATABASE_ENV");
    expect(pg("postgres", ["--version"]).trim()).toBe("postgres (PostgreSQL) 17.9");
    mkdirSync(notes, { recursive: true }); root = mkdtempSync("/tmp/intake1209-pg-"); socket = `${root}/s`;
    mkdirSync(socket, { mode: 0o700 }); const port = randomInt(20000, 55000);
    try {
      pg("initdb", ["-D", `${root}/data`, "-U", "ubuntu", "-A", "trust", "--no-locale", "--encoding=UTF8"]);
      pg("pg_ctl", ["-D", `${root}/data`, "-l", `${root}/postgres.log`, "-o", `-k ${socket} -p ${port} -c listen_addresses=''`, "-w", "start"]); started = true;
      pool = new Pool({ host: socket, port, user: "ubuntu", database: "postgres", ssl: false, max: 5, connectionTimeoutMillis: 3000, options: "-c statement_timeout=10000 -c lock_timeout=3000" });
      expect((await pool.query("SHOW listen_addresses")).rows[0].listen_addresses).toBe("");
      expect((await pool.query("SHOW server_version")).rows[0].server_version).toBe("17.9");
      for (const t of tables) await pool.query(ddl(t, t === s.packages));
      await pool.query(`INSERT INTO packages("trackingNumber","productName","userId") VALUES ('PRE-1209','old synthetic',10)`);
      const catalog = async () => (await pool!.query(`SELECT attname,atttypid,atttypmod,attnotnull,atthasdef FROM pg_attribute WHERE attrelid='public.packages'::regclass AND attnum>0 AND NOT attisdropped ORDER BY attnum`)).rows;
      const before = await catalog(), count = (await pool.query("SELECT count(*)::int n FROM packages")).rows[0].n;
      const indexes = (await pool.query("SELECT indexdef FROM pg_indexes WHERE tablename='packages' ORDER BY indexname")).rows;
      expect(before.some(r => r.attname === "shelfLocation")).toBe(false);
      const sql = readFileSync(`${ROOT}/../drafts/packages-shelfLocation-1209.sql`, "utf8");
      expect(sql).toBe('ALTER TABLE public.packages ADD COLUMN "shelfLocation" varchar(80);\n');
      await pool.query(sql);
      const after = await catalog(); expect(after.slice(0, -1)).toEqual(before);
      expect(after.at(-1)).toMatchObject({ attname: "shelfLocation", atttypmod: 84, attnotnull: false, atthasdef: false });
      expect((await pool.query("SELECT count(*)::int n,count(\"shelfLocation\")::int positions FROM packages")).rows).toEqual([{ n: count, positions: 0 }]);
      expect((await pool.query("SELECT indexdef FROM pg_indexes WHERE tablename='packages' ORDER BY indexname")).rows).toEqual(indexes);
      await expect(pool.query(sql)).rejects.toMatchObject({ code: "42701" });
      writeFileSync(`${notes}/backend-shelf-catalog-1209.json`, JSON.stringify({ version: "17.9", before, after, oldCount: count, oldPositionCount: 0, indexesUnchanged: true, listenAddresses: "", port, syntheticOnly: true }, null, 2) + "\n");
      await pool.query('CREATE UNIQUE INDEX synthetic_1209_tracking ON packages("trackingNumber")');
      h.db = drizzle(pool, { logger: { logQuery(query) { trace.push(query); } } });
      console.log("INTAKE1209_OWNED_PG17", JSON.stringify({ root, socket, port, version: "17.9", listenAddresses: "", productionAccess: false, realProviderCalls: 0 }));
    } catch (error) { await cleanup(); throw error; }
  }, 30000);
  afterAll(cleanup, 30000);
  beforeEach(async () => {
    h.staleRead = null; trace.length = 0;
    await pool!.query(`TRUNCATE ${tables.map(t => `public."${getTableConfig(t).name}"`).join(",")} RESTART IDENTITY CASCADE`);
    await h.db.insert(s.users).values([{ id: 10, openId: "SYN-OWNER-1209", role: "user", isActive: true }, { id: 30, openId: "SYN-ADMIN-1209", role: "admin", isActive: true }, { id: 31, openId: "SYN-STAFF-1209", role: "user", isActive: true, permissions: ["warehouse_find", "warehouse_scan", "warehouse_scope:1"] }]);
    await h.db.insert(s.warehouses).values([{ id: 1, code: "SYN1209", name: "Synthetic shelf warehouse", recipient: "Synthetic", phone: "0", address: "local only", isActive: true }, { id: 2, code: "SYN1209OTHER", name: "Synthetic other warehouse", recipient: "Synthetic", phone: "0", address: "local only", isActive: true }]);
    await h.db.insert(s.packages).values({ id: 1, trackingNumber: "SYN-1209-1", productName: "Synthetic item", userId: 10, warehouseId: 1, status: "PENDING", shelfLocation: "原架 2層", warehouseImages: ["https://synthetic.invalid/before.jpg"], createdAt: at, updatedAt: at });
    await h.db.insert(s.packageBoxes).values({ packageId: 1, boxNumber: 1, weight: 3, type: "general" });
    await h.db.insert(s.wallets).values({ userId: 10, balance: "900", points: "55" });
    await pool!.query("SELECT setval(pg_get_serial_sequence('packages','id'),1,true)");
    trace.length = 0;
  });

  it("ordinary shelf/status/photo/box/audits commit in original one transaction, return agrees", async () => {
    const beforeFinance = await snapshot(financeTables); trace.length = 0;
    const result = await caller(31, "user").scanIn({ packageId: 1, warehouseId: 1, shelfLocation: "  A區 / 北牆 3層  ", photoUrl: "https://synthetic.invalid/after.jpg", boxes: [{ boxNo: 1, length: 10, width: 20, height: 30, weight: 8 }, { boxNo: 2 }] });
    expect(result).toMatchObject({ success: true, shelfLocation: "A區 / 北牆 3層", warehouseId: 1 });
    expect(await pkg()).toMatchObject({ status: "RECEIVED", userId: 10, shelfLocation: result.shelfLocation, warehouseImages: ["https://synthetic.invalid/before.jpg", "https://synthetic.invalid/after.jpg"], arrivedBoxesJson: [{ boxNumber: 1, weight: 8, cbm: 0.006 }, { boxNumber: 2, weight: null, cbm: null }] });
    const logs = await h.db.select().from(s.activityLogs); expect(logs.map((l: any) => l.action)).toEqual(["SCAN_IN_PACKAGE", "RECEIVE_PACKAGE_WAREHOUSE"]);
    for (const l of logs) expect(JSON.parse(l.details)).toMatchObject({ warehouseId: 1, shelfLocation: result.shelfLocation });
    expect(trace.filter(q => q === "begin")).toHaveLength(1); expect(trace.filter(q => q === "commit")).toHaveLength(1);
    expect(trace.findIndex(q => q.includes('from "packages"') && q.includes("for update"))).toBeLessThan(trace.findIndex(q => q.includes('update "packages"')));
    expect(await snapshot(financeTables)).toEqual(beforeFinance); expect(h.providers).toBe(0);
  });
  it("omitted location preserves original and null locations, including force scan", async () => {
    expect(await caller().scanIn({ packageId: 1, warehouseId: 1 })).toMatchObject({ shelfLocation: "原架 2層" });
    expect((await pkg()).shelfLocation).toBe("原架 2層");
    await h.db.update(s.packages).set({ shelfLocation: null, status: "PENDING" }).where(eq(s.packages.id, 1));
    expect(await caller().scanIn({ packageId: 1, warehouseId: 1 })).toMatchObject({ shelfLocation: null });
    expect(await caller().scanIn({ packageId: 1, warehouseId: 1, forceIn: true })).toMatchObject({ shelfLocation: null });
  });
  it("unreported intake stays UNCLAIMED/userId0/no pricing with pending-review boxes and same position audit", async () => {
    const beforeFinance = await snapshot(financeTables); trace.length = 0;
    const result = await caller(31, "user").createAndScanIn({ trackingNumber: " SYN-1209-NEW ", warehouseId: 1, shelfLocation: "　臨時 / 照片待認領區　", photoUrl: "https://synthetic.invalid/new.jpg", boxes: [{ boxNo: 1, weight: 4 }, { boxNo: 2 }] });
    const row = await pkg(result.packageId); expect(row).toMatchObject({ status: "UNCLAIMED", userId: 0, billingCategory: null, shelfLocation: "臨時 / 照片待認領區", warehouseImages: ["https://synthetic.invalid/new.jpg"] });
    expect(result.shelfLocation).toBe(row.shelfLocation);
    expect(row.arrivedBoxesJson.map((b: any) => b.type)).toEqual(["pending_review", "pending_review"]);
    const [audit] = await h.db.select().from(s.activityLogs); expect(audit.action).toBe("CREATE_AND_SCAN_IN"); expect(JSON.parse(audit.details)).toMatchObject({ shelfLocation: row.shelfLocation, warehouseId: 1, assignedUserId: null });
    expect(trace.filter(q => q === "begin")).toHaveLength(1); expect(await snapshot(financeTables)).toEqual(beforeFinance);
    await unchanged(() => caller().scanIn({ packageId: result.packageId, warehouseId: 1, forceIn: true, shelfLocation: "fake" }), "PRECONDITION_FAILED");
  });
  it("late second original audit SQL failure rolls back location/status/photo/boxes/all earlier audit", async () => {
    await pool!.query(`CREATE FUNCTION synthetic_late_audit_1209() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='RECEIVE_PACKAGE_WAREHOUSE' THEN RAISE EXCEPTION 'SYNTHETIC_LATE_SQL_1209'; END IF; RETURN NEW; END $$; CREATE TRIGGER synthetic_late_1209 BEFORE INSERT ON activity_logs FOR EACH ROW EXECUTE FUNCTION synthetic_late_audit_1209()`);
    try { await unchanged(() => caller().scanIn({ packageId: 1, warehouseId: 1, shelfLocation: "rollback", photoUrl: "https://synthetic.invalid/rollback.jpg", boxes: [{ boxNo: 1, weight: 8 }] })); expect(trace).toContain("rollback"); }
    finally { await pool!.query("DROP TRIGGER synthetic_late_1209 ON activity_logs; DROP FUNCTION synthetic_late_audit_1209()"); }
  });
  it("late unclaimed audit SQL failure rolls back newly inserted package, boxes and position", async () => {
    await pool!.query(`CREATE FUNCTION synthetic_new_audit_1209() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='CREATE_AND_SCAN_IN' THEN RAISE EXCEPTION 'SYNTHETIC_NEW_SQL_1209'; END IF; RETURN NEW; END $$; CREATE TRIGGER synthetic_new_1209 BEFORE INSERT ON activity_logs FOR EACH ROW EXECUTE FUNCTION synthetic_new_audit_1209()`);
    try { await unchanged(() => caller().createAndScanIn({ trackingNumber: "SYN-FAIL-1209", warehouseId: 1, shelfLocation: "rollback", photoUrl: "https://synthetic.invalid/new-fail.jpg", boxes: [{ boxNo: 1, weight: 8 }] })); }
    finally { await pool!.query("DROP TRIGGER synthetic_new_1209 ON activity_logs; DROP FUNCTION synthetic_new_audit_1209()"); }
  });
  it("warehouse mismatch, revoked persisted actor, wrong scope and stale revision never write", async () => {
    await unchanged(() => caller().scanIn({ packageId: 1, warehouseId: 2, shelfLocation: "fake" }), "BAD_REQUEST");
    await h.db.update(s.users).set({ permissions: ["warehouse_scan", "warehouse_scope:2"] }).where(eq(s.users.id, 31));
    await unchanged(() => caller(31, "user").scanIn({ packageId: 1, warehouseId: 1, shelfLocation: "fake" }), "FORBIDDEN");
    await unchanged(() => caller(31, "user").createAndScanIn({ trackingNumber: "SYN-BAD-SCOPE", warehouseId: 1, shelfLocation: "fake" }), "FORBIDDEN");
    await h.db.update(s.users).set({ isActive: false }).where(eq(s.users.id, 30));
    await unchanged(() => caller().scanIn({ packageId: 1, warehouseId: 1, shelfLocation: "fake" }), "FORBIDDEN");
    await h.db.update(s.users).set({ isActive: true }).where(eq(s.users.id, 30));
    h.staleRead = { ...await pkg(), updatedAt: new Date("2026-12-01T00:00:00Z") };
    await unchanged(() => caller().scanIn({ packageId: 1, warehouseId: 1, shelfLocation: "fake" }), "CONFLICT");
  });
  it.each([{ status: "PENDING_INFO" }, { status: "PENDING_REVIEW" }, { claimReviewStatus: "pending_info" }, { claimReviewStatus: "pending_review" }, { shipmentId: 7 }, { status: "IN_SHIPMENT" }])("shelf never bypasses original claim/fulfillment guard %j", async patch => {
    await h.db.update(s.packages).set(patch).where(eq(s.packages.id, 1));
    await unchanged(() => caller().scanIn({ packageId: 1, warehouseId: 1, shelfLocation: "fake", forceIn: true }));
  });
  it("invalid mall source remains rejected and financial tables never receive writes", async () => {
    await h.db.update(s.packages).set({ sourceOrderId: 70, sourceOrderItemId: 71 }).where(eq(s.packages.id, 1));
    await unchanged(() => caller().scanIn({ packageId: 1, warehouseId: 1, shelfLocation: "fake" }), "CONFLICT");
    expect(trace.filter(q => /^(insert into|update|delete from) "(payments|wallets|transactions|invoices|bank_transfers|shipments)"/.test(q))).toEqual([]);
  });
  it("valid historical mall source keeps original parent locks, immutable source and payment eligibility", async () => {
    await h.db.insert(s.mallOrders).values({ id: 70, orderNo: "SYN-MALL1209", userId: 10, idempotencyKey: "SYN-MALL1209", requestHash: "a".repeat(64), paymentStatus: "APPROVED", amount: "100", invoiceSnapshot: {} as any });
    await h.db.insert(s.mallFulfillmentGroups).values({ id: 72, orderId: 70, deliveryMode: "WAREHOUSE", warehouseId: 1, saleMode: "IN_STOCK", warehouseSnapshot: { id: 1 } as any, status: "FULFILLED", extraChargeStatus: "NOT_REQUIRED" });
    await h.db.insert(s.mallOrderItems).values({ id: 71, orderId: 70, groupId: 72, productId: 73, skuId: 74, quantity: 1, deliveryMode: "WAREHOUSE", saleMode: "IN_STOCK", warehouseId: 1, unitPrice: "100", lineTotal: "100", snapshot: { warehouse: { id: 1 }, productName: "Synthetic item", skuCode: "SYN-SKU1209" } as any, fulfilledAt: at, packageId: 1, trackingNumber: "SYN-1209-1" });
    await h.db.update(s.packages).set({ sourceOrderId: 70, sourceOrderItemId: 71, modelNumber: "SYN-SKU1209" }).where(eq(s.packages.id, 1));
    const finance = await snapshot(financeTables), sourceBefore = await snapshot([s.mallOrders, s.mallFulfillmentGroups, s.mallOrderItems]); trace.length = 0;
    expect(await caller().scanIn({ packageId: 1, warehouseId: 1, shelfLocation: "商城原架 A1" })).toMatchObject({ success: true, shelfLocation: "商城原架 A1" });
    expect(await snapshot([s.mallOrders, s.mallFulfillmentGroups, s.mallOrderItems])).toEqual(sourceBefore);
    expect(await snapshot(financeTables)).toEqual(finance);
    const lock = (table: string) => trace.findIndex(q => q.includes(`from "${table}"`) && q.includes("for update"));
    expect(lock("mall_orders")).toBeLessThan(lock("mall_fulfillment_groups"));
    expect(lock("mall_fulfillment_groups")).toBeLessThan(lock("mall_order_items"));
    expect(lock("mall_order_items")).toBeLessThan(lock("packages"));
    await h.db.update(s.mallOrders).set({ paymentStatus: "PENDING" }).where(eq(s.mallOrders.id, 70));
    await unchanged(() => caller().scanIn({ packageId: 1, warehouseId: 1, forceIn: true, shelfLocation: "forged" }), "CONFLICT");
  });
  it("free-form UTF8 persists 80 characters, DB rejects 81, both routes reject empty/control/long input", async () => {
    const value = "架".repeat(80); await caller().scanIn({ packageId: 1, warehouseId: 1, shelfLocation: value }); expect((await pkg()).shelfLocation).toBe(value);
    await expect(pool!.query('UPDATE packages SET "shelfLocation"=$1 WHERE id=1', ["架".repeat(81)])).rejects.toMatchObject({ code: "22001" });
    for (const shelfLocation of ["　 ", "架".repeat(81), "A\n", "A\u0000", null]) {
      await unchanged(() => caller().scanIn({ packageId: 1, warehouseId: 1, shelfLocation } as any), "BAD_REQUEST");
      await unchanged(() => caller().createAndScanIn({ trackingNumber: "SYN-INVALID-1209", warehouseId: 1, shelfLocation } as any), "BAD_REQUEST");
    }
    await unchanged(() => caller().createAndScanIn({ trackingNumber: "SYN-DIRECT-1209", warehouseId: 1, shelfLocation: "A", userId: 10 }), "FORBIDDEN");
    await unchanged(() => caller().createAndScanIn({ trackingNumber: "SYN-DIRECT-1209", warehouseId: 1, shelfLocation: "A", billingCategory: "general" }), "FORBIDDEN");
  });
  it("scanLookup/findByTracking/customer detail/todayHistory/authoritative find show nullable saved location", async () => {
    await caller().scanIn({ packageId: 1, warehouseId: 1, shelfLocation: " A區北牆 1層 " });
    expect(await caller().scanLookup({ trackingNo: "SYN-1209-1", warehouseId: 1 })).toMatchObject({ found: true, pkg: { shelfLocation: "A區北牆 1層" } });
    expect(await caller().findByTracking({ trackingNo: "1209-1", warehouseId: 1 })).toMatchObject({ found: true, pkg: { shelfLocation: "A區北牆 1層" } });
    expect((await caller().todayHistory({ warehouseId: 1 })).data[0]).toMatchObject({ shelfLocation: "A區北牆 1層" });
    const member = packagesRouter.createCaller({ user: { id: 10, role: "user" }, req: { headers: {} }, res: {} } as any);
    expect(await member.getById({ id: 1 })).toMatchObject({ shelfLocation: "A區北牆 1層" });
    const service = createWarehouseCompletionService({ transaction: fn => h.db.transaction(fn) });
    expect((await service.searchPackages(31, { warehouseId: 1, keyword: "SYN-1209-1", field: "tracking", page: 1, limit: 20 })).data[0]).toMatchObject({ shelfLocation: "A區北牆 1層" });
    await h.db.update(s.packages).set({ shelfLocation: null }).where(eq(s.packages.id, 1));
    expect((await service.searchPackages(31, { warehouseId: 1, keyword: "SYN-1209-1", field: "tracking", page: 1, limit: 20 })).data[0].shelfLocation).toBeNull();
  });
});
