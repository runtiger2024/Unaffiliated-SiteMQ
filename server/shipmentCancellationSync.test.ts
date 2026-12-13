import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { asc, eq, getTableColumns } from "drizzle-orm";
import { readFileSync } from "node:fs";

const io = vi.hoisted(() => ({ db: null as any, forbiddenCalls: 0 }));
vi.mock("./db", () => ({
  getDb: async () => io.db,
  withTransaction: (run: any) => io.db.transaction(run),
  getSettingByKey: async () => null,
  getUserPermissions: async () => [],
  getOrCreateWallet: async (userId: number, tx: any) => {
    const [wallet] = await tx
      .select()
      .from(wallets)
      .where(eq(wallets.userId, userId));
    if (!wallet) throw Error("SYNTHETIC_WALLET_REQUIRED");
    return wallet;
  },
}));
vi.mock("./_core/env", () => ({ ENV: { isProduction: false } }));
vi.mock("./services/amego", () => ({
  getShipmentInvoiceMerchantIdentity: async () => {
    io.forbiddenCalls++;
    throw Error("REAL_PROVIDER_FORBIDDEN");
  },
  queryShipmentInvoiceExact: async () => {
    io.forbiddenCalls++;
    throw Error("REAL_PROVIDER_FORBIDDEN");
  },
  voidShipmentInvoiceExact: async () => {
    io.forbiddenCalls++;
    throw Error("REAL_PROVIDER_FORBIDDEN");
  },
  shipmentMerchantBan: (value: string) => {
    const match = /^AMEGO:(\d{8}):shipment-v1$/.exec(value);
    if (!match) throw Error("SYNTHETIC_MERCHANT_REQUIRED");
    return match[1];
  },
}));
// Same unrelated-effect boundaries as the existing PG cancellation suite. Source locks,
// lifecycle, original paid receipts, parcel release, financial fences and writes are real.
vi.mock("./services/agentRewardBusinessBridge", () => ({
  returnShipmentAgentRewardSpend: async () => false,
}));
vi.mock("./services/ordinaryReferralRewardBusinessBridge", () => ({
  expireShipmentOrdinaryReferralReward: async () => undefined,
}));
vi.mock("./services/transportProtectionOriginalBridge", () => ({
  captureOriginalProtectionCancellation: async () => ({ state: "OFF" }),
}));
import {
  users,
  warehouses,
  shipments,
  packages,
  payments,
  invoices,
  invoiceAllowances,
  wallets,
  shipmentStatusEvents,
  paymentProofEvents,
} from "../drizzle/schema";
import { cashWalletOperations } from "../drizzle/cashWalletSchema";
import {
  getShipmentCancellation,
  submitShipmentCancellation,
  reviewShipmentCancellation,
  type ShipmentCancellationInvoiceAdapter,
} from "./services/shipmentCancellationReview";
import {
  confirmedShipmentCancellationVoid,
  object,
} from "./services/shipmentCancellationFence";
import { lockShipmentRow } from "./services/shipmentCompletion";
import { captureWarehouseOriginalProviderPaidTx } from "./services/warehouseCompletion";

const SCHEMA = "shipment_cancel_sync_1213";
const SHIPMENT_NO = "LH-SYNTHETIC-CANCEL-SYNC";
const MERCHANT = "AMEGO:12345678:shipment-v1";
const member = { role: "MEMBER" as const, id: 11 };
const staff = { role: "STAFF" as const, id: 13 };
const tables = [
  "users",
  "warehouses",
  "shipments",
  "packages",
  "payments",
  "bank_transfers",
  "invoices",
  "invoice_allowances",
  "wallets",
  "transactions",
  "activity_logs",
  "shipment_status_events",
  "payment_proof_events",
  "cash_wallet_operations",
  "notifications",
  "notification_outbox",
  "admin_roles",
  "admin_role_assignments",
];
let pool: Pool | undefined,
  created = false;
