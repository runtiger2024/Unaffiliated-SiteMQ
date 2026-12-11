import { beforeAll, afterAll, beforeEach, describe, it, expect } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { PgDialect, getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { and, eq, sql } from "drizzle-orm";
import fs from "node:fs";
import * as schema from "../../drizzle/schema";
import { cashWalletOperations } from "../../drizzle/cashWalletSchema";
import {
  createCashWalletService,
  configureCashWalletIntegration,
  type CashWalletDb,
} from "./cashWallet";
import { canonicalCashWalletIntegration } from "./cashWalletComposition";
import {
  readShipmentCashFundingTx,
  validateCashFundingEvidence,
  assertFullCashPaidEvidence,
} from "./cashWalletFunding";
import { releaseShipmentCashTx } from "./cashWalletRelease";
import {
  cashHash,
  cashSourceKey,
  cashLegacyReal,
  decimalToCashCents,
} from "./cashWalletMath";
import { cashCreditOverpaymentInputSchema } from "../../shared/cashWallet";

// Dedicated newly initdb'd local cluster only. No environment URL or production fallback.
const pool = new Pool({
  host: "127.0.0.1",
  port: 55471,
  user: "ubuntu",
  database: "cash_focused",
  max: 8,
});
const db = drizzle(pool) as CashWalletDb;
const service = createCashWalletService(db);
const q = (v: string) => `"${v.replaceAll('"', '""')}"`;
const dialect = new PgDialect();
async function setup() {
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
    const conf = getTableConfig(t);
    const columns = conf.columns.map(c => {
      let d = "";
      if (c.default !== undefined) {
        const value = c.default;
        d =
          " DEFAULT " +
          (value !== null && typeof value === "object" && "queryChunks" in value
            ? dialect.sqlToQuery(value as any).sql
            : typeof value === "string"
              ? `'${value.replaceAll("'", "''")}'`
              : typeof value === "boolean"
                ? String(value)
                : typeof value === "number"
                  ? String(value)
                  : `'${JSON.stringify(value)}'`);
      }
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
async function fixture(balance = "1000.00", due = 100) {
  await db.insert(schema.users).values([
    { id: 1, openId: "member", role: "user", isActive: true },
    { id: 2, openId: "admin", role: "admin", isActive: true },
    { id: 3, openId: "admin2", role: "admin", isActive: true },
    { id: 4, openId: "other", role: "user", isActive: true },
  ]);
  await db
    .insert(schema.wallets)
    .values({ id: 1, userId: 1, balance, points: "77.25" });
  await db.insert(schema.systemSettings).values({
    key: "feature_config",
    value: { walletEnabled: true, transferEnabled: true },
  });
  await target(1, due);
  configureCashWalletIntegration(canonicalCashWalletIntegration);
}
async function target(id: number, due: number) {
  await db.insert(schema.shipments).values({
    id,
    userId: 1,
    shipmentNo: `PG-${id}`,
    recipientName: "測試",
    phone: "000",
    shippingAddress: "測試",
    idNumber: "test",
    status: "PENDING_PAYMENT",
    revision: 1,
    paymentMethod: "TRANSFER",
    totalCost: due,
    packageCount: 1,
    breakdownJson: { mode: "ordinary", packages: [{ id }], finalTotal: due },
  });
  await db.insert(schema.packages).values({
    id,
    trackingNumber: `fixture-${id}`,
    productName: "test",
    userId: 1,
    shipmentId: id,
    status: "SHIPPED",
    arrivedBoxesJson: [
      { boxNumber: 1, length: 10, width: 10, height: 10, weight: 1 },
    ],
  });
  await db.insert(schema.shipmentBoxes).values({
    shipmentId: id,
    packageId: id,
    sourceBoxNumber: 1,
    displaySequence: 1,
    shipmentBoxNo: `box-${id}`,
    length: 10,
    width: 10,
    height: 10,
    weight: 1,
  });
  await db.insert(schema.payments).values({
    id,
    userId: 1,
    relatedType: "shipment",
    relatedId: id,
    merchantTradeNo: `TRANSFER-PG-${id}`,
    amount: String(due),
    paymentMethod: "transfer",
    status: "pending",
  });
  await db.insert(schema.shipmentStatusEvents).values({
    shipmentId: id,
    userId: 1,
    status: "PENDING_PAYMENT",
    source: "shipment_create",
    action: "STATUS_CHANGE",
    shipmentRevision: 1,
  });
}
async function apply(
  cashCents = "2500",
  shipmentId = 1,
  key = "apply_key_0001"
) {
  const p = await service.previewShipment({ shipmentId, cashCents }, 1);
  expect(p.eligible, p.ineligibleReason ?? undefined).toBe(true);
  return service.applyShipment(
    {
      shipmentId,
      cashCents,
      expectedRevision: p.revision,
      operationKey: key,
      confirmationToken: p.confirmationToken,
    },
    1
  );
}
async function sourceInput() {
  const at = new Date();
  await db
    .update(schema.payments)
    .set({ status: "paid", paymentDate: at })
    .where(eq(schema.payments.id, 1));
  await db
    .update(schema.shipments)
    .set({ status: "PENDING", revision: 2 })
    .where(eq(schema.shipments.id, 1));
  await db.insert(schema.bankTransfers).values({
    id: 1,
    userId: 1,
    paymentId: 1,
    amount: "100.00",
    status: "approved",
    reviewedBy: 2,
    reviewedAt: at,
  });
  await db.insert(schema.paymentProofEvents).values({
    shipmentId: 1,
    eventType: "APPROVED",
    actorUserId: 2,
    operationKey: "approve_fixture_1",
    requestHash: cashHash({ fixture: 1 }),
    createdAt: at,
  });
  return {
    userId: 1,
    source: {
      kind: "BANK_RECEIPT" as const,
      bankAccountScope: " BANK-A ",
      receiptReference: " Ref:Ab/001 ",
      shipmentId: 1,
      paymentId: 1,
      bankTransferId: 1,
      receivedCents: "15000",
      allocatedToOriginalCents: "10000",
      alreadyReturnedCents: "0",
      evidenceReference: "bank-reconciliation-row-1",
    },
    amountCents: "5000",
    reason: "全額剩餘溢繳",
    customerConsentReference: "consent-1",
    legacyCreditReviewReference: "review-confirmed-not-credited-old-ledger",
    expectedShipmentRevision: 2,
  };
}
async function counts() {
  const r = await pool.query(
    `SELECT (SELECT balance::text FROM wallets WHERE id=1) balance,(SELECT count(*)::int FROM cash_wallet_operations) ops,(SELECT count(*)::int FROM transactions) legacy,(SELECT count(*)::int FROM activity_logs) audit,(SELECT count(*)::int FROM shipment_status_events) events`
  );
  return r.rows[0];
}
beforeAll(async () => {
  if (process.env.CASH_WALLET_PG_TEST !== "1") return;
    await setup();
}, 30000);
beforeEach(async () => {
  if (process.env.CASH_WALLET_PG_TEST !== "1") return;
  const rows = await pool.query(
    `SELECT tablename FROM pg_tables WHERE schemaname='public'`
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
});
afterAll(async () => {
  await pool.end();
});
describe.skipIf(process.env.CASH_WALLET_PG_TEST !== "1")(
  "cash wallet true isolated PostgreSQL 17.9 transactions",
  () => {
    it("uses real PG17.9 and fail-safe source normalization", async () => {
      expect(
        (await pool.query("SHOW server_version")).rows[0].server_version
      ).toMatch(/^17\.9/);
      expect(
        cashSourceKey({
          kind: "BANK_RECEIPT",
          bankAccountScope: " A ",
          receiptReference: "Ab:/x ",
        })
      ).toBe(
        cashSourceKey({
          kind: "BANK_RECEIPT",
          bankAccountScope: "A",
          receiptReference: "Ab:/x",
        })
      );
      expect(
        cashSourceKey({
          kind: "BANK_RECEIPT",
          bankAccountScope: "A",
          receiptReference: "ab:/x",
        })
      ).not.toBe(
        cashSourceKey({
          kind: "BANK_RECEIPT",
          bankAccountScope: "A",
          receiptReference: "Ab:/x",
        })
      );
    });
    it("BigInt cents exact and unrepresentable legacy never fake zero", async () => {
      expect(decimalToCashCents("9999999999.99").toString()).toBe(
        "999999999999"
      );
      expect(cashLegacyReal(BigInt(12345))).toBeNull();
      await fixture();
      const r = await apply("2345");
      const [op] = await db.select().from(cashWalletOperations);
      expect(op.amountCents.toString()).toBe("2345");
      expect(op.legacyTransactionId).toBeNull();
      expect(r.balanceAfterCents).toBe("97655");
    });
    it("mixed preserves D, no transfer/proof, points unchanged", async () => {
      await fixture();
      const r = await apply();
      expect(r.remainingTransferCents).toBe("7500");
      const [p] = await db.select().from(schema.payments);
      const [s] = await db.select().from(schema.shipments);
      const [w] = await db.select().from(schema.wallets);
      expect(p.amount).toBe("100.00");
      expect(s.totalCost).toBe(100);
      expect(p.status).toBe("pending");
      expect(s.status).toBe("PENDING_PAYMENT");
      expect(w.points).toBe("77.25");
      expect(await db.select().from(schema.bankTransfers)).toHaveLength(0);
      expect(await db.select().from(schema.paymentProofEvents)).toHaveLength(0);
    });
    it("same key replay read only after gate disabled, different payload conflict", async () => {
      await fixture();
      const p = await service.previewShipment(
        { shipmentId: 1, cashCents: "2500" },
        1
      );
      const input = {
        shipmentId: 1,
        cashCents: "2500",
        expectedRevision: 1,
        operationKey: "replay_key_1",
        confirmationToken: p.confirmationToken,
      };
      const r = await service.applyShipment(input, 1);
      const c = await counts();
      await db
        .update(schema.systemSettings)
        .set({ value: { walletEnabled: false, transferEnabled: false } });
      expect(await service.applyShipment(input, 1)).toEqual({
        ...r,
        replayed: true,
      });
      expect(await counts()).toEqual(c);
      await expect(
        service.applyShipment({ ...input, cashCents: "2600" }, 1)
      ).rejects.toThrow("CASH_OPERATION_KEY_REUSED");
    });
    it("same source two full admins race only credits once", async () => {
      await fixture();
      const data = await sourceInput();
      const a = await service.previewOverpayment(data, 2),
        b = await service.previewOverpayment(data, 3);
      expect(a.eligible, a.reason ?? undefined).toBe(true);
      const results = await Promise.allSettled([
        service.creditOverpayment(
          {
            ...data,
            operationKey: "credit_race_a",
            confirmationToken: a.token,
          },
          2
        ),
        service.creditOverpayment(
          {
            ...data,
            operationKey: "credit_race_b",
            confirmationToken: b.token,
          },
          3
        ),
      ]);
      expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
      expect((await counts()).balance).toBe("1050.00");
      expect((await counts()).ops).toBe(1);
    });
    it("same original approved transfer cannot credit using changed scope/reference", async () => {
      await fixture();
      const data = await sourceInput();
      const p = await service.previewOverpayment(data, 2);
      await service.creditOverpayment(
        { ...data, operationKey: "credit_first_1", confirmationToken: p.token },
        2
      );
      const p2 = await service.previewOverpayment(
        {
          ...data,
          source: {
            ...data.source,
            bankAccountScope: "alias-B",
            receiptReference: "typo-different",
          },
        },
        3
      );
      expect(p2.eligible).toBe(false);
      expect(p2.reason).toBe("CASH_SOURCE_ALREADY_CREDITED");
    });
    it("credit preview and unknown receipt strictly no writes; member cannot credit/admin read", async () => {
      await fixture();
      const data = await sourceInput();
      const before = await counts();
      await service.previewOverpayment(data, 2);
      expect(
        await service.operationReceipt({ operationKey: "unknown_key_123" }, 1)
      ).toMatchObject({ state: "UNKNOWN", retryAllowed: false, result: null });
      expect(await counts()).toEqual(before);
      await expect(service.previewOverpayment(data, 1)).rejects.toThrow(
        "CASH_FULL_ADMIN_REQUIRED"
      );
      await expect(
        service.adminOperationReceipt(
          { actorId: 2, operationKey: "unknown_key_123" },
          1
        )
      ).rejects.toThrow("CASH_FULL_ADMIN_REQUIRED");
      expect(
        cashCreditOverpaymentInputSchema.safeParse({
          ...data,
          operationKey: "credit_key_1",
          confirmationToken: "a".repeat(64),
          legacyCreditReviewReference: "",
        }).success
      ).toBe(false);
    });
    it("audit insert failure rolls all balance ledger event legacy changes back", async () => {
      await fixture();
      await pool.query(
        `CREATE FUNCTION fixture_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'FORCED_AUDIT_FAIL'; END $$; CREATE TRIGGER fixture_audit_fail BEFORE INSERT ON activity_logs FOR EACH ROW EXECUTE FUNCTION fixture_audit_fail();`
      );
      const before = await counts();
      try {
        await expect(apply()).rejects.toThrow();
        expect(await counts()).toEqual(before);
      } finally {
        await pool.query(
          "DROP TRIGGER fixture_audit_fail ON activity_logs; DROP FUNCTION fixture_audit_fail()"
        );
      }
    });
    it("two shipments concurrent debits cannot create negative cash", async () => {
      await fixture("100.00");
      await target(2, 100);
      const p1 = await service.previewShipment(
          { shipmentId: 1, cashCents: "7500" },
          1
        ),
        p2 = await service.previewShipment(
          { shipmentId: 2, cashCents: "7500" },
          1
        );
      const r = await Promise.allSettled([
        service.applyShipment(
          {
            shipmentId: 1,
            cashCents: "7500",
            expectedRevision: 1,
            operationKey: "race_apply_1",
            confirmationToken: p1.confirmationToken,
          },
          1
        ),
        service.applyShipment(
          {
            shipmentId: 2,
            cashCents: "7500",
            expectedRevision: 1,
            operationKey: "race_apply_2",
            confirmationToken: p2.confirmationToken,
          },
          1
        ),
      ]);
      expect(r.filter(v => v.status === "fulfilled")).toHaveLength(1);
      expect((await counts()).balance).toBe("25.00");
    });
    it("FULL canonical callback true paid/event/hook path, no fake transfer/APPROVED", async () => {
      await fixture();
      const r = await apply("10000");
      expect(r.mode).toBe("CASH_FULL");
      expect(r.shipmentStatus).toBe("PENDING");
      const [s] = await db.select().from(schema.shipments);
      const ps = await db.select().from(schema.payments),
        events = await db.select().from(schema.shipmentStatusEvents);
      const funding = await readShipmentCashFundingTx(db, s, ps);
      expect(
        assertFullCashPaidEvidence({
          shipment: s,
          payment: ps[0],
          funding,
          events,
        }).cashOperationId
      ).toBe(r.operationId);
      expect(await db.select().from(schema.bankTransfers)).toHaveLength(0);
      expect(await db.select().from(schema.paymentProofEvents)).toHaveLength(0);
      expect(s.paymentProof).toBeNull();
      expect(
        (await db.select().from(schema.transactions)).some(
          t => t.type === "WALLET_PAY"
        )
      ).toBe(false);
    });
    it("noop FULL callback cannot commit any asset change", async () => {
      await fixture();
      configureCashWalletIntegration({
        ...canonicalCashWalletIntegration,
        fullCashPaidTx: async ({ shipment, payment }) => ({
          shipment,
          payment,
        }),
      });
      const before = await counts();
      await expect(apply("10000")).rejects.toThrow(
        "CASH_CANONICAL_READBACK_INVALID"
      );
      expect(await counts()).toEqual(before);
    });
    it("MIXED cancel release once same TX; cancellation failure rolls release back", async () => {
      await fixture();
      await apply();
      const cancel = async (fail = false) =>
        db.transaction(async tx => {
          const [s] = await tx
            .select()
            .from(schema.shipments)
            .where(eq(schema.shipments.id, 1))
            .for("update");
          const ps = await tx
            .select()
            .from(schema.payments)
            .where(eq(schema.payments.id, 1));
          const funding = await readShipmentCashFundingTx(tx, s, ps);
          const r = await releaseShipmentCashTx({
            tx,
            shipment: s,
            payments: ps,
            funding,
            actor: { id: 1, role: "MEMBER" },
            cancellation: {
              expectedRevision: s.revision,
              finalStatus: "CANCELLED",
              evidenceReference: "cancel-proof-1",
            },
          });
          if (fail) throw Error("CANCEL_UNLINK_FAIL");
          await tx
            .update(schema.shipments)
            .set({ status: "CANCELLED", revision: s.revision + 1 })
            .where(eq(schema.shipments.id, 1));
          return r;
        });
      const before = await counts();
      await expect(cancel(true)).rejects.toThrow("CANCEL_UNLINK_FAIL");
      expect(await counts()).toEqual(before);
      const r = await cancel();
      expect(r.released).toBe(true);
      expect((await counts()).balance).toBe("1000.00");
      const [s] = await db.select().from(schema.shipments);
      const ps = await db.select().from(schema.payments);
      const f = await readShipmentCashFundingTx(db, s, ps);
      expect(f.kind !== "NONE" && f.releaseOperationId).toBe(r.operationId);
      const c = await counts();
      const rr = await db.transaction(tx =>
        releaseShipmentCashTx({
          tx,
          shipment: s,
          payments: ps,
          funding: f,
          actor: { id: 1, role: "MEMBER" },
          cancellation: {
            expectedRevision: s.revision,
            finalStatus: "CANCELLED",
            evidenceReference: "cancel-proof-1",
          },
        })
      );
      expect(rr.released).toBe(false);
      expect(await counts()).toEqual(c);
    });
    it("immutable operation UPDATE/DELETE/TRUNCATE rejected by real DB triggers", async () => {
      await fixture();
      await apply();
      await expect(
        pool.query("UPDATE cash_wallet_operations SET evidence=evidence")
      ).rejects.toThrow("CASH_OPERATION_IMMUTABLE");
      await expect(
        pool.query("DELETE FROM cash_wallet_operations")
      ).rejects.toThrow("CASH_OPERATION_IMMUTABLE");
      await expect(
        pool.query("TRUNCATE cash_wallet_operations")
      ).rejects.toThrow("CASH_OPERATION_IMMUTABLE");
    });
    it("NONE draft preserves legacy; unpriced preview unknown null; owner/provider/invoice guards", async () => {
      await fixture();
      const [s] = await db.select().from(schema.shipments);
      expect(
        validateCashFundingEvidence({
          shipment: { ...s, totalCost: null },
          payments: [],
          operations: [],
          events: [],
        })
      ).toEqual({ kind: "NONE", feeCents: "", transferCents: "" });
      await db.update(schema.shipments).set({ totalCost: null });
      expect(
        await service.previewShipment({ shipmentId: 1, cashCents: "0" }, 1)
      ).toMatchObject({
        feeCents: null,
        eligible: false,
        confirmationToken: null,
      });
      await expect(
        service.previewShipment({ shipmentId: 1, cashCents: "0" }, 4)
      ).rejects.toThrow();
      await db.update(schema.shipments).set({ totalCost: 100 });
      await db
        .update(schema.payments)
        .set({ ecpayResponse: { state: "UNKNOWN" } });
      expect(
        (await service.previewShipment({ shipmentId: 1, cashCents: "2500" }, 1))
          .eligible
      ).toBe(false);
    });
    it("credit same-key replay remains immutable and inactive admin is denied", async () => {
      await fixture();
      const data = await sourceInput();
      const p = await service.previewOverpayment(data, 2);
      const input = {
        ...data,
        operationKey: "credit_replay_1",
        confirmationToken: p.token,
      };
      const r = await service.creditOverpayment(input, 2);
      const c = await counts();
      expect(await service.creditOverpayment(input, 2)).toEqual({
        ...r,
        replayed: true,
      });
      expect(await counts()).toEqual(c);
      await expect(
        service.creditOverpayment({ ...input, reason: "changed" }, 2)
      ).rejects.toThrow("CASH_OPERATION_KEY_REUSED");
      await db
        .update(schema.users)
        .set({ isActive: false })
        .where(eq(schema.users.id, 2));
      await expect(service.creditOverpayment(input, 2)).rejects.toThrow(
        "CASH_FULL_ADMIN_REQUIRED"
      );
    });
    it("credit audit failure rolls back exact asset and all ledger projections", async () => {
      await fixture();
      const data = await sourceInput();
      const p = await service.previewOverpayment(data, 2);
      await pool.query(
        `CREATE FUNCTION fixture_credit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'FORCED_CREDIT_AUDIT_FAIL'; END $$; CREATE TRIGGER fixture_credit_fail BEFORE INSERT ON activity_logs FOR EACH ROW EXECUTE FUNCTION fixture_credit_fail();`
      );
      const before = await counts();
      try {
        await expect(
          service.creditOverpayment(
            {
              ...data,
              operationKey: "credit_rollback_1",
              confirmationToken: p.token,
            },
            2
          )
        ).rejects.toThrow();
        expect(await counts()).toEqual(before);
      } finally {
        await pool.query(
          "DROP TRIGGER fixture_credit_fail ON activity_logs; DROP FUNCTION fixture_credit_fail()"
        );
      }
    });
    it("operation insert failure rolls back debit, event and legacy", async () => {
      await fixture();
      await pool.query(
        `CREATE FUNCTION fixture_ledger_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'FORCED_LEDGER_FAIL'; END $$; CREATE TRIGGER fixture_ledger_fail BEFORE INSERT ON cash_wallet_operations FOR EACH ROW EXECUTE FUNCTION fixture_ledger_fail();`
      );
      const before = await counts();
      try {
        await expect(apply()).rejects.toThrow();
        expect(await counts()).toEqual(before);
      } finally {
        await pool.query(
          "DROP TRIGGER fixture_ledger_fail ON cash_wallet_operations; DROP FUNCTION fixture_ledger_fail()"
        );
      }
    });
    it("missing wallet read is unknown and does not create; write preview is fail-closed without flags", async () => {
      await fixture();
      await db.delete(schema.wallets);
      const before = await counts();
      expect(await service.balance(1)).toMatchObject({
        balanceCents: null,
        walletExists: false,
      });
      expect(
        (await service.previewShipment({ shipmentId: 1, cashCents: "0" }, 1))
          .eligible
      ).toBe(false);
      expect(await counts()).toEqual(before);
      await db
        .insert(schema.wallets)
        .values({ id: 1, userId: 1, balance: "1000", points: "77.25" });
      await db
        .update(schema.systemSettings)
        .set({ value: { walletEnabled: true } });
      expect(
        await service.previewShipment({ shipmentId: 1, cashCents: "2500" }, 1)
      ).toMatchObject({ eligible: false, confirmationToken: null });
    });
    it("stale token after points identity mutation rejects without debit", async () => {
      await fixture();
      const p = await service.previewShipment(
        { shipmentId: 1, cashCents: "2500" },
        1
      );
      await db.update(schema.shipments).set({ pointsUsed: "1.00" });
      const before = await counts();
      await expect(
        service.applyShipment(
          {
            shipmentId: 1,
            cashCents: "2500",
            expectedRevision: 1,
            operationKey: "stale_points_key",
            confirmationToken: p.confirmationToken,
          },
          1
        )
      ).rejects.toThrow();
      expect(await counts()).toEqual(before);
    });
    it("multiple payments, invoice, unpriced source and out-of-owner writes are denied", async () => {
      await fixture();
      const p = await service.previewShipment(
        { shipmentId: 1, cashCents: "2500" },
        1
      );
      await expect(
        service.applyShipment(
          {
            shipmentId: 1,
            cashCents: "2500",
            expectedRevision: 1,
            operationKey: "other_owner_key",
            confirmationToken: p.confirmationToken,
          },
          4
        )
      ).rejects.toThrow();
      await db.insert(schema.payments).values({
        userId: 1,
        relatedType: "shipment",
        relatedId: 1,
        id: 2,
        merchantTradeNo: "SECOND",
        amount: "100",
        paymentMethod: "transfer",
      });
      expect(
        (await service.previewShipment({ shipmentId: 1, cashCents: "2500" }, 1))
          .eligible
      ).toBe(false);
      await db
        .delete(schema.payments)
        .where(eq(schema.payments.merchantTradeNo, "SECOND"));
      await db
        .update(schema.shipments)
        .set({ invoiceNumber: "already-invoiced" });
      expect(
        (await service.previewShipment({ shipmentId: 1, cashCents: "2500" }, 1))
          .eligible
      ).toBe(false);
      await db.update(schema.shipments).set({
        invoiceNumber: null,
        breakdownJson: { packages: [], finalTotal: 100 },
      });
      expect(
        (await service.previewShipment({ shipmentId: 1, cashCents: "2500" }, 1))
          .eligible
      ).toBe(false);
    });
    it("FULL paid and MIXED approved cancellation cannot refund cash", async () => {
      await fixture();
      await apply("10000");
      const [s] = await db.select().from(schema.shipments),
        ps = await db.select().from(schema.payments);
      const f = await readShipmentCashFundingTx(db, s, ps),
        before = await counts();
      await expect(
        db.transaction(tx =>
          releaseShipmentCashTx({
            tx,
            shipment: s,
            payments: ps,
            funding: f,
            actor: { id: 1, role: "MEMBER" },
            cancellation: {
              expectedRevision: s.revision,
              finalStatus: "CANCELLED",
              evidenceReference: "blocked",
            },
          })
        )
      ).rejects.toThrow("CASH_RELEASE_NOT_ALLOWED");
      expect(await counts()).toEqual(before);
    });
    it("receipt query returns original snapshot after release and never writes", async () => {
      await fixture();
      const r = await apply();
      const before = await counts();
      const receipt = await service.operationReceipt(
        { operationKey: r.operationKey },
        1
      );
      expect(receipt).toMatchObject({
        state: "CONFIRMED",
        retryAllowed: false,
        result: r,
      });
      expect(await counts()).toEqual(before);
      expect(
        (await service.operationReceipt({ operationKey: r.operationKey }, 4))
          .state
      ).toBe("UNKNOWN");
    });
    it("malformed funding or orphan cash event never downgrades to NONE", async () => {
      await fixture();
      await apply();
      const [s] = await db.select().from(schema.shipments),
        ps = await db.select().from(schema.payments),
        ops = await db.select().from(cashWalletOperations),
        events = await db.select().from(schema.shipmentStatusEvents);
      expect(() =>
        validateCashFundingEvidence({
          shipment: s,
          payments: ps,
          operations: [{ ...ops[0], amountCents: BigInt(1) }],
          events,
        })
      ).toThrow("CASH_FUNDING_EVIDENCE_INVALID");
      expect(() =>
        validateCashFundingEvidence({
          shipment: s,
          payments: ps,
          operations: [],
          events,
        })
      ).toThrow("CASH_FUNDING_EVIDENCE_INVALID");
    });
  }
);
