import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, SQL } from "drizzle-orm";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import express from "express";
import type { Server } from "node:http";
import * as S from "../drizzle/schema";
const binding = vi.hoisted(() => ({ db: null as any }));
const provider = vi.hoisted(() => ({
  issue: vi.fn(() => {
    throw Error("ACTUAL_INVOICE_PROVIDER_FORBIDDEN");
  }),
}));
vi.mock("./services/amego", async original => ({
  ...(await original<any>()),
  issueInvoice: provider.issue,
}));
// IO boundary only. Product services, canonical callback and every original hook remain real.
vi.mock("./db", async original => ({
  ...(await original<any>()),
  getDb: async () => binding.db,
  withTransaction: (fn: any) => binding.db.transaction(fn),
  getShipmentById: async (id: number) =>
    (
      await binding.db
        .select()
        .from((await import("../drizzle/schema")).shipments)
        .where(
          (await import("drizzle-orm")).eq(
            (await import("../drizzle/schema")).shipments.id,
            id
          )
        )
    )[0],
  getUserById: async (id: number) =>
    (
      await binding.db
        .select()
        .from((await import("../drizzle/schema")).users)
        .where(
          (await import("drizzle-orm")).eq(
            (await import("../drizzle/schema")).users.id,
            id
          )
        )
    )[0],
  getSettingByKey: async (key: string) =>
    (
      await binding.db
        .select()
        .from((await import("../drizzle/schema")).systemSettings)
        .where(
          (await import("drizzle-orm")).eq(
            (await import("../drizzle/schema")).systemSettings.key,
            key
          )
        )
    )[0],
  getInvoiceByOrderId: async (key: string) =>
    (
      await binding.db
        .select()
        .from((await import("../drizzle/schema")).invoices)
        .where(
          (await import("drizzle-orm")).eq(
            (await import("../drizzle/schema")).invoices.orderId,
            key
          )
        )
    )[0],
  getUserPermissions: async (id: number) =>
    (
      await binding.db
        .select()
        .from((await import("../drizzle/schema")).users)
        .where(
          (await import("drizzle-orm")).eq(
            (await import("../drizzle/schema")).users.id,
            id
          )
        )
    )[0]?.permissions ?? [],
}));
import { createCashWalletService } from "./services/cashWallet";
import {
  canonicalCashWalletIntegration,
  installCashWalletIntegration,
} from "./services/cashWalletComposition";
import { readCashFundingProjection } from "./services/cashFundingProjection";
import { assertOriginalCashPaidTx } from "./services/cashFundingIntegration";
import { reserveOriginalCashTransfer } from "./services/cashTransferIntegration";
import { updateShipmentLocked } from "./services/shipmentLifecycle";
import {
  confirmShipmentComplete,
  lockShipmentRow,
} from "./services/shipmentCompletion";
import { createWarehouseCompletionService } from "./services/warehouseCompletion";
import { cancelShipments } from "./services/shipmentCancellation";
import { writeShipmentProof } from "./services/shipmentPaymentProof";
import { approveShipmentProof } from "./services/shipmentProofApproval";
import { issueOriginalShipmentInvoice } from "./services/originalShipmentInvoice";
import { autoIssueShipmentInvoice } from "./services/autoInvoice";
import { previewShipmentPoints } from "./services/shipmentPoints";
import { adjustShipmentPriceLocked } from "./services/v414ShipmentPriceAdjustment";
import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from "./services/pricing";
import {
  createSeaSettlementContext,
  calculateConfirmedSeaSettlement,
} from "./services/seaExpressSettlement";
import {
  lockSeaExpressFinancialContext,
  reserveSeaExpressInvoice,
  reserveSeaExpressPayment,
} from "./services/seaExpressFinancialGuard";
import { registerCashWalletAppRoutes } from "./routers/cashWalletApp";
import * as referral from "./services/ordinaryReferralRewardBusinessBridge";
import * as agent from "./services/agentRewardBusinessBridge";
import * as protection from "./services/transportProtectionOriginalBridge";

const root = resolve("..");
const artifacts = resolve(
  process.env.CASH_CANONICAL_ARTIFACTS ?? root + "/tests/cash-canonical-1211"
);
const socket = process.env.CASH_CANONICAL_SOCKET ?? "";
const port = Number(process.env.CASH_CANONICAL_PORT);
const ddlPath = process.env.CASH_CANONICAL_DDL ?? "";
let pool: Pool,
  db: ReturnType<typeof drizzle>,
  service: ReturnType<typeof createCashWalletService>,
  http: Server | undefined;
const trace: string[] = [],
  completeTrace: string[] = [];
