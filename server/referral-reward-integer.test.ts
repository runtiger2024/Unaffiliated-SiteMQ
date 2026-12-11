import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z } from "zod";
import * as orm from "drizzle-orm";
import * as schema from "../drizzle/schema";
import * as rewardMath from "./services/referralRewardPoints";
import * as ordinaryPolicy from "./services/ordinaryReferralPolicy";
import { PgDialect } from "drizzle-orm/pg-core";
import * as pointsMath from "./services/shipmentPointsMath";
import { trustedV414OperationRejection } from "./services/v414OperationRejection";
import { decimalUnits, unitsDecimal } from "../shared/mallV397Pricing";
import * as warehouseInput from "../shared/warehouse";
import * as completionInput from "../shared/shipmentCompletion";
import * as proofInput from "../shared/paymentProof";
import * as publicReasons from "../shared/shipmentCustomerGuidance";
import * as additionalServiceDisplay from "../shared/additionalServiceDisplay";
import * as freshnessInput from "../shared/shipmentFreshness";
import { shipmentBusinessError, shipmentDateInput } from "../shared/shipmentStatusEdit";
import * as cashSchema from "../drizzle/cashWalletSchema";
import * as cashMath from "./services/cashWalletMath";
import * as proofEligibility from "./services/v414ProofEligibility";
import * as proofHistory from "./services/paymentProofHistory";

const root = resolve(import.meta.dirname, "..");
/** Execute complete current route source, not a copied handler or regex.
 * Every I/O import is explicitly supplied; unknown imports cannot reach DB/network. */
