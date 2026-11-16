import { createRequire } from "node:module";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { mallOrderNumberCounters } from "../drizzle/schema";
import { formatMallOrderNo, mallTaipeiMinute } from "../shared/mallV397Checkout";
import { allocateMallOrderNo, insertOrderWithFsNumber } from "./services/mallOrderNumbers";
import type { Tx } from "./services/mallCore";
const io = vi.hoisted(() => ({ getDb: vi.fn(() => { throw new Error("FS_UNCONFIGURED_DB_FORBIDDEN"); }), withTransaction: vi.fn(() => { throw new Error("FS_UNCONFIGURED_TX_FORBIDDEN"); }) }));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => io);
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
/** Executes actual Drizzle counter SQL and real SQLite transactions/savepoints OFFLINE.
 * Concurrent transactions are serialized by the adapter, not claimed as PG row-lock proof.
 * The authorized PG suite separately verifies independent-connection UPSERT concurrency. */
class CounterClient {
  sqlite = new DatabaseSync(":memory:");
  calls: { text: string; params: unknown[] }[] = [];
  private tail = Promise.resolve();
  constructor() {
    this.sqlite.exec('CREATE TABLE mall_order_number_counters ("taipeiMinute" TEXT PRIMARY KEY, "lastSequence" INTEGER NOT NULL, "updatedAt" TEXT NOT NULL)');
    this.sqlite.exec('CREATE TABLE fixture_orders ("orderNo" TEXT PRIMARY KEY)');
    this.sqlite.exec('CREATE TABLE fixture_shipments ("shipmentNo" TEXT PRIMARY KEY)');
  }
  async query(config: { text: string; rowMode?: string } | string, params: unknown[] = []) {
    const text = typeof config === "string" ? config : config.text;
    this.calls.push({ text, params });
    if (/^(SAVEPOINT|ROLLBACK TO SAVEPOINT|RELEASE SAVEPOINT) mall_fs_insert$/.test(text)) {
      this.sqlite.exec(text); return { rows: [], rowCount: 0 };
    }
    if (!text.startsWith('insert into "mall_order_number_counters"')) throw new Error(`FS_UNCONFIGURED_SQL: ${text}`);
    const statement = this.sqlite.prepare(text.replace(/\$(\d+)/g, "?$1"));
    statement.setReadBigInts(true);
    const rows = statement.all(Object.fromEntries(params.map((value, i) => [String(i + 1), value instanceof Date ? value.toISOString() : value as string | bigint])));
    return { rows: typeof config !== "string" && config.rowMode === "array" ? rows.map(row => [row.lastSequence]) : rows, rowCount: rows.length };
  }
  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    let release = () => {};
    const prior = this.tail;
    this.tail = new Promise<void>(resolve => { release = resolve; });
    await prior;
    this.sqlite.exec("BEGIN");
    try { const result = await fn(); this.sqlite.exec("COMMIT"); return result; }
    catch (error) { this.sqlite.exec("ROLLBACK"); throw error; }
    finally { release(); }
  }
  counters() {
    const statement = this.sqlite.prepare('SELECT "taipeiMinute", "lastSequence" FROM mall_order_number_counters ORDER BY "taipeiMinute"');
    statement.setReadBigInts(true); return statement.all();
  }
  seed(dayKey: string, sequence: bigint) { this.sqlite.prepare('INSERT INTO mall_order_number_counters VALUES (?, ?, ?)').run(dayKey, sequence, "2026-11-16T00:00:00Z"); }
}
let client: CounterClient, tx: Tx;
const at = new Date("2026-11-16T17:39:00Z");
const later = new Date("2026-11-16T17:45:00Z");
beforeEach(() => {
  const forbidden = (): never => { throw new Error("FS_EXTERNAL_IO_FORBIDDEN"); };
  vi.spyOn(Socket.prototype, "connect").mockImplementation(forbidden);
  vi.spyOn(tls, "connect").mockImplementation(forbidden);
  for (const transport of [http, https]) {
    vi.spyOn(transport, "request").mockImplementation(forbidden);
    vi.spyOn(transport, "get").mockImplementation(forbidden);
  }
  vi.stubGlobal("fetch", forbidden);
  io.getDb.mockClear(); io.withTransaction.mockClear();
  client = new CounterClient(); tx = drizzle(client as unknown as Pool) as unknown as Tx;
});
afterEach(() => {
  expect(io.getDb).not.toHaveBeenCalled(); expect(io.withTransaction).not.toHaveBeenCalled();
  client.sqlite.close();
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});
const allocate = (date: Date) => client.transaction(() => allocateMallOrderNo(tx, date));