const tables = [
  S.users,
  S.wallets,
  S.transactions,
  S.shipments,
  S.payments,
  S.bankTransfers,
  S.invoices,
  S.paymentProofEvents,
  S.shipmentStatusEvents,
  S.activityLogs,
  S.notifications,
  S.notificationOutbox,
  S.packages,
  S.packageBoxes,
  S.shipmentBoxes,
  S.warehouses,
  S.systemSettings,
  S.adminRoles,
  S.adminRoleAssignments,
  S.mallOrders,
  S.mallOrderItems,
  S.mallFulfillmentGroups,
];
const names = tables.map(t => getTableConfig(t).name);
const dialect = new PgDialect();
function originalFixture(table: any) {
  const c = getTableConfig(table);
  return `CREATE TABLE "${c.name}" (${c.columns
    .map(col => {
      let type = col.getSQLType(),
        def = "";
      if (
        !/^(serial|integer|real|numeric|boolean|text|varchar|uuid|json|timestamp|bigint)/.test(
          type
        )
      )
        type = "text";
      if (col.default !== undefined && type !== "serial") {
        if (col.default instanceof SQL) {
          const sql = dialect.sqlToQuery(col.default);
          if (sql.params.length) throw Error("UNSUPPORTED_FIXTURE_DEFAULT");
          def = sql.sql;
        } else if (
          typeof col.default === "boolean" ||
          typeof col.default === "number"
        )
          def = String(col.default);
        else
          def = `'${String(typeof col.default === "string" ? col.default : JSON.stringify(col.default)).replaceAll("'", "''")}'`;
      }
      return `"${col.name}" ${type}${col.primary ? " PRIMARY KEY" : ""}${col.notNull ? " NOT NULL" : ""}${def ? ` DEFAULT ${def}` : ""}`;
    })
    .join(",")})`;
}
const member = { role: "MEMBER" as const, id: 10 },
  staff = { role: "STAFF" as const, id: 90, userId: 10 };
const q = (sql: string, values: unknown[] = []) => pool.query(sql, values);
const shipment = async () =>
  (await db.select().from(S.shipments).where(eq(S.shipments.id, 1)))[0];
const payment = async () =>
  (await db.select().from(S.payments).where(eq(S.payments.id, 1)))[0];
const wallet = async () =>
  (await db.select().from(S.wallets).where(eq(S.wallets.id, 1)))[0];
const count = async (table: string) =>
  Number((await q(`SELECT count(*) n FROM "${table}"`)).rows[0].n);
async function state() {
  const rows: Record<string, unknown> = {};
  for (const table of [
    ...names,
    "cash_wallet_operations",
    "warehouse_picking_tasks",
    "warehouse_picking_receipts",
    "warehouse_picking_audit",
  ])
    rows[table] = (
      await q(`SELECT * FROM "${table}" ORDER BY to_jsonb("${table}")::text`)
    ).rows;
  return rows;
}
async function unchanged(run: () => Promise<unknown>, message?: string) {
  const before = await state();
  await expect(run()).rejects.toThrow(message);
  expect(await state()).toEqual(before);
}
async function seed(sea = false, amount = 100.25) {
  await db.insert(S.users).values([
    {
      id: 10,
      openId: "cash-canonical-synthetic-member",
      isActive: true,
      name: "Synthetic",
      permissions: [],
    },
    { id: 20, openId: "cash-canonical-other", isActive: true },
    {
      id: 90,
      openId: "cash-canonical-synthetic-staff",
      role: "admin",
      isActive: true,
      permissions: [
        "super_admin",
        "shipments",
        "warehouse_scan",
        "warehouse_scope:1",
      ],
    },
  ]);
  await db.insert(S.warehouses).values({
    id: 1,
    code: "SYNTH",
    name: "Synthetic warehouse",
    recipient: "Synthetic",
    phone: "000000",
    address: "Synthetic only",
    isActive: true,
  });
  const parcels = [1, 2].map(id => ({
    id,
    userId: 10,
    warehouseId: 1,
    shipmentId: 1,
    status: "SHIPPED",
    trackingNumber: `CASH-CANONICAL-${id}`,
    productName: "Synthetic parcel",
    quantity: 1,
    billingCategory: "express",
    sourceOrderId: null,
    sourceOrderItemId: null,
    arrivedBoxesJson: [{ boxNumber: 1, type: "express", weight: 4 }],
  }));
  await db.insert(S.packages).values(parcels);
  let breakdown: any = {
    packages: parcels.map(p => ({ id: p.id })),
    finalTotal: amount,
  };
  let totals = {
    totalCost: amount,
    totalWeight: 8,
    totalCbm: 0.027,
    totalCai: 1,
  };
  if (sea) {
    const rates = normalizeRateConfig({
      ...DEFAULT_RATE_CONFIG,
      categories: {
        ...DEFAULT_RATE_CONFIG.categories,
        express: {
          name: "Synthetic sea",
          description: "",
          pricingMode: "sea_express",
          weightRate: 52,
          volumeRate: 52,
        },
      },
      seaExpress: { ...DEFAULT_RATE_CONFIG.seaExpress, minimumCharge: 0 },
    });
    const context = createSeaSettlementContext(parcels as any, rates, 0, 1)!;
    const priced = calculateConfirmedSeaSettlement(context, [
      {
        id: "A",
        packingUnit: "final_packed_unit",
        measurementStatus: "measured",
        length: 30,
        width: 30,
        height: 30,
        weight: 8,
        sources: [
          { packageId: 1, sourceBoxNumber: 1 },
          { packageId: 2, sourceBoxNumber: 1 },
        ],
      },
    ]);
    breakdown = {
      ...priced.breakdown,
      warehouseSnapshot: {
        id: 1,
        code: "SYNTH",
        name: "Synthetic warehouse",
        recipient: "Synthetic",
        phone: "000000",
        address: "Synthetic only",
        postalCode: "",
      },
      packingVerification: {
        source: "warehouse_admin",
        actorUserId: 90,
        warehouseId: 1,
        measuredAt: "2026-12-10T00:00:00.000Z",
        note: "Synthetic measured final packing",
        confirmedRevision: 2,
      },
    };
    totals = {
      totalCost: priced.totalCost,
      totalWeight: priced.totalActualWeight,
      totalCbm: priced.totalCbm,
      totalCai: priced.totalVolumetricCai,
    };
  }
  await db.insert(S.shipments).values({
    id: 1,
    userId: 10,
    shipmentNo: "CASH-CANONICAL-1",
    warehouseId: 1,
    packageCount: 2,
    status: "PENDING_PAYMENT",
    revision: 2,
    paymentMethod: "TRANSFER",
    recipientName: "Synthetic",
    phone: "000000",
    shippingAddress: "Synthetic Taiwan delivery",
    idNumber: "SYNTHETIC",
    carrierType: "宅配",
    ...totals,
    breakdownJson: breakdown,
  });
  await db.insert(S.shipmentStatusEvents).values({shipmentId:1,userId:10,status:"PENDING_PAYMENT",source:"shipment_create",action:"STATUS_CHANGE",shipmentRevision:2});
  await db.insert(S.shipmentBoxes).values(
    [1, 2].map(id => ({
      id,
      shipmentId: 1,
      packageId: id,
      sourceBoxNumber: 1,
      displaySequence: id,
      shipmentBoxNo: `SYNTH-BOX-${id}`,
      length: 30,
      width: 30,
      height: 30,
      weight: 4,
    }))
  );
  await db.insert(S.payments).values({
    id: 1,
    userId: 10,
    relatedType: "shipment",
    relatedId: 1,
    merchantTradeNo: "TRANSFER-CASH-CANONICAL-1",
    amount: totals.totalCost.toFixed(2),
    paymentMethod: "transfer",
    status: "pending",
  });
  await db
    .insert(S.wallets)
    .values({ id: 1, userId: 10, balance: "1000.00", points: "250.00" });
  await db.insert(S.systemSettings).values([
    {
      key: "feature_config",
      value: {
        walletEnabled: true,
        transferEnabled: true,
        pointsEnabled: true,
        agentSubscriptionEnabled: false,
        agentRewardsEnabled: false,
        privateVerificationSourceAnchorApproved: false,
      },
    },
    { key: "member_config", value: { enableReferral: false } },
    {
      key: "reward_config",
      value: { points_to_cash_rate: 1, max_redeem_percent: 0.2 },
    },
    { key: "cloudinary_cloud_name", value: "cash-canonical-synthetic" },
  ]);
}
async function apply(
  cashCents = "10025",
  operationKey = "cash_canonical_apply_1"
) {
  const preview = await service.previewShipment(
    { shipmentId: 1, cashCents },
    10
  );
  expect(
    preview,
    "canonical preview must be eligible without fake pricing callback"
  ).toMatchObject({ eligible: true, ineligibleReason: null });
  const input = {
    shipmentId: 1,
    cashCents,
    operationKey,
    expectedRevision: preview.revision,
    confirmationToken: preview.confirmationToken,
  };
  return { preview, input, result: await service.applyShipment(input, 10) };
}
async function mixedPaid() {
  const applied = await apply("4000");
  await reserveOriginalCashTransfer(
    {
      relatedType: "shipment",
      relatedId: 1,
      amount: 60.25,
      bankName: "SYNTHETIC",
      accountLast5: "00000",
    },
    10
  );
  const submission = await writeShipmentProof(
    {
      id: 1,
      expectedRevision: 3,
      expectedProofEventId: null,
      submissionKey: "cash_canonical_submit_1",
      proofUrl:
        "https://res.cloudinary.com/cash-canonical-synthetic/image/upload/synthetic.png",
    },
    member,
    "SUBMITTED"
  );
  await approveShipmentProof(
    {
      id: 1,
      expectedRevision: submission.revision,
      expectedProofEventId: submission.proofEventId,
      operationKey: "cash_canonical_approve_1",
    },
    staff
  );
  return applied;
}
async function delivery() {
  await db.transaction(async tx => {
    for (const status of ["PROCESSING", "SHIPPED", "DELIVERED"]) {
      const s = await lockShipmentRow(tx, 1);
      await updateShipmentLocked(
        tx,
        1,
        { status },
        {
          expectedRevision: s.revision,
          expectedStatus: s.status,
          actorUserId: 90,
          source: "admin_logistics",
        }
      );
    }
  });
}
const cancel = () =>
  cancelShipments(
    { ids: [1], source: "customer_cancel", single: true, expectedRevision: 3 },
    member
  );
async function fail(table: string, event: string, condition = "true") {
  await q(
    `CREATE FUNCTION synthetic_canonical_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF ${condition} THEN RAISE EXCEPTION 'SYNTHETIC_CANONICAL_LATE_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER synthetic_canonical_fail BEFORE ${event} ON "${table}" FOR EACH ROW EXECUTE FUNCTION synthetic_canonical_fail()`
  );
}
function invoiceData(amount = "100.25") {
  return {
    userId: 10,
    shipmentId: 1,
    orderId: "SH-CASH-CANONICAL-1",
    totalAmount: amount,
    salesAmount: amount,
    taxAmount: "0.00",
    buyerIdentifier: "0000000000",
    buyerName: "Synthetic",
    items: [
      {
        description: "Synthetic freight",
        quantity: 1,
        unitPrice: Number(amount),
        amount: Number(amount),
      },
    ],
  };
}

