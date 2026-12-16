import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { PgDialect, PgTable, getTableConfig } from "drizzle-orm/pg-core";
import { eq } from "drizzle-orm";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import * as schema from "../../drizzle/schema";
import { cashWalletOperations } from "../../drizzle/cashWalletSchema";
import {
  createCashWalletService,
  configureCashWalletIntegration,
  type CashWalletDb,
} from "./cashWallet";
import { canonicalCashWalletIntegration } from "./cashWalletComposition";
import { createCashOverpaymentService } from "./cashWalletOverpayment";
import { ENV } from "../_core/env";
const enabled = process.env.OVERPAYMENT_PG_TEST === "1";
// No application URL or environment-supplied arbitrary connection is accepted.
const pool = new Pool({
  host: "127.0.0.1",
  port: 56616,
  user: "ubuntu",
  database: "overpayment_qa",
  max: 8,
});
const db = drizzle(pool) as CashWalletDb;
const put = vi.fn(async (key: string) => ({ key }));
const service = createCashOverpaymentService(db, {
  put,
  read: vi.fn(async () => png),
});
const oldService = createCashWalletService(db);
const q = (v: string) => `"${v.replaceAll('"', '""')}"`;
const dialect = new PgDialect();
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3]);
async function setup() {
  const directory = (await pool.query("SHOW data_directory")).rows[0]
    .data_directory;
  if (
    !process.env.OVERPAYMENT_PGDATA ||
    fs.realpathSync(directory) !==
      fs.realpathSync(process.env.OVERPAYMENT_PGDATA)
  )
    throw Error("Refuse database outside this run's owned OVERPAYMENT_PGDATA");
  if (
    !(
      await pool.query("SHOW server_version")
    ).rows[0].server_version.startsWith("17.")
  )
    throw Error("Expected isolated PostgreSQL 17");
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  const tables = Object.values(schema).filter(
    v => v instanceof PgTable
  ) as PgTable[];
  const enums = new Map<string, string[]>();
  for (const t of tables)
    for (const c of getTableConfig(t).columns)
      if (
        (c as any).enumValues &&
        c.getSQLType() !== "text" &&
        !c.getSQLType().startsWith("varchar")
      )
        enums.set(c.getSQLType(), (c as any).enumValues);
  for (const [name, values] of enums)
    await pool.query(
      `CREATE TYPE ${q(name)} AS ENUM (${values.map(v => `'${v}'`).join(",")})`
    );
  for (const t of tables) {
    const conf = getTableConfig(t),
      columns = conf.columns.map(c => {
        let d = "";
        const value = c.default;
        if (value !== undefined)
          d =
            " DEFAULT " +
            (value !== null &&
            typeof value === "object" &&
            "queryChunks" in value
              ? dialect.sqlToQuery(value as any).sql
              : typeof value === "string"
                ? `'${value.replaceAll("'", "''")}'`
                : typeof value === "boolean" || typeof value === "number"
                  ? String(value)
                  : `'${JSON.stringify(value)}'`);
        return `${q(c.name)} ${c.getSQLType()}${c.primary ? " PRIMARY KEY" : ""}${c.notNull ? " NOT NULL" : ""}${d}`;
      });
    await pool.query(`CREATE TABLE ${q(conf.name)} (${columns.join(",")})`);
  }
  await pool.query(
    'CREATE UNIQUE INDEX fixture_wallet_owner ON wallets("userId"); CREATE UNIQUE INDEX fixture_payment_merchant ON payments("merchantTradeNo"); CREATE UNIQUE INDEX fixture_event_dedupe ON shipment_status_events("shipmentId","dedupeKey");'
  );
  await pool.query(
    fs.readFileSync(
      "/home/ubuntu/reports/login-cash-wallet-20261211-1855/drafts/cash-wallet-public-qualified-20261211.sql",
      "utf8"
    )
  );
}
async function fixture(cancelled = false) {
  await db.insert(schema.users).values([
    {
      id: 1,
      openId: "synthetic-member",
      memberNo: "RP-SYN-001",
      name: "合成會員",
      role: "user",
      isActive: true,
    },
    { id: 2, openId: "synthetic-admin", role: "admin", isActive: true },
    { id: 3, openId: "synthetic-admin2", role: "admin", isActive: true },
    { id: 4, openId: "synthetic-scoped", role: "user", isActive: true },
  ]);
  await db
    .insert(schema.wallets)
    .values({ id: 1, userId: 1, balance: "10.00", points: "77.25" });
  await db.insert(schema.systemSettings).values({
    key: "feature_config",
    value: { walletEnabled: true, transferEnabled: true },
  });
  await db.insert(schema.shipments).values({
    id: 1,
    userId: 1,
    shipmentNo: "SYNTHETIC-1",
    recipientName: "合成測試",
    phone: "000",
    shippingAddress: "測試",
    idNumber: "synthetic",
    status: cancelled ? "CANCELLED" : "PENDING_PAYMENT",
    revision: cancelled ? 2 : 1,
    paymentMethod: "TRANSFER",
    totalCost: 60.25,
    packageCount: 1,
    breakdownJson: {
      mode: "ordinary",
      packages: [{ id: 1 }],
      finalTotal: "60.25",
    },
  });
  await db.insert(schema.payments).values({
    id: 1,
    userId: 1,
    relatedType: "shipment",
    relatedId: 1,
    merchantTradeNo: "TRANSFER-SYNTHETIC-1",
    amount: "100.00",
    paymentMethod: "transfer",
    paymentGateway: "transfer",
    status: "pending",
    refundAmount: "0",
  });
  await db.insert(schema.bankTransfers).values({
    id: 1,
    userId: 1,
    paymentId: 1,
    amount: "100.00",
    status: "pending",
  });
  await db.insert(schema.shipmentStatusEvents).values({
    shipmentId: 1,
    userId: 1,
    source: "shipment_create",
    action: "STATUS_CHANGE",
    status: "PENDING_PAYMENT",
    shipmentRevision: 1,
  });
  if (cancelled)
    await db.insert(schema.shipmentStatusEvents).values({
      shipmentId: 1,
      userId: 1,
      source: "admin_cancel",
      action: "STATUS_CHANGE",
      status: "CANCELLED",
      shipmentRevision: 2,
    });
}
async function source(actor = 2) {
  return (await service.resolveOverpayment({ query: "RP-SYN-001" }, actor))
    .members[0].sources[0];
}
async function input(actor = 2, receivedCents = "10001") {
  const s = await source(actor);
  const attachment = await service.uploadOverpaymentAttachment(
    {
      sourceId: s.sourceId,
      sourceToken: s.sourceToken,
      fileName: "合成憑證.png",
      mimeType: "image/png",
      base64: png.toString("base64"),
    },
    actor
  );
  const data = {
    sourceId: s.sourceId,
    sourceToken: s.sourceToken,
    receivedCents,
    reason: "核對合併、取消或轉海快後差額",
    attachmentToken: attachment.attachmentToken,
    adminReconciled: true as const,
  };
  const preview = await service.previewResolvedOverpayment(data, actor);
  return {
    data,
    preview,
    credit: {
      ...data,
      operationKey: randomUUID(),
      confirmationToken: preview.confirmationToken!,
    },
  };
}
beforeAll(async () => {
  if (enabled) {
    ENV.cookieSecret = "synthetic-overpayment-pg-only-secret-long-32";
    configureCashWalletIntegration(canonicalCashWalletIntegration);
    await setup();
  }
}, 60000);
beforeEach(async () => {
  if (!enabled) return;
  const rows = await pool.query(
    "SELECT tablename FROM pg_tables WHERE schemaname='public'"
  );
  await pool.query(
    "ALTER TABLE cash_wallet_operations DISABLE TRIGGER cash_wallet_operations_immutable_truncate"
  );
  await pool.query(
    `TRUNCATE ${rows.rows.map(r => q(r.tablename)).join(",")} RESTART IDENTITY CASCADE`
  );
  await pool.query(
    "ALTER TABLE cash_wallet_operations ENABLE TRIGGER cash_wallet_operations_immutable_truncate"
  );
  put.mockClear();
});
afterAll(async () => {
  await pool.end();
});
describe.skipIf(!enabled)(
  "eight-field overpayment owned PG transactions",
  () => {
    it("resolves RP/name and exact persisted due without requiring prior completed payment", async () => {
      await fixture();
      const s = await source();
      expect(s.orderReceivableCents).toBe("6025");
      expect(s.eligible).toBe(true);
      expect(s.invoiceNumber).toBeNull();
      expect(
        (await service.resolveOverpayment({ query: "合成會員" }, 2)).members[0]
          .sources[0].sourceId
      ).toBe(1);
      const { credit, preview } = await input();
      expect(preview.amountCents).toBe("3976");
      const result = await service.creditResolvedOverpayment(credit, 2);
      expect(result.balanceAfterCents).toBe("4976");
      expect((await db.select().from(schema.wallets))[0].points).toBe("77.25");
      expect((await db.select().from(schema.payments))[0].status).toBe(
        "pending"
      );
      expect((await db.select().from(schema.shipments))[0].status).toBe(
        "PENDING_PAYMENT"
      );
      expect(await db.select().from(schema.activityLogs)).toHaveLength(1);
      expect(await db.select().from(cashWalletOperations)).toHaveLength(1);
      expect(await db.select().from(schema.invoices)).toHaveLength(0);
    });
    it("cancelled receivable zero preserves historical payment and returns full reconciled remainder", async () => {
      await fixture(true);
      const { credit, preview } = await input(2, "10000");
      expect(preview.orderReceivableCents).toBe("0");
      expect(preview.amountCents).toBe("10000");
      await service.creditResolvedOverpayment(credit, 2);
      expect((await db.select().from(schema.payments))[0].amount).toBe(
        "100.00"
      );
      expect((await db.select().from(schema.shipments))[0].totalCost).toBe(
        60.25
      );
    });
    it("same UUID replays and UNKNOWN receipt never authorizes a new credit", async () => {
      await fixture();
      const { credit } = await input();
      const result = await service.creditResolvedOverpayment(credit, 2);
      expect(
        (await service.creditResolvedOverpayment(credit, 2)).replayed
      ).toBe(true);
      const receipt = await oldService.adminOperationReceipt(
        { actorId: 2, operationKey: credit.operationKey },
        3
      );
      expect(receipt.result).toEqual(result);
      const unknown = await oldService.adminOperationReceipt(
        { actorId: 2, operationKey: randomUUID() },
        3
      );
      expect(unknown).toMatchObject({
        state: "UNKNOWN",
        retryAllowed: false,
        result: null,
      });
      await expect(
        service.creditResolvedOverpayment({ ...credit, reason: "changed" }, 2)
      ).rejects.toThrow("原操作識別已使用");
      expect(await db.select().from(cashWalletOperations)).toHaveLength(1);
    });
    it("two administrators racing different UUIDs can credit a transfer only once", async () => {
      await fixture();
      const a = await input(2),
        b = await input(3);
      const results = await Promise.allSettled([
        service.creditResolvedOverpayment(a.credit, 2),
        service.creditResolvedOverpayment(b.credit, 3),
      ]);
      expect(results.filter(v => v.status === "fulfilled")).toHaveLength(1);
      expect(await db.select().from(cashWalletOperations)).toHaveLength(1);
      expect(await db.select().from(schema.activityLogs)).toHaveLength(1);
    });
    it("stale revision, permissions revoked, forged attachment fail before ledger", async () => {
      await fixture();
      const a = await input();
      await db
        .update(schema.shipments)
        .set({ revision: 2 })
        .where(eq(schema.shipments.id, 1));
      await expect(
        service.creditResolvedOverpayment(a.credit, 2)
      ).rejects.toThrow("原單、款項或發票已更新");
      const b = await input();
      await db
        .update(schema.users)
        .set({ isActive: false })
        .where(eq(schema.users.id, 2));
      await expect(
        service.creditResolvedOverpayment(b.credit, 2)
      ).rejects.toThrow("完整管理員");
      await db
        .update(schema.users)
        .set({ isActive: true })
        .where(eq(schema.users.id, 2));
      await expect(
        service.previewResolvedOverpayment(
          {
            ...b.data,
            attachmentToken: b.data.attachmentToken.replace(/^./, "x"),
          },
          2
        )
      ).rejects.toThrow("轉帳憑證無效");
      expect(await db.select().from(cashWalletOperations)).toHaveLength(0);
    });
    it("keeps unknown refund and financial intent locks; upload does not approve payment", async () => {
      await fixture();
      const a = await input();
      expect(put).toHaveBeenCalledTimes(1);
      expect((await db.select().from(schema.bankTransfers))[0].status).toBe(
        "pending"
      );
      await db.insert(schema.shipmentStatusEvents).values({
        shipmentId: 1,
        userId: 1,
        source: "sea_financial_guard",
        action: "SEA_FINANCIAL_INTENT",
        status: "PENDING_PAYMENT",
        shipmentRevision: 1,
        metadata: { state: "UNKNOWN" },
      });
      expect((await source()).eligible).toBe(false);
      await expect(
        service.previewResolvedOverpayment(a.data, 2)
      ).rejects.toThrow();
      expect(await db.select().from(cashWalletOperations)).toHaveLength(0);
    });
    it("audit failure rolls wallet and operation back in the same transaction", async () => {
      await fixture();
      const { credit } = await input();
      await pool.query(
        "CREATE FUNCTION public.synthetic_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic audit failure'; END $$; CREATE TRIGGER synthetic_audit_fail BEFORE INSERT ON activity_logs FOR EACH ROW EXECUTE FUNCTION public.synthetic_audit_fail()"
      );
      try {
        await expect(
          service.creditResolvedOverpayment(credit, 2)
        ).rejects.toThrow();
        expect((await db.select().from(schema.wallets))[0].balance).toBe(
          "10.00"
        );
        expect(await db.select().from(cashWalletOperations)).toHaveLength(0);
      } finally {
        await pool.query(
          "DROP TRIGGER synthetic_audit_fail ON activity_logs; DROP FUNCTION public.synthetic_audit_fail()"
        );
      }
    });
    it("original issued invoice values are read-only and private attachment remains restricted", async () => {
      await fixture();
      const date = new Date("2026-12-15T00:00:00Z");
      await db
        .insert(schema.invoices)
        .values({
          id: 1,
          orderId: "SH-SYNTHETIC-1",
          userId: 1,
          shipmentId: 1,
          invoiceNumber: "AB12345678",
          invoiceDate: date,
          salesAmount: "100.00",
          taxAmount: "0.00",
          totalAmount: "100.00",
          status: "issued",
        });
      await db
        .update(schema.shipments)
        .set({
          invoiceNumber: "AB12345678",
          invoiceDate: date,
          invoiceStatus: "issued",
        })
        .where(eq(schema.shipments.id, 1));
      const before = await db.select().from(schema.invoices),
        s = await source();
      expect(s.invoiceAmountCents).toBe("10000");
      expect(s.invoiceNumber).toBe("AB12345678");
      const { credit } = await input();
      const result = await service.creditResolvedOverpayment(credit, 2);
      expect(await db.select().from(schema.invoices)).toEqual(before);
      expect(
        await service.readOverpaymentAttachment(
          { operationId: result.operationId },
          3
        )
      ).toMatchObject({
        mimeType: "image/png",
        base64: png.toString("base64"),
      });
      await expect(
        service.readOverpaymentAttachment(
          { operationId: result.operationId },
          4
        )
      ).rejects.toThrow("完整管理員");
    });
    it("no read-only resolver or preview creates wallet, ledger, invoice or approval", async () => {
      await fixture();
      await db.delete(schema.wallets);
      const { preview } = await input();
      expect(preview.amountCents).toBe("3976");
      expect(await db.select().from(schema.wallets)).toHaveLength(0);
      expect(await db.select().from(cashWalletOperations)).toHaveLength(0);
      expect(await db.select().from(schema.invoices)).toHaveLength(0);
      expect(await db.select().from(schema.activityLogs)).toHaveLength(0);
      await expect(
        service.resolveOverpayment({ query: "合成會員" }, 4)
      ).rejects.toThrow("完整管理員");
    });
  }
);
