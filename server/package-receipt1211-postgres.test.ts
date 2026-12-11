import { randomInt } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { SQL } from "drizzle-orm";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import { packages, type InsertPackage } from "../drizzle/schema";
vi.mock("./_core/env", () => ({ ENV: {} }));
import { packageListTestHelpers, type PackagesByUserListOptions } from "./db";
import { shippablePackagePredicate } from "./services/packageStatus";
import { isShippablePackageStatus } from "../shared/packageStatus";

// Existing owned-PG17 fixture pattern, never an application URL/pool.
const base = "/home/ubuntu/reports/package-status-count-20261211-1105/artifacts";
const tools = "/home/ubuntu/reports/warehouse-fix-20261127-1452/tests/pg17-toolchain/installed/bin";
const safeEnv = { HOME: "/home/ubuntu", PATH: "/usr/bin:/bin", LD_LIBRARY_PATH: `${tools}/../lib`, LANG: "C.UTF-8" };
const pg = (cmd: string, args: string[]) => execFileSync(`${tools}/${cmd}`, args, { env: safeEnv, encoding: "utf8", timeout: 30000 });
let pool: Pool | undefined, db: ReturnType<typeof drizzle>, root = "", socket = "", started = false;
const clientClosed: Promise<void>[] = [];
const trace: Array<{ sql: string; params: unknown[] }> = [];
const dialect = new PgDialect();
const quote = (v: string) => `'${v.replaceAll("'", "''")}'`;
function ddl() {
  // Real package column names/types/defaults; no migration or production DDL.
  return `CREATE TABLE packages (${getTableConfig(packages).columns.map(col => {
    const type = col.getSQLType(); let def = "";
    if (col.default !== undefined && type !== "serial") {
      if (col.default instanceof SQL) { const q = dialect.sqlToQuery(col.default); if (q.params.length) throw Error("RECEIPT1211_DDL_DEFAULT_PARAMS"); def = q.sql; }
      else if (typeof col.default === "number" || typeof col.default === "boolean") def = String(col.default);
      else def = quote(typeof col.default === "string" ? col.default : JSON.stringify(col.default));
    }
    return `"${col.name}" ${type}${col.primary ? " PRIMARY KEY" : ""}${col.notNull ? " NOT NULL" : ""}${def ? ` DEFAULT ${def}` : ""}`;
  }).join(",")})`;
}
function row(id: number, patch: Partial<InsertPackage> = {}): InsertPackage {
  return { id, userId: 11, trackingNumber: `SYNTHETIC-RECEIPT1211-${id}`, productName: "Synthetic receipt", quantity: 1,
    status: "PENDING", shipmentId: null, claimReviewStatus: null, billingCategory: null, arrivedBoxesJson: null,
    createdAt: new Date("2026-12-11T02:00:00Z"), updatedAt: new Date("2026-12-11T02:00:00Z"), ...patch };
}
const rollback = new Error("RECEIPT1211_EXPECTED_OUTER_ROLLBACK");
async function localTest(rows: InsertPackage[], fn: (tx: Parameters<typeof packageListTestHelpers.query>[0]) => Promise<void>) {
  try {
    await db.transaction(async tx => {
      await tx.insert(packages).values(rows);
      const before = await tx.select().from(packages).orderBy(packages.id);
      trace.length = 0;
      await fn(tx);
      const after = await tx.select().from(packages).orderBy(packages.id);
      expect(after).toEqual(before); // no package writer/normalization side effects
      expect(trace.every(q => /^select\b/i.test(q.sql.trim()))).toBe(true);
      throw rollback;
    });
  } catch (error) { if (error !== rollback) throw error; }
  expect((await pool!.query("SELECT count(*)::int AS n FROM packages")).rows[0].n).toBe(0);
}
const query = (tx: Parameters<typeof packageListTestHelpers.query>[0], opts?: PackagesByUserListOptions) => packageListTestHelpers.query(tx, 11, opts);
async function cleanup() {
  try { await pool?.end(); await Promise.all(clientClosed); }
  finally {
    if (started) { pg("pg_ctl", ["-D", `${root}/data`, "-m", "fast", "-w", "stop"]); started = false; }
    if (root && existsSync(`${root}/data/postmaster.pid`)) throw Error("RECEIPT1211_OWNED_PG_STILL_RUNNING");
    if (socket) rmSync(socket, { recursive: true, force: true });
    if (root) rmSync(root, { recursive: true, force: true });
    console.log("RECEIPT1211_OWNED_PG_STOPPED_CLEANED");
  }
}