let db: ReturnType<typeof drizzle>;
function receipt(extra: Record<string, unknown> = {}) {
  return {
    code: 0,
    msg: "",
    data: {
      invoice_number: "AA12345678",
      order_id: `SH-${SHIPMENT_NO}`,
      buyer_identifier: "0000000000",
      buyer_name: "Synthetic",
      sales_amount: 200,
      tax_amount: 0,
      total_amount: 200,
      invoice_type: "C0501",
      invoice_status: 99,
      invoice_date: "20261213",
      invoice_time: "10:00:00",
      wait: [],
      allowance: [],
      ...extra,
    },
  };
}
function adapter(result: unknown = receipt()) {
  return {
    merchantIdentity: vi.fn(async () => {
      throw Error("NO_MERCHANT_DISCOVERY");
    }),
    lookup: vi.fn(async () => result),
    void: vi.fn(async () => ({ code: 0, msg: "accepted" })),
  };
}
async function snapshot() {
  const out: Record<string, unknown[]> = {};
  for (const table of tables)
    out[table] = (
      await pool!.query(
        `SELECT * FROM "${SCHEMA}"."${table}" t ORDER BY to_jsonb(t)::text`
      )
    ).rows;
  return out;
}
async function pending(a: ShipmentCancellationInvoiceAdapter) {
  const request = await submitShipmentCancellation(
    {
      shipmentId: 1,
      expectedRevision: 3,
      operationKey: "sync-submit-1213",
      reason: "Synthetic original cancellation",
    },
    member
  );
  return reviewShipmentCancellation(
    {
      shipmentId: 1,
      expectedRevision: request.revision,
      requestKey: request.requestKey!,
      operationKey: "sync-approve-1213",
      decision: "APPROVE",
      reason: "Synthetic scoped staff approval",
    },
    staff,
    a
  );
}
async function forceDue() {
  const [invoice] = await db.select().from(invoices);
  const proof = invoice.amegoResponse.shipmentCancellationVoidV1;
  await db.update(invoices).set({
    amegoResponse: {
      ...invoice.amegoResponse,
      shipmentCancellationVoidV1: {
        ...proof,
        sync: { ...proof.sync, nextAttemptAt: 0 },
      },
    },
  });
}
async function assertPreserved() {
  const [payment] = await db.select().from(payments);
  expect(payment).toMatchObject({
    status: "paid",
    amount: "200.00",
    refundAmount: null,
  });
  expect((await db.select().from(wallets))[0].balance).toBe("876.55");
  expect(await db.select().from(cashWalletOperations)).toEqual([]);
  expect(
    (await pool!.query(`SELECT * FROM "${SCHEMA}".transactions`)).rows
  ).toEqual([]);
  expect(io.forbiddenCalls).toBe(0);
}
async function assertStillLinked() {
  expect((await db.select().from(packages))[0].shipmentId).toBe(1);
  expect((await db.select().from(shipments))[0].status).not.toBe("CANCELLED");
}

