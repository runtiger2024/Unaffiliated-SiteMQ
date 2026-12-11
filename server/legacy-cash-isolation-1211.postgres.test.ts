import { randomInt, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as orm from "drizzle-orm";
import { SQL } from "drizzle-orm";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import ts from "typescript";
import * as schema from "../drizzle/schema";
import { cashWalletOperations } from "../drizzle/cashWalletSchema";
import * as isolation from "./services/legacyCashIsolation";
import * as funding from "./services/cashWalletFunding";
import * as integration from "./services/cashFundingIntegration";
import * as completion from "./services/shipmentCompletion";
import { cashHash, cashShipmentFingerprint } from "./services/cashWalletMath";
vi.mock("./_core/env", () => ({ ENV: {} }));

const tools = "/home/ubuntu/reports/warehouse-fix-20261127-1452/tests/pg17-toolchain/installed/bin";
const safeEnv = { HOME: "/home/ubuntu", PATH: "/usr/bin:/bin", LD_LIBRARY_PATH: `${tools}/../lib`, LANG: "C.UTF-8" };
const pg = (cmd: string, args: string[]) => execFileSync(`${tools}/${cmd}`, args, { env: safeEnv, encoding: "utf8", timeout: 30000 });
let pool: Pool, db: ReturnType<typeof drizzle>, root = "", socket = "", started = false;
const trace: string[] = [], dialect = new PgDialect();
const quote = (v: string) => `'${v.replaceAll("'", "''")}'`;
function ddl(table: any): string {
  const config = getTableConfig(table);
  return `CREATE TABLE "${config.name}" (${config.columns.map(col => {
    let type = col.getSQLType(), def = "";
    if (!/^(serial|integer|real|numeric|boolean|text|varchar|uuid|jsonb|timestamp|bigint)/.test(type)) type = "text";
    if (col.default !== undefined && type !== "serial") {
      if (col.default instanceof SQL) { const q = dialect.sqlToQuery(col.default); if (q.params.length) throw Error("SYNTHETIC_DEFAULT_PARAMS"); def = q.sql; }
      else if (typeof col.default === "number" || typeof col.default === "boolean") def = String(col.default);
      else def = quote(typeof col.default === "string" ? col.default : JSON.stringify(col.default));
    }
    return `"${col.name}" ${type}${col.primary ? " PRIMARY KEY" : ""}${col.notNull ? " NOT NULL" : ""}${def ? ` DEFAULT ${def}` : ""}`;
  }).join(",")})`;
}
// Execute the exact root production function bodies, replacing only its DB IO
// closure and import resolver. No production URL, getDb, flags, providers or env.
function rootSourceFunction(name: string) {
  const source = readFileSync(new URL("./db.ts", import.meta.url), "utf8");
  const ast = ts.createSourceFile("db.ts", source, ts.ScriptTarget.Latest, true);
  const node = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name)!;
  const body = node.getText(ast).replace(/^export /, "").replace(/import\(/g, "__load(");
  const js = ts.transpile(body, { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS });
  const load = async (path: string) => {
    if (path.endsWith("legacyCashIsolation")) return isolation;
    if (path.endsWith("cashFundingIntegration")) return integration;
    if (path.endsWith("cashWalletFunding")) return funding;
    if (path.endsWith("shipmentCompletion")) return completion;
    if (path === "@trpc/server") return import("@trpc/server");
    if (path.endsWith("paymentWriterSafety")) return import("./services/paymentWriterSafety");
    throw Error(`UNEXPECTED_ROOT_IMPORT:${path}`);
  };
  const getPaymentById = async (id: number) => (await db.select().from(schema.payments).where(orm.eq(schema.payments.id, id)))[0];
  const env = { ...schema, ...orm, getDb: async () => db, withTransaction: (fn: any) => db.transaction(fn), getPaymentById, __load: load };
  return new Function(...Object.keys(env), `${js}; return ${name};`)(...Object.values(env));
}
let approve: ReturnType<typeof rootSourceFunction>, create: ReturnType<typeof rootSourceFunction>, update: ReturnType<typeof rootSourceFunction>;
async function seed() {
  await db.insert(schema.users).values([{ id: 11, openId: "synthetic:11" }, { id: 22, openId: "synthetic:22" }, { id: 99, openId: "synthetic:admin", role: "admin" }]);
  await db.insert(schema.wallets).values([{ id: 11, userId: 11, balance: "20.00", points: "7.00" }, { id: 22, userId: 22, balance: "0.00", points: "3.00" }]);
  await db.insert(schema.shipments).values({ id: 801, userId: 11, shipmentNo: "SYNTHETIC-801", totalCost: 100, paymentMethod: "TRANSFER", status: "PENDING_PAYMENT", revision: 2, shippingAddress: "SYNTHETIC", recipientName: "SYNTHETIC", phone: "0000000000", idNumber: "SYNTHETIC", totalWeight: 1, totalCbm: 1, totalCai: 1, packageCount: 1 });
  await db.insert(schema.payments).values({ id: 701, userId: 11, merchantTradeNo: "TRANSFER-SYNTHETIC-801", relatedType: "shipment", relatedId: 801, amount: "100.00", paymentMethod: "transfer", status: "pending" });
}
async function cashApply() {
  const [s] = await db.select().from(schema.shipments), [p] = await db.select().from(schema.payments);
  const id = randomUUID(), at = new Date("2026-12-11T00:00:00Z"), hash = "a".repeat(64);
  const evidence = { version: 1, operationId: id, requestHash: hash, shipmentId: s.id, userId: 11, actorId: 11, walletId: 11, paymentId: p.id, feeCents: "10000", cashCents: "1000", transferCents: "9000", mode: "MIXED", balanceBeforeCents: "3000", balanceAfterCents: "2000", shipmentFingerprint: cashShipmentFingerprint(s), appliedRevision: 2, paidAt: null, appliedAt: at.toISOString() };
  const [event] = await db.insert(schema.shipmentStatusEvents).values({ shipmentId: 801, userId: 11, previousStatus: "PENDING_PAYMENT", status: "PENDING_PAYMENT", source: "cash_wallet", actorUserId: 11, action: "CASH_APPLIED", shipmentRevision: 2, dedupeKey: `cash_apply_${id}`, metadata: evidence, createdAt: at }).returning();
  const result = { operationId: id, operationKey: "synthetic_key_801", shipmentId: 801, paymentId: 701, revision: 2, feeCents: "10000", cashAppliedCents: "1000", remainingTransferCents: "9000", balanceAfterCents: "2000", mode: "MIXED", paymentState: "PENDING_TRANSFER", shipmentStatus: "PENDING_PAYMENT", paidAt: null, eventId: event.id, replayed: false } as const;
  await db.insert(cashWalletOperations).values({ id, kind: "SHIPMENT_APPLY", userId: 11, walletId: 11, actorId: 11, operationKey: result.operationKey, requestHash: hash, amountCents: 1000n, balanceBeforeCents: 3000n, balanceAfterCents: 2000n, shipmentId: 801, paymentId: 701, evidence, result, createdAt: at });
  expect(funding.validateCashFundingEvidence({ shipment: s, payments: [p], operations: await db.select().from(cashWalletOperations), events: [event] }).kind).toBe("MIXED");
}
async function snapshot() { return { wallets: await db.select().from(schema.wallets), payments: await db.select().from(schema.payments), transactions: await db.select().from(schema.transactions), logs: await db.select().from(schema.activityLogs), operations: await db.select().from(cashWalletOperations) }; }
async function cleanup() { await pool?.end(); if (started) { pg("pg_ctl", ["-D", `${root}/data`, "-m", "fast", "-w", "stop"]); started = false; } if (root && existsSync(`${root}/data/postmaster.pid`)) throw Error("SYNTHETIC_PG_STILL_RUNNING"); if (socket) rmSync(socket, { recursive: true, force: true }); if (root) rmSync(root, { recursive: true, force: true }); }

describe("legacy cash isolation source contract", () => {
  it("routers retain original permission procedures and share durable claim; no generic wallet writer", () => {
    for (const file of ["admin/index.ts", "admin/finance.ts"]) {
      const s = readFileSync(new URL(`./routers/${file}`, import.meta.url), "utf8");
      expect(s).toContain("approveWalletTransaction(input.id)");
      expect(s).not.toMatch(/atomic(?:Add|Deduct)Balance\(/);
      expect(s).toContain("approve: adminProcedure");
      expect(s).toContain("note: input.reason");
    }
    const users = readFileSync(new URL("./routers/admin/users.ts", import.meta.url), "utf8");
    expect(users.indexOf("assertMembersHaveNoCashForMergeTx(tx,")).toBeLessThan(users.indexOf(".update(packagesSchema)"));
    expect(users).toContain('code: "FORBIDDEN", message: LEGACY_CASH_DISABLED_MESSAGE');
    expect(users).not.toMatch(/atomic(?:Add|Deduct)Balance\(/);
  });
  it("new operation projections cannot be re-approved; unrelated and points ledgers unchanged", () => {
    for (const type of ["DEPOSIT", "WITHDRAWAL", "CASH_CREDIT", "CASH_APPLY", "CASH_RELEASE"]) expect(() => isolation.assertLegacyCashTransactionApprovalAllowed(type)).toThrow();
    for (const type of ["POINTS_REWARD", "ADMIN_ADJUST", "AGENT_REWARD"]) expect(() => isolation.assertLegacyCashTransactionApprovalAllowed(type)).not.toThrow();
  });
});

describe.skipIf(process.env.LEGACY_CASH_1211_LOCAL_PG !== "1")("legacy cash exact production source / isolated owned PG17", () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL) throw Error("GENERIC_DATABASE_URL_FORBIDDEN");
    root = mkdtempSync("/tmp/legacycash1211-owned-"); socket = mkdtempSync("/tmp/lc1211-s-");
    expect(pg("postgres", ["--version"]).trim()).toBe("postgres (PostgreSQL) 17.9");
    const port = randomInt(20000, 55000);
    try {
      pg("initdb", ["-D", `${root}/data`, "-U", "ubuntu", "-A", "trust", "--no-locale", "--encoding=UTF8"]);
      pg("pg_ctl", ["-D", `${root}/data`, "-l", `${root}/pg.log`, "-o", `-k ${socket} -p ${port} -c listen_addresses=''`, "-w", "start"]); started = true;
      pool = new Pool({ host: socket, port, user: "ubuntu", database: "postgres", ssl: false, max: 4, options: "-c statement_timeout=10000 -c lock_timeout=3000" });
      expect((await pool.query("SHOW listen_addresses")).rows[0].listen_addresses).toBe("");
      for (const table of [schema.users, schema.wallets, schema.transactions, schema.payments, schema.shipments, schema.shipmentStatusEvents, schema.activityLogs, cashWalletOperations]) await pool.query(ddl(table));
      db = drizzle(pool, { logger: { logQuery(sql) { trace.push(sql); } } });
      approve = rootSourceFunction("approveWalletTransaction"); create = rootSourceFunction("createPayment"); update = rootSourceFunction("updatePayment");
    } catch (error) { await cleanup(); throw error; }
  }, 30000);
  afterAll(cleanup, 30000);
  beforeEach(async () => { await pool.query(`TRUNCATE ${[schema.users,schema.wallets,schema.transactions,schema.payments,schema.shipments,schema.shipmentStatusEvents,schema.activityLogs,cashWalletOperations].map(t => `"${getTableConfig(t).name}"`).join(",")} RESTART IDENTITY`); await seed(); trace.length = 0; });
  it.each(["DEPOSIT", "WITHDRAWAL", "CASH_CREDIT", "CASH_APPLY", "CASH_RELEASE"])("%s claim rejects inside transaction with zero balance/status/audit writes", async type => {
    await db.insert(schema.transactions).values({ id: 1, walletId: 11, amount: 5, type, status: "PENDING" });
    const before = await snapshot(); trace.length = 0;
    const results = await Promise.allSettled([approve(1), approve(1)]);
    expect(results.every(r => r.status === "rejected")).toBe(true);
    expect(trace.some(sql => /for update/i.test(sql))).toBe(true);
    expect(trace.some(sql => /^(update|insert|delete)/i.test(sql))).toBe(false);
    expect(await snapshot()).toEqual(before);
  });
  it("points/noncash durable claim approves only once and preserves points/balance", async () => {
    await db.insert(schema.transactions).values({ id: 1, walletId: 11, amount: 0, pointsChange: 3, type: "POINTS_REWARD", status: "PENDING" });
    const before = await db.select().from(schema.wallets), results = await Promise.allSettled([approve(1), approve(1)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect((await db.select().from(schema.transactions))[0]).toMatchObject({ status: "APPROVED", type: "POINTS_REWARD", pointsChange: 3 });
    expect(await db.select().from(schema.wallets)).toEqual(before);
  });
  it.each([11, 22])("merge rejects either owner %s nonzero balance before any writes", async userId => {
    await db.update(schema.wallets).set({ balance: "0.00" }); await db.update(schema.wallets).set({ balance: "0.01" }).where(orm.eq(schema.wallets.userId, userId));
    const before = await snapshot(); await expect(db.transaction(tx => isolation.assertMembersHaveNoCashForMergeTx(tx, [11, 22]))).rejects.toThrow("不能自動合併"); expect(await snapshot()).toEqual(before);
  });
  it("merge rejects any historical cash operation even at zero; no cash preserves original merge eligibility", async () => {
    await db.update(schema.wallets).set({ balance: "0.00" }); await expect(db.transaction(tx => isolation.assertMembersHaveNoCashForMergeTx(tx, [11, 22]))).resolves.toBeUndefined();
    await cashApply(); const before = await snapshot(); await expect(db.transaction(tx => isolation.assertMembersHaveNoCashForMergeTx(tx, [11, 22]))).rejects.toThrow("不能自動合併"); expect(await snapshot()).toEqual(before);
  });
  it.each(["transfer", "credit_card"])("cash %s createPayment rejects on real parent mutex", async paymentMethod => {
    await cashApply(); const before = await snapshot(); trace.length = 0;
    await expect(create({ userId: 11, relatedType: "shipment", relatedId: 801, merchantTradeNo: `SYNTHETIC-${paymentMethod}`, amount: "100.00", paymentMethod })).rejects.toThrow("已使用現金");
    expect(trace.some(sql => /from "shipments".*for update/i.test(sql))).toBe(true); expect(await snapshot()).toEqual(before);
  });
  it("root updatePayment cash status/amount/provider writes blocked; exact no-op remains SELECT-only", async () => {
    await cashApply(); const before = await snapshot();
    for (const data of [{ status: "paid" }, { amount: "90.00" }, { paymentDate: new Date() }, { ecpayTradeNo: "SYNTHETIC" }]) await expect(update(701, data)).rejects.toThrow("原集運單憑證");
    await expect(update(701, {}, { gateway: "ecpay", merchantTradeNo: "SYNTHETIC", providerTradeNo: "SYNTHETIC", amount: 100 })).rejects.toThrow();
    trace.length = 0; await update(701, { status: "pending", amount: "100.00" }); expect(trace.every(sql => /^(select|begin|commit)/i.test(sql))).toBe(true); expect(await snapshot()).toEqual(before);
  });
  it("finance raw paid cannot bypass validated cash funding; malformed funding also fails closed", async () => {
    await cashApply(); const [p] = await db.select().from(schema.payments), before = await snapshot();
    await expect(db.transaction(tx => isolation.lockLegacyFinancePaymentTx(tx, p))).rejects.toThrow("原集運單憑證"); expect(await snapshot()).toEqual(before);
    await db.update(cashWalletOperations).set({ requestHash: "b".repeat(64) });
    await expect(db.transaction(tx => isolation.lockLegacyFinancePaymentTx(tx, p))).rejects.toThrow("CASH_FUNDING_EVIDENCE_INVALID");
  });
  it("unlocked manual-paid prelookup race waits for the real cash parent mutex and then rejects", async () => {
    let unlock!: () => void, locked!: () => void;
    const ready = new Promise<void>(resolve => { locked = resolve; });
    const release = new Promise<void>(resolve => { unlock = resolve; });
    const holder = db.transaction(async tx => {
      await completion.lockShipmentRow(tx, 801);
      locked();
      await release;
    });
    await ready;
    const [routing] = await db.select().from(schema.payments).where(orm.eq(schema.payments.id, 701));
    const attempt = db.transaction(tx => isolation.lockLegacyFinancePaymentTx(tx, routing));
    const outcome = attempt.then(() => ({ ok: true, error: "" }), error => ({ ok: false, error: error.message }));
    try {
      let waiting = false;
      for (let i = 0; i < 100; i++) {
        const result = await pool.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%shipments%' AND pid<>pg_backend_pid()");
        if (result.rows[0].n > 0) { waiting = true; break; }
        await new Promise(resolve => setTimeout(resolve, 5));
      }
      expect(waiting).toBe(true);
      await cashApply(); // Synthetic cash evidence commits before parent unlock.
    } finally { unlock(); await holder; }
    const result = await outcome;
    expect(result.ok).toBe(false); expect(result.error).toContain("原集運單憑證");
    expect((await db.select().from(schema.payments))[0].status).toBe("pending");
    expect(await db.select().from(schema.activityLogs)).toEqual([]);
  });
  it("wallet_topup create/update never writes; NONE create and update keep original behavior", async () => {
    await expect(create({ userId: 11, relatedType: "wallet_topup", merchantTradeNo: "SYNTHETIC-TOPUP", amount: "5.00", paymentMethod: "transfer" })).rejects.toThrow("已停用");
    await db.insert(schema.payments).values({ id: 702, userId: 11, relatedType: "wallet_topup", merchantTradeNo: "SYNTHETIC-OLD-TOPUP", amount: "5.00", paymentMethod: "transfer" });
    const before = await snapshot(); await expect(update(702, { status: "paid" })).rejects.toThrow("已停用"); expect(await snapshot()).toEqual(before);
    await expect(create({ userId: 22, relatedType: "shipment", relatedId: 801, merchantTradeNo: "SYNTHETIC-FOREIGN", amount: "100.00", paymentMethod: "transfer" })).rejects.toThrow("OWNER");
    await expect(create({ userId: 11, relatedType: "shipment", relatedId: 801, merchantTradeNo: "SYNTHETIC-NONE", amount: "100.00", paymentMethod: "transfer" })).resolves.toBeTypeOf("number");
    await update(701, { status: "failed" }); expect((await db.select().from(schema.payments).where(orm.eq(schema.payments.id, 701)))[0].status).toBe("failed");
  });
});