describe.skipIf(process.env.RECEIPT1211_LOCAL_PG_QA !== "1")("receipt1211 real Drizzle / owned PostgreSQL 17.9 / original shipping predicate", () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL) throw Error("RECEIPT1211_GENERIC_DATABASE_URL_FORBIDDEN");
    root = mkdtempSync(`${base}/backend1211-owned-pg-`); socket = mkdtempSync("/tmp/receipt1211-");
    expect(pg("postgres", ["--version"]).trim()).toBe("postgres (PostgreSQL) 17.9");
    const port = randomInt(20000, 55000);
    try {
      pg("initdb", ["-D", `${root}/data`, "-U", "ubuntu", "-A", "trust", "--no-locale", "--encoding=UTF8"]);
      pg("pg_ctl", ["-D", `${root}/data`, "-l", `${root}/postgres.log`, "-o", `-k ${socket} -p ${port} -c listen_addresses=''`, "-w", "start"]); started = true;
      pool = new Pool({ host: socket, port, user: "ubuntu", database: "postgres", ssl: false, max: 1, options: "-c statement_timeout=10000 -c lock_timeout=3000", connectionTimeoutMillis: 3000 });
      pool.on("connect", client => { clientClosed.push(new Promise<void>(resolve => client.once("end", resolve))); });
      expect((await pool.query("SHOW listen_addresses")).rows[0].listen_addresses).toBe("");
      expect((await pool.query("SHOW server_version")).rows[0].server_version).toBe("17.9");
      await pool.query(ddl()); db = drizzle(pool, { logger: { logQuery(sql, params) { trace.push({ sql, params }); } } });
      console.log("RECEIPT1211_OWNED_PG", JSON.stringify({ version: "17.9", socket, port, listenAddresses: "", productionAccess: false, providerCalls: 0 }));
    } catch (error) { await cleanup(); throw error; }
  }, 30000);
  afterAll(cleanup, 30000);

  it("received exact status/review matrix includes unpriced but excludes incomplete, unknown, rejected and bound/foreign", async () => {
    const reviews = [null, "approved", "pending_info", "pending_review", "unknown", "rejected", ""];
    const rows = ["RECEIVED", "ARRIVED", "PENDING", "PENDING_INFO", "PENDING_REVIEW", "RETURNED", "SHIPPED"].flatMap((status, i) => reviews.map((claimReviewStatus, j) => row(i * 10 + j + 1, { status, claimReviewStatus })));
    rows.push(row(100, { status: "RECEIVED", userId: 22 }), row(101, { status: "ARRIVED", claimReviewStatus: "approved", shipmentId: 684 }), row(102, { status: "RECEIVED", shipmentId: 684 }));
    await localTest(rows, async tx => {
      expect((await query(tx, { quickFilter: "received" })).data.map(r => r.id)).toEqual([12, 2, 1]);
      expect((await query(tx, { quickFilter: "received" })).total).toBe(3);
      expect((await query(tx, { quickFilter: "pending_receipt" })).total).toBe(7);
    });
  });
  it.each(["pending_receipt", "received"] as const)("%s original Taiwan day boundaries + owner/search/linked WHERE drive rows and total before pagination", async quickFilter => {
    const status = quickFilter === "received" ? "RECEIVED" : "PENDING", shared = { status, productName: "needle" };
    const rows = Array.from({ length: 31 }, (_, i) => row(i + 1, shared));
    rows.push(row(100, { ...shared, createdAt: new Date("2026-12-10T15:59:59.999Z") }), row(101, { ...shared, createdAt: new Date("2026-12-10T16:00:00Z") }),
      row(102, { ...shared, createdAt: new Date("2026-12-11T15:59:59.999Z") }), row(103, { ...shared, createdAt: new Date("2026-12-11T16:00:00Z") }),
      row(104, { ...shared, shipmentId: 684 }), row(105, { ...shared, userId: 22 }), row(106, { status, productName: "no match" }));
    rows.push(...Array.from({ length: 40 }, (_, i) => row(200 + i, { ...shared, status: "SHIPPED" })));
    await localTest(rows, async tx => {
      const opts = { quickFilter, search: "NeEdLe", dateFrom: "2026-12-11", dateTo: "2026-12-11", page: 2, limit: 20, noShipment: false };
      const result = await query(tx, opts);
      expect(result.data.map(r => r.id)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 101]);
      expect(result).toMatchObject({ total: 33, page: 2, limit: 20, hasMore: false });
      const [list, count] = trace;
      expect(list.sql.split(" where ")[1].split(" order by ")[0]).toBe(count.sql.split(" where ")[1]);
      expect(list.params.slice(0, -2)).toEqual(count.params); expect(list.params.slice(-2)).toEqual([20, 20]);
      expect(count.sql).not.toMatch(/limit|offset/i); expect(count.params[0]).toBe(11);
      expect(await query(tx, { ...opts, page: 1 })).toMatchObject({ total: 33, hasMore: true });
      expect(await query(tx, { ...opts, page: 3 })).toMatchObject({ total: 33, data: [], hasMore: false });
    });
  });
  it.each(["trackingNumber", "productName", "modelNumber", "spec"] as const)("both filters retain actual PG escaped ILIKE for %s", async field => {
    const rows = ["PENDING", "RECEIVED"].flatMap((status, i) => [row(i * 10 + 1, { status, [field]: "SYN-Needle%_\\END" }), row(i * 10 + 2, { status, [field]: "syn-needlexxxEND" })]);
    await localTest(rows, async tx => { for (const quickFilter of ["pending_receipt", "received"] as const) expect((await query(tx, { quickFilter, search: " nEeDlE%_\\ " })).total).toBe(1); });
  });
  it("source-linked packages stay visible to new filters; pending_info keeps its original source exclusion", async () => localTest([
    row(1, { sourceOrderId: 71, sourceOrderItemId: 72 }), row(2, { status: "RECEIVED", sourceOrderId: 73, sourceOrderItemId: 74 }),
    row(3, { status: "PENDING_INFO" }), row(4, { status: "PENDING_INFO", sourceOrderId: 75 }), row(5, { status: "PENDING_INFO", sourceOrderItemId: 76 }),
    row(6, { status: "SHIPPED", shipmentId: 684 }), row(7, { userId: 22 }),
  ], async tx => {
    expect((await query(tx, { quickFilter: "pending_receipt" })).data.map(r => r.id)).toEqual([1]);
    expect((await query(tx, { quickFilter: "received" })).data.map(r => r.id)).toEqual([2]);
    expect((await query(tx, { quickFilter: "pending_info" })).data.map(r => r.id)).toEqual([3]);
    expect((await query(tx)).total).toBe(6);
    expect((await query(tx, { status: "PENDING", noShipment: true })).data.map(r => r.id)).toEqual([1]);
  }));
  it("status intersection retains approved ARRIVED without rewriting raw historical status", async () => localTest([
    row(1, { status: "RECEIVED" }), row(2, { status: "ARRIVED", claimReviewStatus: "approved" }), row(3, { status: "ARRIVED" }),
  ], async tx => {
    expect((await query(tx, { quickFilter: "received", status: "RECEIVED" })).data.map(r => r.id)).toEqual([2, 1]);
    expect((await query(tx, { quickFilter: "received", status: "ARRIVED" })).data.map(r => r.id)).toEqual([2, 1]);
    expect((await query(tx, { quickFilter: "received", status: "PENDING" })).total).toBe(0);
    expect((await query(tx, { status: "RECEIVED" })).total).toBe(3); // preserve legacy general status alias
  }));
  it("received is not ready_to_ship: unchanged kernel still enforces pricing/reviews/boxes and retains RETURNED", async () => localTest([
    row(1, { status: "RECEIVED" }), row(2, { status: "RECEIVED", billingCategory: "general" }),
    row(3, { status: "ARRIVED", claimReviewStatus: "approved" }), row(4, { status: "ARRIVED", claimReviewStatus: "approved", billingCategory: "general" }),
    row(5, { status: "RETURNED", billingCategory: "general" }), row(6, { status: "RECEIVED", billingCategory: "general", claimReviewStatus: "pending_review" }),
    row(7, { status: "RECEIVED", billingCategory: "general", arrivedBoxesJson: [{ type: "pending_review" }] }),
    row(8, { status: "RECEIVED", billingCategory: "general", shipmentId: 684 }), row(9, { status: "ARRIVED", billingCategory: "general" }),
    row(10, { status: "PENDING_INFO", billingCategory: "general", claimReviewStatus: "approved" }),
  ], async tx => {
    expect((await query(tx, { quickFilter: "received" })).data.map(r => r.id)).toEqual([7, 4, 3, 2, 1]);
    const ready = await query(tx, { quickFilter: "ready_to_ship" }); expect(ready.data.map(r => r.id)).toEqual([5, 4, 2]);
    expect((await tx.select().from(packages).where(shippablePackagePredicate())).map(r => r.id).sort((a, b) => a - b)).toEqual([2, 4, 5]);
    expect((await tx.select().from(packages)).filter(isShippablePackageStatus).map(r => r.id).sort((a, b) => a - b)).toEqual([2, 4, 5]);
  }));
  it("original ready_to_ship pricing predicate retains filtering-before-pagination and total", async () => {
    const rows = Array.from({ length: 27 }, (_, i) => row(i + 1, { status: i % 2 ? "RETURNED" : "RECEIVED", billingCategory: "general" }));
    rows.push(...Array.from({ length: 40 }, (_, i) => row(100 + i, { status: "RECEIVED", billingCategory: null })));
    await localTest(rows, async tx => {
      const result = await query(tx, { quickFilter: "ready_to_ship", page: 2, limit: 20 });
      expect(result).toMatchObject({ total: 27, hasMore: false }); expect(result.data.map(r => r.id)).toEqual([7, 6, 5, 4, 3, 2, 1]);
    });
  });
});