async function resetFixture() {
  await q("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  for (const table of tables) await q(originalFixture(table));
  await q('ALTER TABLE wallets ADD CONSTRAINT synthetic_wallet_owner_unique UNIQUE("userId")');
  await q(readFileSync(ddlPath, "utf8"));
  await q(readFileSync(resolve("drafts/12-warehouse-picking-draft.sql"), "utf8"));
}

describe.skipIf(process.env.CASH_CANONICAL_LOCAL_PG !== "1")(
  "canonical 1211 actual callback/original hooks/PG17",
  () => {
    beforeAll(async () => {
      if (
        process.env.DATABASE_URL ||
        process.env.POSTGRES_URL ||
        Object.keys(process.env).some(k => k.startsWith("PG") && k !== "PGTZ")
      )
        throw Error("FORMAL_CONNECTION_ENV_FORBIDDEN");
      if (
        !socket.startsWith("/tmp/cashcanonical1211-") ||
        !Number.isInteger(port) ||
        port < 20000 ||
        port > 65000
      )
        throw Error("EXACT_OWNED_UNIX_SOCKET_REQUIRED");
      if (!ddlPath.startsWith(root + "/") || !existsSync(ddlPath))
        throw Error("BACKEND_ACTUAL_CASH_DDL_REQUIRED");
      mkdirSync(artifacts, { recursive: true });
      pool = new Pool({
        host: socket,
        port,
        user: "cashcanonical1211",
        database: "cashcanonical1211_synthetic",
        ssl: false,
        max: 6,
        options: "-c statement_timeout=15000 -c lock_timeout=6000",
      });
      const info = (
        await q(
          "SELECT current_database() db,current_user usr,current_setting('server_version_num')::int version,current_setting('listen_addresses') listen,current_setting('unix_socket_directories') socket"
        )
      ).rows[0];
      expect(info).toMatchObject({
        db: "cashcanonical1211_synthetic",
        usr: "cashcanonical1211",
        listen: "",
        socket,
      });
      expect(info.version).toBeGreaterThanOrEqual(170000);
      expect(info.version).toBeLessThan(180000);
      writeFileSync(
        artifacts + "/server.json",
        JSON.stringify(info, null, 2) + "\n"
      );
      db = drizzle(pool, {
        logger: {
          logQuery(sql) {
            trace.push(sql);
            completeTrace.push(sql);
          },
        },
      });
      binding.db = db;
      service = createCashWalletService(db);
      installCashWalletIntegration();
    }, 30000);
    beforeEach(async () => {
      vi.restoreAllMocks();
      vi.useRealTimers();
      provider.issue.mockClear();
      await resetFixture();
      await seed();
      trace.length = 0;
    }, 30000);
    afterAll(async () => {
      vi.useRealTimers();
      vi.restoreAllMocks();
      if (http)
        await new Promise<void>((r, e) =>
          http!.close(err => (err ? e(err) : r()))
        );
      if (pool) await pool.end();
      writeFileSync(
        artifacts + "/sql-trace.log",
        completeTrace.join("\n") + "\n"
      );
      const files = [
        "server/services/cashWalletComposition.ts",
        "server/services/cashWallet.ts",
        "server/services/cashFundingIntegration.ts",
        "server/services/cashFundingHooks.ts",
        "server/services/ordinaryReferralRewardBusinessBridge.ts",
        "server/services/agentRewardBusinessBridge.ts",
        "server/services/transportProtectionOriginalBridge.ts",
        "drizzle/schema.ts",
        "drizzle/cashWalletSchema.ts",
        "shared/cashWallet.ts",
        "server/services/cashTransferIntegration.ts",
        "server/services/shipmentLifecycle.ts",
        "server/services/shipmentCompletion.ts",
        "server/services/warehouseCompletion.ts",
        "server/services/shipmentCancellation.ts",
        "server/services/originalShipmentInvoice.ts",
        "server/services/seaExpressFinancialGuard.ts",
        "server/cash-canonical-1211.pg.test.ts",
        "../tools/cash-canonical-1211-pg.sh",
        ddlPath,
      ];
      writeFileSync(
        artifacts + "/source-binding.json",
        JSON.stringify(
          files.map(file => ({
            file,
            sha256: createHash("sha256")
              .update(readFileSync(file))
              .digest("hex"),
          })),
          null,
          2
        ) + "\n"
      );
    }, 30000);

    it("FULL canonical callback pays original D, prospective PENDING authority, true hooks NONE/OFF, no manufactured proof", async () => {
      const callback = vi.spyOn(
        canonicalCashWalletIntegration,
        "fullCashPaidTx"
      );
      const r = vi.spyOn(referral, "captureShipmentReferralRewardPayment"),
        a = vi.spyOn(agent, "captureShipmentPrivatePurchaseAnchor"),
        p = vi.spyOn(protection, "captureOriginalProtectionPayment");
      const before = await shipment();
      const { result } = await apply();
      expect(callback).toHaveBeenCalledOnce();
      expect(callback.mock.calls[0][0].shipment).toMatchObject({
        status: "PENDING_PAYMENT",
        revision: 2,
      });
      expect(result).toMatchObject({
        mode: "CASH_FULL",
        feeCents: "10025",
        paymentState: "PAID",
        shipmentStatus: "PENDING",
        revision: 3,
        remainingTransferCents: "0",
      });
      expect(await shipment()).toMatchObject({
        status: "PENDING",
        revision: 3,
        paymentProof: null,
        totalCost: 100.25,
        breakdownJson: before.breakdownJson,
        pointsUsed: before.pointsUsed,
        pointsDiscount: before.pointsDiscount,
      });
      expect(await payment()).toMatchObject({
        id: 1,
        amount: "100.25",
        status: "paid",
        paymentDate: new Date(result.paidAt!),
      });
      expect(await wallet()).toMatchObject({
        balance: "899.75",
        points: "250.00",
      });
      expect(await count("cash_wallet_operations")).toBe(1);
      expect(await count("payments")).toBe(1);
      expect(await count("bank_transfers")).toBe(0);
      expect(await count("payment_proof_events")).toBe(0);
      for (const h of [r, a, p]) expect(h).toHaveBeenCalledOnce();
      expect(await r.mock.results[0].value).toMatchObject({
        decision: {
          branch: "NONE",
          proofEventId: null,
          cashOperationId: result.operationId,
        },
      });
      expect(await a.mock.results[0].value).toEqual({ state: "OFF" });
      expect(await p.mock.results[0].value).toEqual({ state: "OFF" });
      expect(
        (
          await q(
            "SELECT metadata FROM shipment_status_events WHERE action='REFERRAL_REWARD_DECIDED'"
          )
        ).rows[0].metadata
      ).toMatchObject({
        branch: "NONE",
        proofEventId: null,
        cashOperationId: result.operationId,
      });
    });
    it("FULL replay/projection are read only and original result is never changed", async () => {
      const { input, result } = await apply();
      const before = await state();
      expect(await service.applyShipment(input, 10)).toEqual({
        ...result,
        replayed: true,
      });
      expect(await readCashFundingProjection(db, 1, 10)).toMatchObject({
        kind: "CASH_FULL",
        feeCents: "10025",
        cashCents: "10025",
        transferCents: "0",
        paymentState: "paid",
        operationId: result.operationId,
      });
      expect(await state()).toEqual(before);
    });
    it("FULL original warehouse create/scan/complete and delivered completion accept true cash without APPROVED", async () => {
      await apply();
      const w = createWarehouseCompletionService();
      const base = { warehouseId: 1, shipmentId: 1, expectedRevision: 3 };
      let r = await w.write(90, {
        ...base,
        action: "CREATE",
        expectedTaskRevision: 0,
        operationKey: "canonical_picking_create_1",
      });
      for (const id of [1, 2])
        r = await w.write(90, {
          ...base,
          action: "SCAN",
          boxId: id,
          scannedCode: `SYNTH-BOX-${id}`,
          expectedTaskRevision: r.task.revision,
          operationKey: `canonical_picking_scan_${id}`,
        });
      r = await w.write(90, {
        ...base,
        action: "COMPLETE",
        expectedTaskRevision: r.task.revision,
        operationKey: "canonical_picking_complete_1",
      });
      expect(r.task.state).toBe("COMPLETED");
      await delivery();
      const s = await shipment();
      const result = await confirmShipmentComplete(
        {
          shipmentId: 1,
          expectedRevision: s.revision,
          requestKey: "cash_canonical_completion_1",
        },
        member
      );
      expect(result.replayed).toBe(false);
      expect(result.completion.completedAt).not.toBeNull();
      expect(await count("payment_proof_events")).toBe(0);
      expect(await count("bank_transfers")).toBe(0);
    });
    it("MIXED original transfer amount T, canonical payment D and replay single original transfer", async () => {
      await apply("4000");
      const input = { relatedType: "shipment", relatedId: 1, amount: 60.25 };
      const first = await reserveOriginalCashTransfer(input, 10);
      const before = await state();
      expect(await reserveOriginalCashTransfer(input, 10)).toEqual(first);
      expect(await state()).toEqual(before);
      expect((await db.select().from(S.bankTransfers))[0]).toMatchObject({
        amount: "60.25",
        paymentId: 1,
        status: "pending",
      });
      expect(await payment()).toMatchObject({
        amount: "100.25",
        status: "pending",
      });
      await unchanged(() =>
        reserveOriginalCashTransfer({ ...input, amount: 100.25 }, 10)
      );
    });
    it("MIXED original transfer honors disabled canonical gate with zero SQL writes", async () => {
      await apply("4000");
      await q(
        `UPDATE system_settings SET value='{"walletEnabled":false,"transferEnabled":true,"pointsEnabled":true}' WHERE "settingKey"='feature_config'`
      );
      await unchanged(() =>
        reserveOriginalCashTransfer(
          { relatedType: "shipment", relatedId: 1, amount: 60.25 },
          10
        )
      );
      expect(await count("bank_transfers")).toBe(0);
      expect(await count("payments")).toBe(1);
    });
    it("MIXED real proof APPROVED provides completion/warehouse authority and true original hooks", async () => {
      const r = vi.spyOn(referral, "captureShipmentReferralRewardPayment"),
        a = vi.spyOn(agent, "captureShipmentPrivatePurchaseAnchor"),
        p = vi.spyOn(protection, "captureOriginalProtectionPayment");
      await mixedPaid();
      expect(await payment()).toMatchObject({
        amount: "100.25",
        status: "paid",
      });
      const t = (await db.select().from(S.bankTransfers))[0],
        proofs = await db.select().from(S.paymentProofEvents);
      expect(t).toMatchObject({
        amount: "60.25",
        status: "approved",
        reviewedBy: 90,
      });
      expect(proofs.filter(e => e.eventType === "APPROVED")).toHaveLength(1);
      expect(proofs.find(e => e.eventType === "APPROVED")!.createdAt).toEqual(
        (await payment()).paymentDate
      );
      for (const h of [r, a, p]) expect(h).toHaveBeenCalledOnce();
      expect(
        await createWarehouseCompletionService().detail(90, {
          shipmentId: 1,
          warehouseId: 1,
        })
      ).toMatchObject({ boxCount: 2 });
      await delivery();
      expect(
        (
          await confirmShipmentComplete(
            {
              shipmentId: 1,
              expectedRevision: (await shipment()).revision,
              requestKey: "canonical_mixed_complete_1",
            },
            member
          )
        ).replayed
      ).toBe(false);
      expect(await count("cash_wallet_operations")).toBe(1);
    });
    it("MIXED paid status plus approved T without original APPROVED proof is rejected", async () => {
      await apply("4000");
      await reserveOriginalCashTransfer(
        { relatedType: "shipment", relatedId: 1, amount: 60.25 },
        10
      );
      const at = new Date();
      await db.update(S.payments).set({ status: "paid", paymentDate: at });
      await db
        .update(S.bankTransfers)
        .set({ status: "approved", reviewedAt: at, reviewedBy: 90 });
      await unchanged(() =>
        db.transaction(async tx =>
          assertOriginalCashPaidTx(tx, await lockShipmentRow(tx, 1))
        )
      );
    });
    it("FULL rejects original transfer, proof and cancellation with no additional writes", async () => {
      await apply();
      await unchanged(() =>
        reserveOriginalCashTransfer(
          { relatedType: "shipment", relatedId: 1, amount: 100.25 },
          10
        )
      );
      await unchanged(() =>
        writeShipmentProof(
          {
            id: 1,
            expectedRevision: 3,
            expectedProofEventId: null,
            submissionKey: "canonical_full_fakeproof",
            proofUrl: "https://example.invalid/synthetic.png",
          },
          member,
          "SUBMITTED"
        )
      );
      await unchanged(cancel);
    });
    it("MIXED approved original paid cancellation remains blocked", async () => {
      await mixedPaid();
      await unchanged(() =>
        cancelShipments(
          { ids: [1], source: "customer_cancel", single: true },
          member
        )
      );
    });
    it("MIXED original cancel restores C exactly once and original package unlink in same TX", async () => {
      const { result } = await apply("4000");
      expect((await cancel()).cancelled).toEqual([1]);
      expect(await wallet()).toMatchObject({
        balance: "1000.00",
        points: "250.00",
      });
      expect(await shipment()).toMatchObject({
        status: "CANCELLED",
        revision: 4,
      });
      expect(
        (await db.select().from(S.packages)).every(
          p => p.shipmentId === null && p.status === "RECEIVED"
        )
      ).toBe(true);
      const release = (
        await q(
          "SELECT * FROM cash_wallet_operations WHERE kind='SHIPMENT_RELEASE'"
        )
      ).rows;
      expect(release).toHaveLength(1);
      expect(release[0]).toMatchObject({
        amount_cents: "4000",
        reverses_operation_id: result.operationId,
      });
      const before = await state();
      await expect(
        cancelShipments(
          { ids: [1], source: "customer_cancel", single: true },
          member
        )
      ).rejects.toThrow();
      expect(await state()).toEqual(before);
      expect(await count("cash_wallet_operations")).toBe(2);
    });
    it.each(["unlink", "release_audit", "source"])(
      "cancel %s failure retains cash/points/status/packages/events in one rollback",
      async kind => {
        await apply("4000");
        if (kind === "unlink")
          await fail("packages", "UPDATE", 'NEW."shipmentId" IS NULL');
        if (kind === "release_audit")
          await fail(
            "activity_logs",
            "INSERT",
            "NEW.action='SHIPMENT_RELEASE'"
          );
        if (kind === "source")
          await q(
            'UPDATE packages SET "sourceOrderId"=999,"sourceOrderItemId"=999 WHERE id=1'
          );
        await unchanged(cancel);
        expect(await count("cash_wallet_operations")).toBe(1);
        expect(await wallet()).toMatchObject({
          balance: "960.00",
          points: "250.00",
        });
      }
    );
    it("late real ordinary hook SQL failure rolls back entire FULL apply, paid, revision, balance and event", async () => {
      await fail(
        "shipment_status_events",
        "INSERT",
        "NEW.action='REFERRAL_REWARD_DECIDED'"
      );
      await unchanged(() => apply());
      expect(await payment()).toMatchObject({
        status: "pending",
        paymentDate: null,
      });
      expect(await count("cash_wallet_operations")).toBe(0);
    });
    it("cash after funding freezes original points/price/owner/warehouse/snapshot through real SQL guard", async () => {
      await apply("4000");
      await unchanged(() =>
        previewShipmentPoints({ shipmentId: 1, usePoints: "1.00" }, 10)
      );
      await unchanged(() =>
        db.transaction(tx =>
          adjustShipmentPriceLocked(
            tx,
            1,
            { totalCost: 101, feeAdjustNote: "Synthetic attempted repricing" },
            { expectedRevision: 3, actorUserId: 90 }
          )
        )
      );
      for (const patch of [
        { userId: 20 },
        { warehouseId: 2 },
        { pointsUsed: "1.00" },
        { breakdownJson: { finalTotal: 100.25 } },
      ])
        await unchanged(() =>
          db.transaction(tx =>
            updateShipmentLocked(tx, 1, patch, {
              expectedRevision: 3,
              actorUserId: 90,
            })
          )
        );
    });
    it("no operation pseudo FULL cannot use canonical lifecycle authority or completion", async () => {
      await db
        .update(S.payments)
        .set({ status: "paid", paymentDate: new Date() });
      await unchanged(() =>
        db.transaction(tx =>
          updateShipmentLocked(
            tx,
            1,
            { status: "PENDING" },
            {
              expectedRevision: 2,
              actorUserId: 10,
              source: "cash_wallet",
              cashPaidOperationId: "11111111-1111-4111-8111-111111111111",
            }
          )
        )
      );
      await q(
        "UPDATE shipments SET status='DELIVERED',\"deliveredAt\"=now(),revision=3 WHERE id=1"
      );
      await unchanged(() =>
        confirmShipmentComplete(
          {
            shipmentId: 1,
            expectedRevision: 3,
            requestKey: "canonical_pseudofull_1",
          },
          member
        )
      );
    });
    it("second canonical payment makes real funding authority fail closed", async () => {
      await apply();
      await db.insert(S.payments).values({
        id: 2,
        userId: 10,
        relatedType: "shipment",
        relatedId: 1,
        merchantTradeNo: "SYNTHETIC-SECOND-PAYMENT",
        amount: "100.25",
        paymentMethod: "transfer",
        status: "paid",
        paymentDate: new Date(),
      });
      await unchanged(() =>
        db.transaction(async tx =>
          assertOriginalCashPaidTx(tx, await lockShipmentRow(tx, 1))
        )
      );
    });
    it("future cash paid operation/event/payment is not accepted as present financial authority", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2099-01-01T00:00:00Z"));
      try {
        await apply();
      } finally {
        vi.useRealTimers();
      }
      await unchanged(() =>
        db.transaction(async tx =>
          assertOriginalCashPaidTx(tx, await lockShipmentRow(tx, 1))
        )
      );
    });
    it("original non-sea invoice reserves D before local dispatch and rejects T/rounded D", async () => {
      await mixedPaid();
      const dispatch = vi.fn(async () => {
        expect((await db.select().from(S.invoices))[0]).toMatchObject({
          totalAmount: "100.25",
          status: "error",
          amegoResponse: { piggyOriginalIssueV1: { state: "DISPATCHING" } },
        });
        return {
          status: "issued" as const,
          invoiceNumber: "SYNTHETIC-ONLY-001",
          invoiceDate: new Date(),
        };
      });
      await unchanged(() =>
        issueOriginalShipmentInvoice(invoiceData("60.25"), dispatch)
      );
      await unchanged(() =>
        issueOriginalShipmentInvoice(invoiceData("100.00"), dispatch)
      );
      await unchanged(() =>
        issueOriginalShipmentInvoice(
          {
            ...invoiceData(),
            items: [
              {
                description: "Synthetic freight",
                quantity: 1,
                unitPrice: 60.25,
                amount: 60.25,
              },
            ],
          },
          dispatch
        )
      );
      expect(dispatch).not.toHaveBeenCalled();
      const result = await issueOriginalShipmentInvoice(
        invoiceData(),
        dispatch
      );
      expect(result).toMatchObject({
        totalAmount: "100.25",
        status: "issued",
        orderId: "SH-CASH-CANONICAL-1",
      });
      expect(dispatch).toHaveBeenCalledOnce();
      await unchanged(() =>
        issueOriginalShipmentInvoice(invoiceData(), dispatch)
      );
      expect(dispatch).toHaveBeenCalledOnce();
    });
    it("original invoice finish re-reads cash authority after local dispatch, never writes wrong invoice", async () => {
      await apply();
      await expect(
        issueOriginalShipmentInvoice(invoiceData(), async () => {
          await q("UPDATE payments SET amount='100.00' WHERE id=1");
          return { status: "issued", invoiceNumber: "SYNTHETIC-WRONG" };
        })
      ).rejects.toThrow();
      expect((await db.select().from(S.invoices))[0]).toMatchObject({
        status: "error",
        totalAmount: "100.25",
        invoiceNumber: null,
      });
    });
    it.each(["total", "items"])(
      "original invoice finish %s mutation rejects and retains original D reservation",
      async kind => {
        await apply();
        const dispatch = vi.fn(async () => ({
          status: "issued" as const,
          invoiceNumber: "SYNTHETIC-WRONG",
          ...(kind === "total"
            ? { totalAmount: "60.25" }
            : {
                items: [
                  {
                    description: "Synthetic freight",
                    quantity: 1,
                    unitPrice: 60.25,
                    amount: 60.25,
                  },
                ],
              }),
        }));
        await expect(
          issueOriginalShipmentInvoice(invoiceData(), dispatch)
        ).rejects.toThrow();
        expect((await db.select().from(S.invoices))[0]).toMatchObject({
          status: "error",
          totalAmount: "100.25",
          invoiceNumber: null,
        });
        await unchanged(() =>
          issueOriginalShipmentInvoice(invoiceData(), dispatch)
        );
        expect(dispatch).toHaveBeenCalledOnce();
      }
    );
    it("autoInvoice fractional D cannot silently issue rounded invoice or call actual provider", async () => {
      await apply();
      await db.insert(S.systemSettings).values([
        { key: "auto_invoice_enabled", value: true },
        { key: "auto_invoice_on_shipment", value: true },
        { key: "invoice_default_carrier_type", value: "0" },
      ]);
      expect(
        await autoIssueShipmentInvoice({
          userId: 10,
          shipmentId: 1,
          shipmentNo: "CASH-CANONICAL-1",
          amount: 100.25,
          paymentMethod: "TRANSFER",
        })
      ).toBeNull();
      expect(await count("invoices")).toBe(0);
      expect(provider.issue).not.toHaveBeenCalled();
    });
    it.each([
      [false, null], [false, "transfer"], [false, "ecpay"],
      [true, null], [true, "transfer"], [true, "ecpay"],
    ] as const)("cash transfer sea=%s gateway=%s accepts only the legacy label without manufacturing authority", async (sea, gateway) => {
      await resetFixture();
      await seed(sea);
      // ecpay remains the real schema default; do not rewrite it to wash the fixture green.
      expect((await payment()).paymentGateway).toBe("ecpay");
      if (gateway !== "ecpay") await q('UPDATE payments SET "paymentGateway"=$1 WHERE id=1', [gateway]);
      const original = await payment(), feeCents = original.amount.replace(".", ""), before = await state();
      const preview = await service.previewShipment({ shipmentId: 1, cashCents: feeCents }, 10);
      expect(preview).toMatchObject({ eligible: true, ineligibleReason: null, mode: "CASH_FULL" });
      expect(await state()).toEqual(before);
      const { result } = await apply(feeCents);
      expect(await payment()).toMatchObject({ id: original.id, merchantTradeNo: original.merchantTradeNo, amount: original.amount, paymentMethod: "transfer", paymentGateway: gateway, status: "paid", paymentDate: new Date(result.paidAt!) });
      expect(await readCashFundingProjection(db, 1, 10)).toMatchObject({ kind: "CASH_FULL", operationId: result.operationId, feeCents, cashCents: feeCents, transferCents: "0" });
      expect(await count("payments")).toBe(1);
      expect(await count("cash_wallet_operations")).toBe(1);
      expect(await count("bank_transfers")).toBe(0);
      expect(await count("payment_proof_events")).toBe(0);
      expect(provider.issue).not.toHaveBeenCalled();
    });
    it.each([
      [false, "newebpay"], [false, "sinopac"], [false, "unknown_provider"],
      [true, "newebpay"], [true, "sinopac"], [true, "unknown_provider"],
    ])("cash transfer sea=%s rejects provider label %s with zero mutation", async (sea, gateway) => {
      await resetFixture();
      await seed(Boolean(sea));
      const feeCents = (await payment()).amount.replace(".", "");
      const good = await service.previewShipment({ shipmentId: 1, cashCents: feeCents }, 10);
      expect(good.eligible).toBe(true);
      await q('UPDATE payments SET "paymentGateway"=$1 WHERE id=1', [gateway]);
      const before = await state();
      expect(await service.previewShipment({ shipmentId: 1, cashCents: feeCents }, 10)).toMatchObject({ eligible: false, ineligibleReason: "CASH_PAYMENT_IDENTITY_MISMATCH", confirmationToken: null });
      expect(await state()).toEqual(before);
      await unchanged(() => service.applyShipment({ shipmentId: 1, cashCents: feeCents, operationKey: "canonical_provider_reject_1", expectedRevision: good.revision, confirmationToken: good.confirmationToken }, 10), "CASH_PAYMENT_IDENTITY_MISMATCH");
      expect(await count("cash_wallet_operations")).toBe(0);
      expect(provider.issue).not.toHaveBeenCalled();
    });
    it.each([
      [false, "ecpayTradeNo"], [false, "ecpayResponse"], [false, "vAccount"],
      [true, "ecpayTradeNo"], [true, "ecpayResponse"], [true, "vAccount"],
    ])("legacy ecpay sea=%s still rejects actual external %s evidence without writes", async (sea, field) => {
      await resetFixture();
      await seed(Boolean(sea));
      const feeCents = (await payment()).amount.replace(".", ""), good = await service.previewShipment({ shipmentId: 1, cashCents: feeCents }, 10);
      expect(good.eligible).toBe(true);
      await q(`UPDATE payments SET "${field}"=$1 WHERE id=1`, [field === "ecpayResponse" ? JSON.stringify({ syntheticExternal: true }) : "SYNTHETIC-EXTERNAL"]);
      expect((await payment()).paymentGateway).toBe("ecpay");
      const before = await state();
      expect(await service.previewShipment({ shipmentId: 1, cashCents: feeCents }, 10)).toMatchObject({ eligible: false, ineligibleReason: "CASH_PAYMENT_IDENTITY_MISMATCH", confirmationToken: null });
      expect(await state()).toEqual(before);
      await unchanged(() => service.applyShipment({ shipmentId: 1, cashCents: feeCents, operationKey: "canonical_external_reject_1", expectedRevision: good.revision, confirmationToken: good.confirmationToken }, 10), "CASH_PAYMENT_IDENTITY_MISMATCH");
      expect(await count("cash_wallet_operations")).toBe(0);
    });
    it.each([false, true])("legacy ecpay sea=%s requires explicit transfer method with zero mutation", async sea => {
      await resetFixture();
      await seed(sea);
      const feeCents = (await payment()).amount.replace(".", ""), good = await service.previewShipment({ shipmentId: 1, cashCents: feeCents }, 10);
      expect(good.eligible).toBe(true);
      await q('UPDATE payments SET "paymentMethod"=\'credit_card\' WHERE id=1');
      const before = await state();
      expect(await service.previewShipment({ shipmentId: 1, cashCents: feeCents }, 10)).toMatchObject({ eligible: false, ineligibleReason: "CASH_PAYMENT_IDENTITY_MISMATCH", confirmationToken: null });
      expect(await state()).toEqual(before);
      await unchanged(() => service.applyShipment({ shipmentId: 1, cashCents: feeCents, operationKey: "canonical_method_reject_1", expectedRevision: good.revision, confirmationToken: good.confirmationToken }, 10), "CASH_PAYMENT_IDENTITY_MISMATCH");
    });
    it.each([
      ["CASH_FULL", "newebpay"], ["CASH_FULL", "sinopac"], ["CASH_FULL", "unknown_provider"],
      ["MIXED", "newebpay"], ["MIXED", "sinopac"], ["MIXED", "unknown_provider"],
    ])("SEA genuine %s funding rejects changed provider %s under locked authority without mutation", async (mode, gateway) => {
      await resetFixture();
      await seed(true);
      expect((await payment()).paymentGateway).toBe("ecpay");
      await apply(mode === "CASH_FULL" ? (await payment()).amount.replace(".", "") : "20000");
      await q('UPDATE payments SET "paymentGateway"=$1 WHERE id=1', [gateway]);
      await unchanged(() => db.transaction(tx => lockSeaExpressFinancialContext(tx, 1, member)), "SEA_CASH_PAYMENT_IDENTITY_MISMATCH");
      expect(await count("cash_wallet_operations")).toBe(1);
      expect(provider.issue).not.toHaveBeenCalled();
    });
    it("SEA FULL canonical apply creates genuine PAID intent on frozen D without transfer/proof/provider gateway", async () => {
      await resetFixture();
      await seed(true);
      const fee = (await payment()).amount;
      const cents = fee.replace(".", "");
      const { result } = await apply(cents);
      const intents = (
        await q(
          "SELECT * FROM shipment_status_events WHERE action='SEA_FINANCIAL_INTENT'"
        )
      ).rows;
      expect(intents).toHaveLength(1);
      expect(intents[0].metadata).toMatchObject({
        state: "PAID",
        amount: fee,
        cashOperationId: result.operationId,
        cashPaidEventId: result.eventId,
        cashPaidAt: result.paidAt,
      });
      expect(intents[0].metadata.gateway).toBeUndefined();
      expect(intents[0].metadata.cashRequestHash).toMatch(/^[a-f0-9]{64}$/);
      expect(await count("bank_transfers")).toBe(0);
      expect(await count("payment_proof_events")).toBe(0);
      const inv = await reserveSeaExpressInvoice(
        { relatedType: "shipment", relatedId: 1 },
        member
      );
      expect(inv.handled).toBe(true);
      if (inv.handled) expect(inv.value.invoice.totalAmount).toBe(fee);
    });
    it("SEA MIXED frozen D reservation uses true T and rejects D or changed original package basis", async () => {
      await resetFixture();
      await seed(true);
      await apply("20000");
      const fee = Number((await payment()).amount);
      await unchanged(() =>
        reserveSeaExpressPayment(
          {
            relatedType: "shipment",
            relatedId: 1,
            amount: fee,
            merchantTradeNo: "TRANSFER-CASH-CANONICAL-1",
            paymentMethod: "transfer",
            gateway: "transfer",
          },
          member
        )
      );
      const r = await reserveSeaExpressPayment(
        {
          relatedType: "shipment",
          relatedId: 1,
          amount: fee - 200,
          merchantTradeNo: "TRANSFER-CASH-CANONICAL-1",
          paymentMethod: "transfer",
          gateway: "transfer",
        },
        member
      );
      expect(r.handled).toBe(true);
      if (r.handled) {
        expect(r.value.payment.amount).toBe(fee.toFixed(2));
        expect(r.value.transfer?.amount).toBe((fee - 200).toFixed(2));
      }
      await q(
        'UPDATE packages SET "arrivedBoxesJson"=\'[{"boxNumber":1,"type":"express","weight":9}]\' WHERE id=1'
      );
      await unchanged(() =>
        db.transaction(async tx =>
          lockSeaExpressFinancialContext(tx, 1, member)
        )
      );
    });
    it.each(["NOT_SENT", "READY", "RESERVED"])(
      "SEA MIXED original reservation %s safely cancels, releases C once, preserves intent identity",
      async intentState => {
        await resetFixture();
        await seed(true);
        await apply("20000");
        const r = await reserveSeaExpressPayment(
          {
            relatedType: "shipment",
            relatedId: 1,
            amount: Number((await payment()).amount) - 200,
            merchantTradeNo: "TRANSFER-CASH-CANONICAL-1",
            paymentMethod: "transfer",
            gateway: "transfer",
          },
          member
        );
        expect(r.handled).toBe(true);
        await q(
          "UPDATE shipment_status_events SET metadata=jsonb_set(metadata::jsonb,'{state}',to_jsonb($1::text))::json WHERE action='SEA_FINANCIAL_INTENT'",
          [intentState]
        );
        const original = (
          await q(
            "SELECT metadata FROM shipment_status_events WHERE action='SEA_FINANCIAL_INTENT'"
          )
        ).rows[0].metadata;
        expect((await cancel()).cancelled).toEqual([1]);
        expect(await wallet()).toMatchObject({
          balance: "1000.00",
          points: "250.00",
        });
        expect(
          (
            await q(
              "SELECT metadata FROM shipment_status_events WHERE action='SEA_FINANCIAL_INTENT'"
            )
          ).rows[0].metadata
        ).toEqual(original);
        expect(
          (
            await q(
              "SELECT count(*) n FROM cash_wallet_operations WHERE kind='SHIPMENT_RELEASE'"
            )
          ).rows[0].n
        ).toBe("1");
        await unchanged(() =>
          cancelShipments(
            { ids: [1], source: "customer_cancel", single: true },
            member
          )
        );
      }
    );
    it("SEA MIXED UNKNOWN original intent cannot cancel or release cash", async () => {
      await resetFixture();
      await seed(true);
      await apply("20000");
      await reserveSeaExpressPayment(
        {
          relatedType: "shipment",
          relatedId: 1,
          amount: Number((await payment()).amount) - 200,
          merchantTradeNo: "TRANSFER-CASH-CANONICAL-1",
          paymentMethod: "transfer",
          gateway: "transfer",
        },
        member
      );
      await q(
        "UPDATE shipment_status_events SET metadata=jsonb_set(metadata::jsonb,'{state}','\"UNKNOWN\"'::jsonb)::json WHERE action='SEA_FINANCIAL_INTENT'"
      );
      await unchanged(cancel);
      expect(await count("cash_wallet_operations")).toBe(1);
    });
    it("SEA FULL PAID genuine intent remains blocked from cancellation", async () => {
      await resetFixture();
      await seed(true);
      await apply((await payment()).amount.replace(".", ""));
      await unchanged(cancel);
      expect(await count("cash_wallet_operations")).toBe(1);
    });
    it("real Express REST preview/apply/header/receipt reuse canonical service and reject body identity", async () => {
      const app = express();
      app.use(express.json());
      app.use((req, _res, next) => {
        (req as any).appUser = { id: 10, role: "user", isActive: true };
        next();
      });
      registerCashWalletAppRoutes(app, {
        ok: (res, data) => res.json({ data, error: null }),
        callerError: (res, e: any) =>
          res
            .status(e.code === "UNAUTHORIZED" ? 401 : 409)
            .json({ data: null, error: { code: e.code, message: e.message } }),
      });
      http = app.listen(0, "127.0.0.1");
      await new Promise<void>(r => http!.once("listening", r));
      const address = http.address() as { port: number },
        url = `http://127.0.0.1:${address.port}`;
      const post = (path: string, body: unknown, key?: string) =>
        fetch(url + path, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(key ? { "Idempotency-Key": key } : {}),
          },
          body: JSON.stringify(body),
        });
      const previewResponse = await post("/api/v1/shipments/1/cash/preview", {
        cashCents: "4000",
      });
      expect(previewResponse.headers.get("cache-control")).toContain(
        "no-store"
      );
      const preview = (await previewResponse.json()).data;
      expect(preview.eligible).toBe(true);
      const body = {
        cashCents: "4000",
        expectedRevision: preview.revision,
        confirmationToken: preview.confirmationToken,
      };
      expect(
        (
          await post("/api/v1/shipments/1/cash", {
            ...body,
            operationKey: "canonical_bad_body",
          })
        ).status
      ).toBe(400);
      expect(
        (
          await post(
            "/api/v1/shipments/1/cash",
            { ...body, userId: 90 },
            "canonical_rest_key_1"
          )
        ).status
      ).toBe(400);
      const applied = await post(
        "/api/v1/shipments/1/cash",
        body,
        "canonical_rest_key_1"
      );
      expect(applied.status).toBe(200);
      expect((await applied.json()).data).toMatchObject({
        mode: "MIXED",
        feeCents: "10025",
        remainingTransferCents: "6025",
      });
      for (const path of [
        "/api/v1/cash-wallet?userId=90",
        "/api/v1/cash-wallet/operations?limit=10&limit=20",
        "/api/v1/cash-wallet/receipt?key=canonical_rest_key_1&role=admin",
      ])
        expect((await fetch(url + path)).status).toBe(400);
      const receipt = await fetch(
        url + "/api/v1/cash-wallet/receipt?key=canonical_rest_key_1"
      );
      expect((await receipt.json()).data.state).toBe("CONFIRMED");
      expect(await count("cash_wallet_operations")).toBe(1);
      await new Promise<void>((r, e) =>
        http!.close(err => (err ? e(err) : r()))
      );
      http = undefined;
    });
  }
);