describe("V397 FS Taipei daily natural sequence from 588", () => {
  it("exact requested examples preserve order minute but share one canonical day key", async () => {
    expect(await allocate(at)).toBe("FS202611170139-588");
    expect(await allocate(later)).toBe("FS202611170145-589");
    expect(client.counters()).toEqual([{ taipeiMinute: "202611170000", lastSequence: BigInt(589) }]);
    expect(client.calls.map(call => call.params.slice(0, 2))).toEqual([["202611170000", BigInt(588)], ["202611170000", BigInt(588)]]);
    expect(client.calls.every(call => call.text.includes('on conflict ("taipeiMinute") do update set "lastSequence" = "mall_order_number_counters"."lastSequence" + 1') && call.text.includes('returning "lastSequence"'))).toBe(true);
  });
  it("same-minute distinct orders start 588 then 589, never padded", async () => {
    expect(await allocate(at)).toBe("FS202611170139-588");
    expect(await allocate(at)).toBe("FS202611170139-589");
  });
  it("UTC midnight is NOT Taipei midnight and does not reset", async () => {
    expect(await allocate(new Date("2026-11-16T23:59:59Z"))).toBe("FS202611170759-588");
    expect(await allocate(new Date("2026-11-17T00:00:00Z"))).toBe("FS202611170800-589");
    expect(client.counters()).toHaveLength(1);
  });
  it("Taipei midnight resets to 588 and both days remain independent", async () => {
    expect(await allocate(new Date("2026-11-16T15:59:59.999Z"))).toBe("FS202611162359-588");
    expect(await allocate(new Date("2026-11-16T16:00:00Z"))).toBe("FS202611170000-588");
    expect(await allocate(new Date("2026-11-16T16:01:00Z"))).toBe("FS202611170001-589");
    expect(client.counters()).toEqual([{ taipeiMinute: "202611160000", lastSequence: BigInt(588) }, { taipeiMinute: "202611170000", lastSequence: BigInt(589) }]);
  });
  it("month/year rollover uses Taipei date, not UTC date", async () => {
    expect(await allocate(new Date("2026-12-31T15:59:59Z"))).toBe("FS202612312359-588");
    expect(await allocate(new Date("2026-12-31T16:00:00Z"))).toBe("FS202701010000-588");
  });
  it("concurrent distinct cross-minute requests increment one offline serialized day", async () => {
    expect(await Promise.all([allocate(at), allocate(later)])).toEqual(["FS202611170139-588", "FS202611170145-589"]);
    expect(client.counters()).toEqual([{ taipeiMinute: "202611170000", lastSequence: BigInt(589) }]);
  });
  it("old minute counters, old FS order strings and LH shipment strings are untouched", async () => {
    client.seed("202611170139", BigInt(3));
    client.sqlite.prepare('INSERT INTO fixture_orders VALUES (?)').run("FS202611170139-0001");
    client.sqlite.prepare('INSERT INTO fixture_shipments VALUES (?)').run("LH20261117001");
    expect(await allocate(at)).toBe("FS202611170139-588");
    expect(client.counters()).toEqual([{ taipeiMinute: "202611170000", lastSequence: BigInt(588) }, { taipeiMinute: "202611170139", lastSequence: BigInt(3) }]);
    expect(client.sqlite.prepare('SELECT * FROM fixture_orders').all()).toEqual([{ orderNo: "FS202611170139-0001" }]);
    expect(client.sqlite.prepare('SELECT * FROM fixture_shipments').all()).toEqual([{ shipmentNo: "LH20261117001" }]);
  });
  it("natural four/five-digit growth and bigint precision are retained", async () => {
    client.seed("202611170000", BigInt(998));
    expect(await allocate(at)).toBe("FS202611170139-999");
    expect(await allocate(later)).toBe("FS202611170145-1000");
    client.sqlite.prepare('UPDATE mall_order_number_counters SET "lastSequence"=?').run(BigInt(9999));
    expect(await allocate(later)).toBe("FS202611170145-10000");
    expect(formatMallOrderNo("202611170139", BigInt("9007199254740993"))).toBe("FS202611170139-9007199254740993");
  });
  it("first failed transaction rolls back counter; next minute can still allocate 588", async () => {
    const failure = new Error("FS_SYNTHETIC_FAILURE");
    await expect(client.transaction(async () => { await allocateMallOrderNo(tx, at); throw failure; })).rejects.toBe(failure);
    expect(client.counters()).toEqual([]);
    expect(await allocate(later)).toBe("FS202611170145-588");
  });
  it("failure on existing day restores last committed sequence", async () => {
    await allocate(at);
    await expect(client.transaction(async () => { await allocateMallOrderNo(tx, later); throw new Error("FS_ROLLBACK"); })).rejects.toThrow("FS_ROLLBACK");
    expect(client.counters()[0].lastSequence).toBe(BigInt(588));
    expect(await allocate(later)).toBe("FS202611170145-589");
  });
  it("unique FS collision retries next sequence outside actual insert savepoint", async () => {
    client.sqlite.prepare('INSERT INTO fixture_orders VALUES (?)').run("FS202611170139-588");
    const inserted = await client.transaction(() => insertOrderWithFsNumber(tx, at, async number => {
      try { client.sqlite.prepare('INSERT INTO fixture_orders VALUES (?)').run(number); }
      catch (cause) { throw Object.assign(new Error("SYNTHETIC_ORDER_NO_UNIQUE", { cause }), { code: "23505", constraint: "mallOrders_orderNo_unique" }); }
      return number;
    }));
    expect(inserted).toBe("FS202611170139-589");
    expect(client.counters()[0].lastSequence).toBe(BigInt(589));
    expect(client.calls.filter(call => call.text === "ROLLBACK TO SAVEPOINT mall_fs_insert")).toHaveLength(1);
  });
  it("five collisions are bounded and outer failure rolls back all allocations", async () => {
    await expect(client.transaction(() => insertOrderWithFsNumber(tx, at, async () => {
      throw { cause: { code: "23505", constraint: "mallOrders_orderNo_unique" } };
    }))).rejects.toThrow("FS_SEQUENCE_CONFLICT_RETRY_REQUIRED");
    expect(client.calls.filter(call => call.text === "SAVEPOINT mall_fs_insert")).toHaveLength(5);
    expect(client.counters()).toEqual([]);
  });
  it("unrelated uniqueness failure never retries and rolls back allocation", async () => {
    const failure = { code: "23505", constraint: "different_unique" };
    await expect(client.transaction(() => insertOrderWithFsNumber(tx, at, async () => { throw failure; }))).rejects.toBe(failure);
    expect(client.calls.filter(call => call.text === "SAVEPOINT mall_fs_insert")).toHaveLength(1);
    expect(client.counters()).toEqual([]);
  });
  it("invalid time is rejected before counter SQL", async () => {
    await expect(allocate(new Date("invalid"))).rejects.toThrow("TIME_INVALID");
    expect(client.calls).toEqual([]);
  });
  it.each(["0", "0588", "-588", "1.5", "1e3", "9223372036854775808"])("rejects invalid natural bigint sequence %s", sequence => {
    expect(() => formatMallOrderNo("202611170139", sequence)).toThrow("FS_SEQUENCE_INVALID");
  });
  it("dedicated fail-closed mocks block HTTP/TCP/TLS external IO before network access", () => {
    expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined();
    expect(() => fetch("https://provider.invalid/")).toThrow("FS_EXTERNAL_IO_FORBIDDEN");
    expect(() => http.request("http://provider.invalid/")).toThrow("FS_EXTERNAL_IO_FORBIDDEN");
    expect(() => https.get("https://provider.invalid/")).toThrow("FS_EXTERNAL_IO_FORBIDDEN");
    expect(() => new Socket().connect(443, "provider.invalid")).toThrow("FS_EXTERNAL_IO_FORBIDDEN");
    expect(() => tls.connect({ host: "provider.invalid", port: 443 })).toThrow("FS_EXTERNAL_IO_FORBIDDEN");
  });
  it("counter table contract stays bigint, no rename/new migration", () => {
    expect(mallOrderNumberCounters.taipeiMinute.name).toBe("taipeiMinute");
    expect(mallOrderNumberCounters.lastSequence.getSQLType()).toBe("bigint");
    expect(mallTaipeiMinute(at)).toBe("202611170139");
  });
});