function load(relative: string, imports: Record<string, unknown>) {
  const module = { exports: {} as any };
  const code = ts.transpileModule(readFileSync(resolve(root, relative), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  runInNewContext(code, {
    module, exports: module.exports, URL, Date, console,
    setInterval: () => 0,
    require: (name: string) => {
      if (!Object.hasOwn(imports, name)) throw Error(`UNMODELED_IMPORT_FORBIDDEN:${name}`);
      return imports[name];
    },
  });
  return module.exports;
}

/** Legacy cases have no cash APPLY/RELEASE or cash events. Model only those
 * empty tables; real funding/integration code decides NONE, never a fake paid
 * qualification. All writes, raw SQL and unmodeled imports fail explicitly. */
function cashNoneFixture(shipmentId: number) {
  const reads: Array<{ table: string; sql: string; params: unknown[] }> = [];
  const denied: string[] = [];
  const deny = (operation: string): never => {
    denied.push(operation);
    throw Error(`CASH_FIXTURE_SIDE_EFFECT_FORBIDDEN:${operation}`);
  };
  const emptyTables = new Map<unknown, string>([
    [schema.payments, "payments"],
    [cashSchema.cashWalletOperations, "cash_wallet_operations"],
    [schema.shipmentStatusEvents, "shipment_status_events"],
  ]);
  const tx = {
    select: vi.fn(() => {
      let table: unknown;
      let scoped = false;
      const query = {
        from: (target: unknown) => {
          if (!emptyTables.has(target)) deny("unmodeled_table");
          table = target;
          return query;
        },
        where: (condition: orm.SQL) => {
          const q = new PgDialect().sqlToQuery(orm.sql`SELECT * FROM ${table as orm.SQLWrapper} WHERE ${condition}`);
          const expected = table === schema.payments ? ["shipment", shipmentId] : table === cashSchema.cashWalletOperations ? [shipmentId, "SHIPMENT_APPLY", "SHIPMENT_RELEASE"] : [shipmentId];
          if (!emptyTables.has(table) || JSON.stringify(q.params) !== JSON.stringify(expected)) deny("unmodeled_scope");
          scoped = true;
          reads.push({ table: emptyTables.get(table)!, ...q });
          return query;
        },
        orderBy: (..._columns: unknown[]) => query,
        for: (lock: string) => {
          if (lock !== "update" && lock !== "share") deny("unmodeled_lock");
          return query;
        },
        then: (fulfilled: (rows: never[]) => unknown, rejected?: (error: unknown) => unknown) => {
          if (!scoped) deny("unscoped_read");
          return Promise.resolve([] as never[]).then(fulfilled, rejected);
        },
      };
      return query;
    }),
    insert: vi.fn(() => deny("insert")), update: vi.fn(() => deny("update")),
    delete: vi.fn(() => deny("delete")), execute: vi.fn(() => deny("execute")),
    transaction: vi.fn(() => deny("transaction")),
  };
  const funding = load("server/services/cashWalletFunding.ts", {
    "drizzle-orm": orm, "../../drizzle/schema": schema,
    "../../drizzle/cashWalletSchema": cashSchema,
    "./v414ProofEligibility": proofEligibility, "./cashWalletMath": cashMath,
  });
  const integration = load("server/services/cashFundingIntegration.ts", {
    "@trpc/server": { TRPCError }, "drizzle-orm": orm,
    "../../drizzle/schema": schema, "./paymentProofHistory": proofHistory,
    "./cashWalletFunding": funding,
  });
  return { tx, reads, denied, funding, integration };
}

function fixture(value?: unknown) {
  if (arguments.length === 0) value = { enableReferral: true, referrerPoints: "10.99", refereePoints: "10.99", pointsPerShipment: "10.99" };
  const state = {
    value, user: { id: 7, name: "會員", memberNo: "RP007", referrerId: null as number | null },
    referrer: { id: 9, name: "推薦人", memberNo: "RP009", lineUserId: "OFFLINE_LINE" },
    shipment: { id: 11, userId: 7, status: "SHIPPED", revision: 3, shipmentNo: "OFFLINE11", totalCost: 100, breakdownJson: null },
    monthlyTotal: 0, statusChanged: true, lookupSelf: false,
    balances: new Map([[107, "3.25"], [109, "8.99"]]),
    writes: [] as Array<{ kind: string; args: any[] }>,
  };
  const cash = cashNoneFixture(state.shipment.id);
  const write = (kind: string) => vi.fn(async (...args: any[]) => { state.writes.push({ kind, args }); return 1; });
  const chain = { from: () => chain, where: () => chain, limit: async () => [state.lookupSelf ? state.user : state.referrer] };
  const policyQueries: Array<{ sql: string; params: unknown[] }> = [];
  const policyTx = { execute: vi.fn(async (raw: orm.SQL) => {
    const q = new PgDialect().sqlToQuery(raw); policyQueries.push(q);
    if (q.sql.includes('SELECT "settingKey" AS key')) return { rows: [
      { key: "member_config", value: state.value },
      { key: "feature_config", value: (await db.getSettingByKey("feature_config"))?.value },
      { key: "agent_rewards_draft", value: undefined },
    ] };
    if (q.sql.includes("FROM pg_attribute")) return { rows: [{ ordinary_binding_column: false }] };
    throw Error(`UNMODELED_POLICY_SQL:${q.sql}`);
  }) };
  const database = { select: vi.fn(() => chain), transaction: vi.fn(async (work: (tx: typeof policyTx) => unknown) => work(policyTx)) };
  const db: any = {
    getDb: vi.fn(async () => database),
    getSettingByKey: vi.fn(async () => ({ value: state.value })),
    getUserById: vi.fn(async (id: number) => id === 7 ? state.user : id === 9 ? state.referrer : null),
    getUserByReferralCode: vi.fn(async () => state.referrer),
    updateUserProfile: write("profile"), createReferralReward: write("reward"),
    getOrCreateWallet: vi.fn(async (id: number) => ({ id: id + 100, points: state.balances.get(id + 100), balance: "100.50" })),
    atomicAddPoints: vi.fn(async (id: number, delta: string) => {
      state.writes.push({ kind: "points", args: [id, delta] });
      state.balances.set(id, unitsDecimal(decimalUnits(state.balances.get(id)!, 2) + decimalUnits(delta, 2), 2));
    }),
    atomicAddBalance: write("cash"), createTransaction: write("ledger"),
    createNotification: write("notification"), createActivityLog: write("activity"),
    getShipmentById: vi.fn(async () => ({ ...state.shipment })),
    getReferralShipmentRewardPointsTotal: vi.fn(async () => state.monthlyTotal),
    withTransaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback({ offline: true })),
    getUserPermissions: vi.fn(async () => []),
  };
  const rate = load("server/_core/rateLimiter.ts", {});
  const trpc = load("server/_core/trpc.ts", {
    "@shared/const": { UNAUTHED_ERR_MSG: "登入", NOT_ADMIN_ERR_MSG: "權限" },
    "@trpc/server": { initTRPC, TRPCError }, superjson, "./env": { ENV: {} }, "./rateLimiter": rate,
    "../services/v414OperationRejection": { trustedV414OperationRejection },
    "../db": db,
  });
  const lifecycle = load("server/services/shipmentLifecycle.ts", {
    "@trpc/server": { TRPCError }, "drizzle-orm": orm, "../../drizzle/schema": schema,
    "./shipmentCompletion": {}, "../../shared/shipmentCustomerGuidance": publicReasons,
    "../../shared/shipmentFreshness": freshnessInput,
    "./shipmentPointsMath": pointsMath,
    "./cashWalletFunding": cash.funding, "./cashWalletMath": cashMath,
  });
  const statusWriter = vi.fn(async (_tx: unknown, _id: number, patch: any) => {
    state.writes.push({ kind: "status", args: [patch] });
    const before = { ...state.shipment };
    Object.assign(state.shipment, patch);
    return { before, after: state.shipment, statusChanged: state.statusChanged };
  });
  const referral = load("server/routers/referral.ts", {
    zod: { z }, "@trpc/server": { TRPCError }, "../_core/trpc": trpc, "../db": db,
    "../../drizzle/schema": schema, "drizzle-orm": orm, "../services/referralRewardPoints": rewardMath,
    "../services/ordinaryReferralPolicy": ordinaryPolicy,
  }).referralRouter;
  const line = write("line");
  const invoice = write("invoice");
  const logger = { error: vi.fn() };
  const warehouses = { assertShipmentWarehouseBinding: vi.fn(async () => undefined), enrichShipmentWarehouseIds: vi.fn(async (rows: unknown) => rows) };
  const additionalServices = load("server/services/shipmentAdditionalServices.ts", {
    "@trpc/server": { TRPCError }, "drizzle-orm": orm, "../../drizzle/schema": schema,
    "../db": db, "../../shared/additionalServiceDisplay": additionalServiceDisplay,
  });
  const admin = load("server/routers/admin/shipments.ts", {
    zod: { z }, "@trpc/server": { TRPCError }, "../../_core/trpc": trpc, xlsx: {},
    "../../linePush": { sendLinePush: line }, "../../services/autoInvoice": { autoIssueShipmentInvoice: invoice },
    "../../services/adminShipmentOwner": {}, "../../db": db, "../../db/shipments": {}, "../../utils/logger": { logger },
    "./shared": { SHIPMENT_STATUS_LABELS: lifecycle.SHIPMENT_STATUS_LABELS, SHIPMENT_STATUS_MESSAGES: lifecycle.SHIPMENT_STATUS_MESSAGES },
    "../../services/shipmentLifecycle": { ...lifecycle, updateShipmentLocked: statusWriter },
    "../../services/warehouses": warehouses, "../../../shared/warehouse": warehouseInput,
    "../../services/shipmentCompletion": {}, "../../../shared/shipmentCompletion": completionInput,
    "../../services/confirmSeaExpressPacking": {},
    "../../services/seaExpressSettlement": { confirmSeaExpressPackingSchema: z.object({}), readSeaSettlementContext: () => null, assertSeaSettlementReady: () => undefined },
    "../../services/seaExpressShipmentFinancial": {}, "../../../shared/paymentProof": proofInput,
    "../../services/shipmentPaymentProof": {}, "../../services/paymentProofReceipt": {}, "../../services/shipmentProofApproval": {},
    "../../services/adminShipmentWaiting": {}, "../../../shared/shipmentCustomerGuidance": publicReasons,
    "../../services/v414ShipmentPriceAdjustment": {}, "../../services/referralRewardPoints": rewardMath,
    "../../../shared/shipmentStatusEdit": { shipmentBusinessError, shipmentDateInput },
    "../../services/shipmentAdditionalServices": additionalServices,
  }).shipmentsRouter;
  const ctx: any = { user: { id: 7, role: "user", email: "offline@example.test" }, req: { headers: {} }, res: {} };
  return {
    state, db, statusWriter, warehouses, logger, line, invoice, database, policyTx, policyQueries,
    cash,
    caller: referral.createCaller(ctx), anonymous: referral.createCaller({ ...ctx, user: null }),
    admin: admin.createCaller({ ...ctx, user: { ...ctx.user, id: 88, role: "admin" } }),
    nonAdmin: admin.createCaller(ctx),
    financial: () => state.writes.filter(row => ["reward", "points", "ledger", "cash"].includes(row.kind)),
    referralWrites: () => state.writes.filter(row => !["status", "activity"].includes(row.kind)),
  };
}

const disabled = [false, undefined, null, "true", "false", 1, 0, {}, []];
const malformedConfig = [undefined, null, "{", "null", "[]", [], false, "true"];
const invalidPoints = [-1, "-0.99", Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, "9007199254740992", "16777217", null, "", "1e3", {}, "10.9999999999999"];

describe("new referral point arithmetic (pure, exact floor, storage fail closed)", () => {
  it.each(["10.99", 10.99, "10.999999999999", "10.000000000001"])("floors %s to 10", value => {
    expect(rewardMath.newReferralRewardPoints(value)).toBe(10);
  });
  it.each([0, "0", "0.99", 0.99, undefined])("retains zero/sub-one/missing %s without defaults", value => {
    expect(rewardMath.newReferralRewardPoints(value)).toBe(0);
  });
  it.each(invalidPoints)("rejects invalid/unsafe/unrepresentable reward %s", value => {
    expect(() => rewardMath.newReferralRewardPoints(value)).toThrow();
  });
  it("accepts representable float4 integer above the exact-all-integers boundary", () => {
    expect(rewardMath.newReferralRewardPoints("16777218.99")).toBe(16777218);
  });
  it.each([0, "0.00", undefined])("keeps original zero/missing cap %s unlimited", value => {
    expect(rewardMath.configuredMonthlyRewardCap(value)).toEqual({ enabled: false, points: 0 });
  });
  it("keeps positive fractional cap enabled after floor", () => {
    expect(rewardMath.configuredMonthlyRewardCap("0.99")).toEqual({ enabled: true, points: 0 });
    expect(rewardMath.configuredMonthlyRewardCap("10.99")).toEqual({ enabled: true, points: 10 });
  });
});

describe("real referralRouter caller: enablement and new integer financial writes", () => {
  it.each(disabled)("non-exact-true flag %s has zero writes", async flag => {
    const h = fixture({ enableReferral: flag, referrerPoints: "10.99", refereePoints: "10.99" });
    await expect(h.caller.useCode({ code: "RP009" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(h.state.writes).toEqual([]);
    expect(h.db.getOrCreateWallet).not.toHaveBeenCalled();
    expect(h.db.getUserById).not.toHaveBeenCalled();
  });
  it.each(malformedConfig)("missing/malformed member_config %s has zero writes", async config => {
    const h = fixture(config);
    await expect(h.caller.useCode({ code: "RP009" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(h.state.writes).toEqual([]);
  });
  it("old enabled signup values never credit either ordinary wallet; binding and historic residue remain", async () => {
    const h = fixture();
    await expect(h.caller.useCode({ code: "rp009" })).resolves.toMatchObject({ success: true, pointsEarned: 0 });
    expect(h.db.updateUserProfile).toHaveBeenCalledWith(7, { referrerId: 9 });
    expect(h.financial()).toEqual([]);
    expect(h.state.balances.get(109)).toBe("8.99");
    expect(h.state.balances.get(107)).toBe("3.25");
    expect(h.db.getOrCreateWallet).not.toHaveBeenCalled();
  });
  it.each(["0.99", 0, undefined])("true and %s binds but has no financial/wallet writes, no false 100/50", async value => {
    const h = fixture({ enableReferral: true, referrerPoints: value, refereePoints: value });
    await expect(h.caller.useCode({ code: "RP009" })).resolves.toMatchObject({ pointsEarned: 0 });
    expect(h.financial()).toEqual([]);
    expect(h.db.getOrCreateWallet).not.toHaveBeenCalled();
    expect(h.state.writes.map(row => row.kind)).toEqual(["profile"]);
  });
  for (const field of ["referrerPoints", "refereePoints"]) {
    it.each(invalidPoints)(`obsolete invalid ${field} %s cannot create points but does not block binding`, async value => {
      const h = fixture({ enableReferral: true, referrerPoints: "10.99", refereePoints: "10.99", [field]: value });
      await expect(h.caller.useCode({ code: "RP009" })).resolves.toMatchObject({ pointsEarned: 0 });
      expect(h.financial()).toEqual([]);
      expect(h.db.getOrCreateWallet).not.toHaveBeenCalled();
    });
  }
  it("dynamic old configuration cannot reactivate either signup wallet reward", async () => {
    const h = fixture(JSON.stringify({ enableReferral: true, referrerPoints: "21.99", refereePoints: "6.99" }));
    await expect(h.caller.useCode({ code: "RP009" })).resolves.toMatchObject({ pointsEarned: 0 });
    expect(h.financial()).toEqual([]);
  });
  it.each(["bound", "self", "anonymous"])("preserves existing %s rejection without writes", async mode => {
    const h = fixture();
    if (mode === "bound") h.state.user.referrerId = 9;
    if (mode === "self") h.state.lookupSelf = true;
    await expect((mode === "anonymous" ? h.anonymous : h.caller).useCode({ code: "RP009" })).rejects.toMatchObject({ code: mode === "anonymous" ? "UNAUTHORIZED" : "BAD_REQUEST" });
    expect(h.state.writes).toEqual([]);
  });
  it("new complete star-boss gates allow first code binding while legacy referral is off; never signup points", async () => {
    const h = fixture({ enableReferral: false });
    const flags = { agentSubscriptionEnabled: true, agentSubscriptionsEnabled: true, agentSubscriptionFinancialStageApproved: true, agentSubscriptionSchemaVersion: 1, agentRewardsEnabled: true, agentRewardFinancialStageApproved: true, agentRewardsSchemaVersion: 1, agentRewardBusinessBridgeApproved: true };
    h.db.getSettingByKey.mockImplementation(async (key: string) => ({ value: key === "feature_config" ? flags : h.state.value }));
    await expect(h.caller.useCode({ code: "RP009" })).resolves.toMatchObject({ pointsEarned: 0 });
    expect(h.state.writes.map(row => row.kind)).toEqual(["profile"]);
    expect(h.db.getOrCreateWallet).not.toHaveBeenCalled();
    expect((await h.anonymous.getConfig()).enableReferral).toBe(true);
  });
  it("retains real rate limiter: sixth request refuses before writes", async () => {
    const h = fixture({ enableReferral: false });
    for (let i = 0; i < 5; i++) await expect(h.caller.useCode({ code: "RP009" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(h.caller.useCode({ code: "RP009" })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(h.state.writes).toEqual([]);
  });
  it("public config returns only floored integer points and exact true flag", async () => {
    const h = fixture({ enableReferral: true, referrerPoints: "10.99", refereePoints: "0.99", pointsPerShipment: 0, maxMonthlyReferralPoints: "99.99" });
    expect(await h.anonymous.getConfig()).toEqual({ enableReferral: true, referrerPoints: 0, refereePoints: 0, pointsPerShipment: 0, maxMonthlyReferralPoints: 99, monthlyCapEnabled: true, ordinaryRewardEnabled: false, rewardTrigger: "CONFIRMED_MAIN_SHIPPING_AND_COMPLETED", ordinaryRewardUsage: "SHIPPING_ONLY", signupRewardEnabled: false, withdrawalScopeDecision: "A", monthTimeZone: "Asia/Taipei" });
    expect(h.database.transaction).toHaveBeenCalledTimes(1);
    expect(h.policyQueries[0].sql).toContain("FOR SHARE");
    expect(h.state.writes).toEqual([]);
  });
  it.each(malformedConfig)("public malformed config %s has disabled flag, zero signup and explicitly unknown ordinary configuration", async value => {
    const h = fixture(value);
    expect(await h.anonymous.getConfig()).toEqual({ enableReferral: false, referrerPoints: 0, refereePoints: 0, pointsPerShipment: null, maxMonthlyReferralPoints: null, monthlyCapEnabled: false, ordinaryRewardEnabled: false, rewardTrigger: "CONFIRMED_MAIN_SHIPPING_AND_COMPLETED", ordinaryRewardUsage: "SHIPPING_ONLY", signupRewardEnabled: false, withdrawalScopeDecision: "A", monthTimeZone: "Asia/Taipei" });
  });
  it.each([{value:0,points:0}, {value:"0.99",points:0}, {value:"10.99",points:10}])("public explicitly configured %j retains floor value without making signup or earning ready", async ({value,points}) => {
    const h = fixture({enableReferral:true,referrerPoints:100,refereePoints:50,pointsPerShipment:value,maxMonthlyReferralPoints:value});
    expect(await h.anonymous.getConfig()).toMatchObject({referrerPoints:0,refereePoints:0,pointsPerShipment:points,maxMonthlyReferralPoints:points,ordinaryRewardEnabled:false,signupRewardEnabled:false});expect(h.financial()).toEqual([]);
  });
  it.each(invalidPoints)("public invalid point read %s never leaks fraction/NaN/infinity", async value => {
    const h = fixture({ referrerPoints: value, refereePoints: value, pointsPerShipment: value, maxMonthlyReferralPoints: value });
    const result = await h.anonymous.getConfig();
    for (const field of ["referrerPoints", "refereePoints"] as const) expect(result[field]).toBe(0);
    // New ordinary catalog explicitly distinguishes unknown/missing from configured zero.
    // It still must never leak negative, fractional, NaN or infinite financial values.
    for (const field of ["pointsPerShipment", "maxMonthlyReferralPoints"] as const) {
      expect(result[field]).toBe(value === "16777217" ? 16777217 : null);
      if (result[field] !== null) { expect(Number.isSafeInteger(result[field])).toBe(true); expect(result[field]).toBeGreaterThanOrEqual(0); }
    }
    expect(result.ordinaryRewardEnabled).toBe(false);
    expect(result.signupRewardEnabled).toBe(false);
    expect(result.ordinaryRewardUsage).toBe("SHIPPING_ONLY");
  });
});

describe("real admin.shipments.updateStatus caller: reward guard never blocks committed delivery", () => {
  async function delivered(h: ReturnType<typeof fixture>) {
    h.state.user.referrerId = 9;
    await expect(h.admin.updateStatus({ id: 11, status: "DELIVERED", expectedRevision: 3 })).resolves.toEqual({ success: true });
    expect(h.statusWriter).toHaveBeenCalledTimes(1);
    expect(h.state.shipment.status).toBe("DELIVERED");
    expect(h.db.createActivityLog).toHaveBeenCalledTimes(1);
  }
  it.each(disabled)("non-exact-true flag %s: zero referral writes and original delivery retained", async flag => {
    const h = fixture({ enableReferral: flag, pointsPerShipment: "10.99" });
    await delivered(h);
    expect(h.referralWrites()).toEqual([]);
    expect(h.db.getOrCreateWallet).not.toHaveBeenCalled();
  });
  it.each(malformedConfig)("missing/malformed config %s: zero referral writes", async value => {
    const h = fixture(value);
    await delivered(h);
    expect(h.referralWrites()).toEqual([]);
  });
  it.each(["10.99", 0, undefined, ...invalidPoints])("old enabled shipment reward %s never credits ordinary wallet or sends reward notifications", async value => {
    const h = fixture({ enableReferral: true, pointsPerShipment: value });
    await delivered(h);
    expect(h.referralWrites()).toEqual([]);
    expect(h.db.getOrCreateWallet).not.toHaveBeenCalled();
    expect(h.state.balances.get(109)).toBe("8.99");
    expect(h.line).not.toHaveBeenCalled();
  });
  it.each(["10.99", "0.99", 0, undefined, ...invalidPoints])("obsolete monthly cap %s cannot enable ordinary rewards", async cap => {
    const h = fixture({ enableReferral: true, pointsPerShipment: "10.99", monthlyMaxPoints: cap });
    await delivered(h);
    expect(h.referralWrites()).toEqual([]);
    expect(h.db.getReferralShipmentRewardPointsTotal).not.toHaveBeenCalled();
  });
  it("unchanged status replay skips reward even when enabled", async () => {
    const h = fixture();
    h.state.user.referrerId = 9;
    h.state.shipment.status = "DELIVERED";
    h.state.statusChanged = false;
    await h.admin.updateStatus({ id: 11, status: "DELIVERED" });
    expect(h.referralWrites()).toEqual([]);
    expect(h.db.getSettingByKey).not.toHaveBeenCalled();
  });
  it("other logistics statuses and original parameters pass unchanged to writer/audit", async () => {
    const h = fixture({ enableReferral: false });
    h.state.shipment.status = "PROCESSING";
    const input = { id: 11, status: "SHIPPED", warehouseId: 2, expectedRevision: 3, adminNote: "原備註", trackingNumberTW: "TW11" };
    await h.admin.updateStatus(input);
    expect(h.statusWriter.mock.calls[0].slice(1)).toEqual([11, { status: "SHIPPED", adminNote: "原備註", trackingNumberTW: "TW11" }, { expectedRevision: 3, expectedStatus: "PROCESSING", actorUserId: 88, source: "admin_update", reason: "原備註", publicReasonCode: undefined }]);
    expect(h.warehouses.assertShipmentWarehouseBinding).toHaveBeenCalledWith(expect.objectContaining({ status: "PROCESSING" }), 2);
    expect(JSON.parse(h.db.createActivityLog.mock.calls[0][0].details)).toEqual(input);
    expect(h.db.getSettingByKey).not.toHaveBeenCalled();
    expect(h.referralWrites()).toEqual([]);
  });
  it("original input validation/admin permission reject before all writes", async () => {
    const h = fixture();
    await expect(h.admin.updateStatus({ id: 11, expectedRevision: 0 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(h.nonAdmin.updateStatus({ id: 11, status: "DELIVERED" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(h.state.writes).toEqual([]);
  });
});

describe("cash NONE fixture: real read authority and explicit side-effect denial", () => {
  it("real funding reader derives NONE only from scoped empty cash operation/event tables", async () => {
    const h = fixture();
    await expect(h.cash.funding.readShipmentCashFundingTx(h.cash.tx, h.state.shipment, [])).resolves.toEqual({ kind: "NONE", feeCents: "10000", transferCents: "10000" });
    expect(h.cash.reads.map(row => row.table)).toEqual(["cash_wallet_operations", "shipment_status_events"]);
    expect(h.cash.reads[0].params).toEqual([11, "SHIPMENT_APPLY", "SHIPMENT_RELEASE"]);
    expect(h.cash.reads[1].params).toEqual([11]);
    expect(h.cash.reads.every(row => row.sql.startsWith("SELECT * FROM "))).toBe(true);
    expect(h.cash.denied).toEqual([]);
    expect(h.state.writes).toEqual([]);
  });
  it("real cash integration preserves NONE without manufacturing original paid qualification", async () => {
    const h = fixture();
    await expect(h.cash.integration.assertOriginalCashPaidTx(h.cash.tx, h.state.shipment)).resolves.toEqual({ kind: "NONE", feeCents: "10000", transferCents: "10000" });
    expect(h.cash.reads.map(row => row.table)).toEqual(["payments", "cash_wallet_operations", "shipment_status_events"]);
    expect(h.cash.reads[0].params).toEqual(["shipment", 11]);
    expect(h.cash.denied).toEqual([]);
    expect(h.financial()).toEqual([]);
    expect(h.db.getOrCreateWallet).not.toHaveBeenCalled();
  });
  it("original caller rewards and committed delivery remain unchanged with the real cash boundary", async () => {
    const h = fixture();
    await expect(h.caller.useCode({ code: "RP009" })).resolves.toMatchObject({ success: true, pointsEarned: 0 });
    h.state.user.referrerId = 9;
    await expect(h.admin.updateStatus({ id: 11, status: "DELIVERED", expectedRevision: 3 })).resolves.toEqual({ success: true });
    expect(h.state.writes.map(row => row.kind)).toEqual(["profile", "status", "activity"]);
    expect(h.financial()).toEqual([]);
    expect(h.cash.denied).toEqual([]);
    expect(h.line).not.toHaveBeenCalled();
    expect(h.invoice).not.toHaveBeenCalled();
  });
  it.each(["insert", "update", "delete", "execute", "transaction"] as const)("rejects synthetic cash transaction %s rather than silently accepting a side effect", operation => {
    const cash = cashNoneFixture(11);
    expect(() => cash.tx[operation]()).toThrow(`CASH_FIXTURE_SIDE_EFFECT_FORBIDDEN:${operation}`);
    expect(cash.denied).toEqual([operation]);
    expect(cash.reads).toEqual([]);
  });
  it("rejects every table outside the narrowly modeled NONE read tables", () => {
    const cash = cashNoneFixture(11);
    expect(() => cash.tx.select().from(schema.wallets)).toThrow("CASH_FIXTURE_SIDE_EFFECT_FORBIDDEN:unmodeled_table");
    expect(cash.denied).toEqual(["unmodeled_table"]);
    expect(cash.reads).toEqual([]);
  });
  it("rejects a mismatched shipment read scope instead of returning empty evidence", () => {
    const cash = cashNoneFixture(11);
    expect(() => cash.tx.select().from(schema.shipmentStatusEvents).where(orm.eq(schema.shipmentStatusEvents.shipmentId, 12))).toThrow("CASH_FIXTURE_SIDE_EFFECT_FORBIDDEN:unmodeled_scope");
    expect(cash.denied).toEqual(["unmodeled_scope"]);
    expect(cash.reads).toEqual([]);
  });
  it("rejects an unscoped empty-table read", async () => {
    const cash = cashNoneFixture(11);
    await expect(Promise.resolve(cash.tx.select().from(schema.payments))).rejects.toThrow("CASH_FIXTURE_SIDE_EFFECT_FORBIDDEN:unscoped_read");
    expect(cash.denied).toEqual(["unscoped_read"]);
    expect(cash.reads).toEqual([]);
  });
  it("rejects an unmodeled lock instead of broadening cash transaction access", () => {
    const cash = cashNoneFixture(11);
    expect(() => cash.tx.select().from(schema.payments).for("exclusive")).toThrow("CASH_FIXTURE_SIDE_EFFECT_FORBIDDEN:unmodeled_lock");
    expect(cash.denied).toEqual(["unmodeled_lock"]);
    expect(cash.reads).toEqual([]);
  });
  it("real integration cannot dynamically import the application DB even for a legacy receipt path", async () => {
    const cash = cashNoneFixture(11);
    await expect(cash.integration.assertLegacyCashReceiptUploadAllowed({ relatedType: "shipment", relatedId: 11 }, {}, 7)).rejects.toThrow("UNMODELED_IMPORT_FORBIDDEN:../db");
    expect(cash.reads).toEqual([]);
    expect(cash.denied).toEqual([]);
  });
});