describe("shipment cancellation sync: real services and owned isolated PostgreSQL17.9", () => {
  beforeAll(async () => {
    const value = process.env.CASHIER1213_TEST_DATABASE_URL;
    if (
      process.env.CASHIER_LOCAL_PG_QA !== "1" ||
      process.env.DATABASE_URL ||
      !value
    )
      throw Error("EXPLICIT_OWNED_LOOPBACK_PG17_REQUIRED");
    const target = new URL(value);
    if (
      !["postgres:", "postgresql:"].includes(target.protocol) ||
      target.hostname !== "127.0.0.1" ||
      target.username !== "ubuntu" ||
      target.password ||
      target.pathname !== "/cashier_identity_synthetic" ||
      !/^\d{4,5}$/.test(target.port) ||
      Number(target.port) <= 5432 ||
      Number(target.port) > 65535 ||
      target.search ||
      target.hash
    )
      throw Error("EXPLICIT_OWNED_LOOPBACK_PG17_REQUIRED");
    pool = new Pool({
      connectionString: value,
      ssl: false,
      max: 4,
      connectionTimeoutMillis: 5000,
      options: `-c search_path=${SCHEMA} -c timezone=UTC -c statement_timeout=10000 -c lock_timeout=3000`,
    });
    const info = (
      await pool.query(
        "SELECT current_database() AS db,current_user AS usr,host(inet_server_addr()) AS host,inet_server_port() AS port,current_setting('server_version_num')::int AS version"
      )
    ).rows[0];
    expect(info).toEqual({
      db: "cashier_identity_synthetic",
      usr: "ubuntu",
      host: "127.0.0.1",
      port: Number(target.port),
      version: 170009,
    });
    console.info("INVOICE_SYNC_SYNTHETIC_PG17_ADMITTED", JSON.stringify(info));
    await pool.query(`CREATE SCHEMA "${SCHEMA}"`);
    created = true;
    await pool.query(
      readFileSync(
        new URL("./fixtures/shipment-dispatch-synthetic.sql", import.meta.url),
        "utf8"
      )
    );
    const cashDDL = readFileSync(
      new URL(
        "./fixtures/cash-wallet-public-qualified-20261211.sql",
        import.meta.url
      ),
      "utf8"
    );
    const matches = Array.from(
      cashDDL.matchAll(
        /CREATE TABLE public\.cash_wallet_operations \([\s\S]*?\n\);/g
      )
    );
    expect(matches).toHaveLength(1);
    await pool.query(matches[0][0].replaceAll("public.", `"${SCHEMA}".`));
    const columns = Object.values(getTableColumns(invoiceAllowances));
    for (const column of columns)
      if (column.enumValues?.length)
        await pool.query(
          `CREATE TYPE "${column.getSQLType()}" AS ENUM (${column.enumValues.map(v => `'${v}'`).join(",")})`
        );
    await pool.query(
      `CREATE TABLE invoice_allowances (${columns
        .map(
          column =>
            `"${column.name}" ${column.getSQLType()}${column.notNull ? " NOT NULL" : ""}${column.primary ? " PRIMARY KEY" : ""}`
        )
        .join(",")})`
    );
    db = drizzle(pool);
    io.db = db;
  }, 30000);
  beforeEach(async () => {
    io.forbiddenCalls = 0;
    await pool!.query(
      `TRUNCATE ${tables.map(t => `"${SCHEMA}"."${t}"`).join(",")} RESTART IDENTITY CASCADE`
    );
    await db.insert(users).values([
      { id: 11, openId: "SYNTHETIC-SYNC-OWNER", isActive: true },
      { id: 12, openId: "SYNTHETIC-SYNC-OTHER", isActive: true },
      { id: 13, openId: "SYNTHETIC-SYNC-STAFF", isActive: true, role: "admin" },
    ]);
    await db.insert(warehouses).values({
      id: 1,
      code: "SYNTHETIC-SYNC",
      name: "Synthetic",
      recipient: "Synthetic",
      phone: "0",
      address: "Synthetic",
      isActive: true,
    });
    await db.insert(shipments).values({
      id: 1,
      shipmentNo: SHIPMENT_NO,
      userId: 11,
      warehouseId: 1,
      recipientName: "Synthetic",
      phone: "0",
      shippingAddress: "Synthetic",
      idNumber: "SYNTHETIC",
      status: "PENDING_PAYMENT",
      revision: 3,
      totalCost: 200,
      paymentMethod: "NEWEBPAY",
      packageCount: 1,
      breakdownJson: { synthetic: true },
      invoiceStatus: "issued",
    });
    await db.insert(packages).values({
      id: 1,
      trackingNumber: "SYNTHETIC-SYNC-PARCEL",
      productName: "Synthetic",
      userId: 11,
      warehouseId: 1,
      shipmentId: 1,
      status: "SHIPPED",
    });
    await db.insert(payments).values({
      id: 101,
      merchantTradeNo: "SYNTHETIC-SYNC-TRADE",
      userId: 11,
      relatedType: "shipment",
      relatedId: 1,
      amount: "200.00",
      paymentMethod: "newebpay_credit",
      paymentGateway: "newebpay",
      status: "pending",
    });
    await db.insert(wallets).values({ id: 1, userId: 11, balance: "876.55" });
    await db.transaction(async tx => {
      const row = await lockShipmentRow(tx, 1);
      const [payment] = await tx
        .update(payments)
        .set({
          status: "paid",
          paymentDate: new Date(),
          newebpayTradeNo: "SYNTHETIC-SYNC-PAID",
        })
        .where(eq(payments.id, 101))
        .returning();
      await captureWarehouseOriginalProviderPaidTx(tx, row, payment, {
        gateway: "newebpay",
        merchantTradeNo: payment.merchantTradeNo,
        providerTradeNo: payment.newebpayTradeNo!,
        amount: payment.amount,
      });
    });
    await db.insert(invoices).values({
      id: 1,
      shipmentId: 1,
      userId: 11,
      orderId: `SH-${SHIPMENT_NO}`,
      invoiceNumber: "AA12345678",
      invoiceDate: new Date("2026-12-13T00:00:00Z"),
      buyerName: "Synthetic",
      salesAmount: "200.00",
      taxAmount: "0.00",
      totalAmount: "200.00",
      status: "issued",
      amegoResponse: {
        originalKept: "yes",
        piggyOriginalIssueV1: { merchantIdentity: MERCHANT, state: "ISSUED" },
      },
    });
  });
  afterAll(async () => {
    io.db = null;
    if (pool)
      try {
        if (created) await pool.query(`DROP SCHEMA "${SCHEMA}" CASCADE`);
      } finally {
        await pool.end();
      }
  });

  it.each(["C0501", "A0501"])(
    "accepted/32 remains pending; member read finalizes exact %s/99 once without refund or another VOID",
    async invoice_type => {
      const a = adapter(receipt({ invoice_status: 32, invoice_type }));
      expect(await pending(a)).toMatchObject({
        state: "VOID_PENDING",
        refundStatus: "MANUAL_REVIEW",
      });
      expect(a.void).toHaveBeenCalledTimes(1);
      a.lookup.mockResolvedValue(receipt({ invoice_type }));
      const done = await getShipmentCancellation(1, member, a);
      expect(done).toMatchObject({
        state: "CANCELLED",
        invoiceStatus: "VOIDED",
        refundStatus: "MANUAL_REVIEW",
      });
      const [invoice] = await db.select().from(invoices),
        [row] = await db.select().from(shipments);
      expect(row).toMatchObject({
        invoiceStatus: "voided",
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoice.invoiceDate,
      });
      expect((await db.select().from(packages))[0].shipmentId).toBeNull();
      expect(confirmedShipmentCancellationVoid(invoice, done.requestKey!)).toBe(
        true
      );
      expect(
        confirmedShipmentCancellationVoid(invoice, "wrong-original-request")
      ).toBe(false);
      expect(invoice.amegoResponse.originalKept).toBe("yes");
      const committed = await snapshot();
      expect(await getShipmentCancellation(1, member, a)).toEqual(done);
      expect(await snapshot()).toEqual(committed);
      expect(a.lookup).toHaveBeenCalledTimes(2);
      expect(a.void).toHaveBeenCalledTimes(1);
      expect(a.merchantIdentity).not.toHaveBeenCalled();
      await assertPreserved();
    }
  );

  it("concurrent reads reserve one original lookup; pending response is durable and cooldown suppresses queries", async () => {
    const a = adapter(receipt({ invoice_status: 32 }));
    await pending(a);
    a.lookup.mockClear();
    let release!: (r: unknown) => void;
    a.lookup.mockImplementationOnce(
      () =>
        new Promise(r => {
          release = r;
        })
    );
    const first = getShipmentCancellation(1, member, a);
    await vi.waitFor(() => expect(a.lookup).toHaveBeenCalledTimes(1));
    const second = await getShipmentCancellation(1, member, a);
    expect(second.state).toBe("VOID_PENDING");
    expect(a.lookup).toHaveBeenCalledTimes(1);
    release(receipt({ invoice_status: 32 }));
    await first;
    await getShipmentCancellation(1, member, a);
    expect(a.lookup).toHaveBeenCalledTimes(1);
    await forceDue();
    a.lookup.mockResolvedValue(receipt());
    expect((await getShipmentCancellation(1, member, a)).state).toBe(
      "CANCELLED"
    );
    expect(a.void).toHaveBeenCalledTimes(1);
    await assertPreserved();
  });

  it.each([
    { invoice_status: 32 },
    { invoice_status: "99" },
    { invoice_status: 91 },
    { invoice_type: "C0401" },
    { order_id: "SH-FOREIGN" },
    { invoice_number: "BB12345678" },
    { buyer_identifier: "99999999" },
    { buyer_name: "Other" },
    { total_amount: 201 },
    { sales_amount: 201 },
    { tax_amount: 1 },
    { seller_identifier: "87654321" },
    { wait: [{}] },
    { wait: null },
    { allowance: [{}] },
  ])(
    "does not finalize mismatched/pending original response %j",
    async extra => {
      const a = adapter(receipt({ invoice_status: 32 }));
      await pending(a);
      a.lookup.mockResolvedValue(receipt(extra));
      expect((await getShipmentCancellation(1, member, a)).state).toBe(
        "VOID_PENDING"
      );
      await assertStillLinked();
      await assertPreserved();
      expect(a.void).toHaveBeenCalledTimes(1);
    }
  );

  it("acceptance-only, nonzero code and lookup exceptions remain queryable UNKNOWN without financial effects", async () => {
    const a = adapter(receipt({ invoice_status: 32 }));
    await pending(a);
    for (const result of [{ code: 0 }, { ...receipt(), code: 71 }]) {
      a.lookup.mockResolvedValue(result);
      await forceDue();
      expect((await getShipmentCancellation(1, member, a)).state).toBe(
        "VOID_PENDING"
      );
    }
    await forceDue();
    a.lookup.mockRejectedValueOnce(Error("SYNTHETIC_LOOKUP_FAILURE"));
    expect((await getShipmentCancellation(1, member, a)).state).toBe(
      "VOID_PENDING"
    );
    await assertStillLinked();
    await assertPreserved();
    expect(a.void).toHaveBeenCalledTimes(1);
  });

  it("foreign member and out-of-scope reader are zero-write/no-query; revoked original approver cannot authorize a member read", async () => {
    const a = adapter(receipt({ invoice_status: 32 }));
    await pending(a);
    a.lookup.mockClear();
    let before = await snapshot();
    await expect(
      getShipmentCancellation(1, { role: "MEMBER", id: 12 }, a)
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await snapshot()).toEqual(before);
    await db
      .update(users)
      .set({ role: "user", permissions: ["shipments", "warehouse_scope:2"] })
      .where(eq(users.id, 13));
    before = await snapshot();
    await expect(getShipmentCancellation(1, staff, a)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await snapshot()).toEqual(before);
    expect((await getShipmentCancellation(1, member, a)).state).toBe(
      "VOID_PENDING"
    );
    expect(await snapshot()).toEqual(before);
    expect(a.lookup).not.toHaveBeenCalled();
    await assertStillLinked();
  });

  it("unapproved cancellation read is local-only even if provider externally voided", async () => {
    const a = adapter();
    await submitShipmentCancellation(
      {
        shipmentId: 1,
        expectedRevision: 3,
        operationKey: "sync-unapproved",
        reason: "Synthetic",
      },
      member
    );
    const before = await snapshot();
    expect((await getShipmentCancellation(1, member, a)).state).toBe(
      "PENDING_REVIEW"
    );
    expect(await snapshot()).toEqual(before);
    expect(a.lookup).not.toHaveBeenCalled();
    expect(a.void).not.toHaveBeenCalled();
  });

  it.each(["scope", "invoice", "request", "void"])(
    "stale query loses authority after %s change during unlocked lookup",
    async kind => {
      const a = adapter(receipt({ invoice_status: 32 }));
      await pending(a);
      a.lookup.mockImplementationOnce(async () => {
        if (kind === "scope")
          await db
            .update(users)
            .set({ isActive: false })
            .where(eq(users.id, 13));
        if (kind === "invoice")
          await db.update(invoices).set({ totalAmount: "201.00" });
        if (kind === "request") {
          const events = await db
            .select()
            .from(shipmentStatusEvents)
            .orderBy(asc(shipmentStatusEvents.id));
          const event = events
            .filter(e => e.action === "SHIPMENT_CANCEL_V1")
            .at(-1)!;
          await db
            .update(shipmentStatusEvents)
            .set({
              metadata: {
                ...object(event.metadata),
                shipmentCancellationV1: {
                  ...object(object(event.metadata).shipmentCancellationV1),
                  requestKey: "changed-original-request",
                },
              },
            })
            .where(eq(shipmentStatusEvents.id, event.id));
        }
        if (kind === "void") {
          const [i] = await db.select().from(invoices);
          await db.update(invoices).set({
            amegoResponse: {
              ...i.amegoResponse,
              shipmentCancellationVoidV1: {
                ...i.amegoResponse.shipmentCancellationVoidV1,
                id: "changed-void",
              },
            },
          });
        }
        return receipt();
      });
      expect((await getShipmentCancellation(1, member, a)).state).toBe(
        "VOID_PENDING"
      );
      await assertStillLinked();
      await assertPreserved();
      expect(a.void).toHaveBeenCalledTimes(1);
    }
  );

  it.each(["DISPATCHING", "foreign-proof", "physical", "allowance"])(
    "status read never queries or finalizes blocked %s original intent",
    async kind => {
      const a = adapter(receipt({ invoice_status: 32 }));
      await pending(a);
      a.lookup.mockClear();
      const [i] = await db.select().from(invoices);
      if (kind === "DISPATCHING" || kind === "foreign-proof")
        await db.update(invoices).set({
          amegoResponse: {
            ...i.amegoResponse,
            shipmentCancellationVoidV1: {
              ...i.amegoResponse.shipmentCancellationVoidV1,
              ...(kind === "DISPATCHING"
                ? { state: "DISPATCHING" }
                : { invoiceNumber: "BB12345678" }),
            },
          },
        });
      if (kind === "physical")
        await db.update(shipments).set({ containerDate: new Date() });
      if (kind === "allowance")
        await db.insert(invoiceAllowances).values({
          id: 1,
          invoiceId: 1,
          invoiceNumber: "AA12345678",
          allowanceNumber: "SYNTHETIC-ALLOWANCE",
          amount: "20.00",
          status: "issued",
          createdAt: new Date(),
        });
      const before = await snapshot();
      expect((await getShipmentCancellation(1, member, a)).state).toBe(
        "VOID_PENDING"
      );
      expect(await snapshot()).toEqual(before);
      expect(a.lookup).not.toHaveBeenCalled();
      await assertStillLinked();
      await assertPreserved();
    }
  );

  it("persisted exact CONFIRMED original proof resumes finalization without provider query", async () => {
    const a = adapter(receipt({ invoice_status: 32 }));
    const request = await pending(a);
    a.lookup.mockClear();
    const [i] = await db.select().from(invoices);
    await db.update(invoices).set({
      status: "voided",
      amegoResponse: {
        ...i.amegoResponse,
        shipmentCancellationVoidV1: {
          ...i.amegoResponse.shipmentCancellationVoidV1,
          state: "CONFIRMED",
          result: receipt(),
        },
      },
    });
    expect((await getShipmentCancellation(1, member, a)).state).toBe(
      "CANCELLED"
    );
    expect(a.lookup).not.toHaveBeenCalled();
    expect(a.void).toHaveBeenCalledTimes(1);
    const [confirmed] = await db.select().from(invoices);
    expect(
      confirmedShipmentCancellationVoid(confirmed, request.requestKey!)
    ).toBe(true);
    for (const patch of [
      { invoiceId: 999 },
      { orderId: "SH-OTHER" },
      {
        merchantIdentity: "AMEGO:87654321:shipment-v1",
        result: receipt({ seller_identifier: "12345678" }),
      },
      { state: "UNKNOWN" },
      { result: receipt({ invoice_status: 32 }) },
    ])
      expect(
        confirmedShipmentCancellationVoid({
          ...confirmed,
          amegoResponse: {
            ...confirmed.amegoResponse,
            shipmentCancellationVoidV1: {
              ...confirmed.amegoResponse.shipmentCancellationVoidV1,
              ...patch,
            },
          },
        })
      ).toBe(false);
    await assertPreserved();
  });

  it("rejected original cancellation remains local-only with no void or provider query", async () => {
    const a = adapter();
    const request = await submitShipmentCancellation(
      {
        shipmentId: 1,
        expectedRevision: 3,
        operationKey: "sync-reject-submit",
        reason: "Synthetic cancellation",
      },
      member
    );
    await reviewShipmentCancellation(
      {
        shipmentId: 1,
        expectedRevision: request.revision,
        requestKey: request.requestKey!,
        operationKey: "sync-reject-review",
        decision: "REJECT",
        reason: "Synthetic reject",
      },
      staff,
      a
    );
    const before = await snapshot();
    expect((await getShipmentCancellation(1, member, a)).state).toBe(
      "REJECTED"
    );
    expect(await snapshot()).toEqual(before);
    expect(a.lookup).not.toHaveBeenCalled();
    expect(a.void).not.toHaveBeenCalled();
    await assertStillLinked();
    await assertPreserved();
  });

  it("lookup deadline returns pending and ignores late completion; timeout never resends VOID", async () => {
    const a = adapter(receipt({ invoice_status: 32 }));
    await pending(a);
    let release!: (result: unknown) => void;
    a.lookup.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          release = resolve;
        })
    );
    const started = Date.now();
    expect((await getShipmentCancellation(1, member, a)).state).toBe(
      "VOID_PENDING"
    );
    expect(Date.now() - started).toBeLessThan(8000);
    const before = await snapshot();
    release(receipt());
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(await snapshot()).toEqual(before);
    await assertStillLinked();
    await assertPreserved();
    expect(a.void).toHaveBeenCalledTimes(1);
  }, 12000);

  it("real PostgreSQL failure after local cancellation/parcel writes rolls back invoice mirror and finalization", async () => {
    const a = adapter(receipt({ invoice_status: 32 }));
    await pending(a);
    a.lookup.mockResolvedValue(receipt());
    await pool!
      .query(`CREATE FUNCTION "${SCHEMA}".reject_sync_mirror() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."invoiceStatus"='voided' THEN RAISE EXCEPTION 'SYNTHETIC_MIRROR_FAILURE'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER reject_sync_mirror BEFORE UPDATE ON "${SCHEMA}".shipments FOR EACH ROW EXECUTE FUNCTION "${SCHEMA}".reject_sync_mirror()`);
    try {
      await expect(getShipmentCancellation(1, member, a)).rejects.toThrow();
    } finally {
      await pool!.query(
        `DROP TRIGGER reject_sync_mirror ON "${SCHEMA}".shipments; DROP FUNCTION "${SCHEMA}".reject_sync_mirror()`
      );
    }
    await assertStillLinked();
    expect((await db.select().from(invoices))[0].status).toBe("issued");
    expect(
      (await pool!.query(`SELECT * FROM "${SCHEMA}".notifications`)).rows
    ).toHaveLength(0);
    await assertPreserved();
    await forceDue();
    expect((await getShipmentCancellation(1, member, a)).state).toBe(
      "CANCELLED"
    );
    expect(a.void).toHaveBeenCalledTimes(1);
  });
});
