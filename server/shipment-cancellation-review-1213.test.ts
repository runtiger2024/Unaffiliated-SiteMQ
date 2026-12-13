import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import * as schema from "../drizzle/schema";
import { cashWalletOperations } from "../drizzle/cashWalletSchema";
const io = vi.hoisted(() => ({
  db: null as any,
  notify: vi.fn(),
  release: vi.fn(),
  returned: vi.fn(),
  expire: vi.fn(),
}));
vi.mock("./db", () => ({
  withTransaction: (fn: any) => io.db.transaction(fn),
  getDb: async () => io.db,
  getUserPermissions: async () => ["shipments"],
  getSettingByKey: async () => null,
  getOrCreateWallet: async (id: number) =>
    structuredClone(io.db.rows.wallets.find((w: any) => w.userId === id)),
}));
vi.mock("./_core/env", () => ({ ENV: {} }));
vi.mock("./services/amego", () => ({
  getShipmentInvoiceMerchantIdentity: async () => "AMEGO:12345678:shipment-v1",
  queryShipmentInvoiceExact: async () => {
    throw Error("PROVIDER_FORBIDDEN");
  },
  voidShipmentInvoiceExact: async () => {
    throw Error("PROVIDER_FORBIDDEN");
  },
  shipmentMerchantBan: (s: string) => {
    const m = /^AMEGO:(\d{8}):shipment-v1$/.exec(s);
    if (!m) throw Error("MERCHANT");
    return m[1];
  },
}));
// These unrelated side effects have their own authority suites; cancellation/source/funding/paid/fence are real.
vi.mock("./services/agentRewardBusinessBridge", () => ({
  returnShipmentAgentRewardSpend: async (...a: any[]) => {
    io.returned(...a);
    return false;
  },
}));
vi.mock("./services/ordinaryReferralRewardBusinessBridge", () => ({
  expireShipmentOrdinaryReferralReward: async (...a: any[]) => io.expire(...a),
}));
vi.mock("./services/transportProtectionOriginalBridge", () => ({
  captureOriginalProtectionCancellation: async () => ({ state: "OFF" }),
}));
vi.mock("./services/cashWalletRelease", async () => ({
  ...(await vi.importActual<any>("./services/cashWalletRelease")),
  releaseShipmentCashTx: async (...a: any[]) => {
    io.release(...a);
    throw Error("PAID_MUST_NOT_RELEASE");
  },
}));
import {
  getShipmentCancellation,
  submitShipmentCancellation,
  reviewShipmentCancellation,
  listShipmentCancellationReviews,
} from "./services/shipmentCancellationReview";
import {
  assertShipmentCancellationOpenTx,
  shipmentInvoiceState,
  confirmedShipmentInvoiceVoid,
} from "./services/shipmentCancellationFence";
import { issueOriginalShipmentInvoice } from "./services/originalShipmentInvoice";
import { updateShipmentLocked } from "./services/shipmentLifecycle";
import { proofPayloadHash } from "./services/paymentProofHistory";
import { readShipmentCashFundingTx } from "./services/cashWalletFunding";
import { assertOriginalCashPaidTx } from "./services/cashFundingIntegration";
import { seedSeaFinancialCashFixture } from "./services/seaFinancialCashFixture.test-adapter";
const dialect = new PgDialect();
class Memory {
  rows: Record<string, any[]> = {};
  active = false;
  tail = Promise.resolve();
  constructor() {
    for (const t of [...Object.values(schema), cashWalletOperations]) {
      try {
        this.rows[getTableName(t as any)] = [];
      } catch {}
    }
  }
  field(row: any, key: string) {
    const camel = key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    return row[key] ?? row[camel];
  }
  matches(row: any, where: SQL) {
    const q = dialect.sqlToQuery(where);
    let text = q.sql.trim();
    while (text.startsWith("(") && text.endsWith(")")) text = text.slice(1, -1);
    return text.split(/\s+and\s+/i).every(raw => {
      let t = raw.trim();
      const e = /^"[^"]+"\."([^"]+)" = \$(\d+)$/.exec(t);
      if (e) return this.field(row, e[1]) === q.params[+e[2] - 1];
      const n = /^"[^"]+"\."([^"]+)" is null$/i.exec(t);
      if (n) return this.field(row, n[1]) === null;
      const inc = /^"[^"]+"\."([^"]+)" in \(([^)]+)\)$/i.exec(t);
      if (inc)
        return inc[2].split(",").some(p => {
          const m = /^\s*\$(\d+)\s*$/.exec(p);
          if (!m) throw Error("UNKNOWN_IN_SQL");
          return this.field(row, inc[1]) === q.params[+m[1] - 1];
        });
      throw Error("UNKNOWN_SQL:" + q.sql);
    });
  }
  select(cols?: any) {
    let name = "",
      where: SQL | undefined,
      desc = false;
    const c: any = {
      from: (t: any) => {
        name = getTableName(t);
        return c;
      },
      where: (w: SQL) => {
        where = w;
        return c;
      },
      limit: () => c,
      for: () => {
        if (!this.active) throw Error("LOCK_OUTSIDE_TX");
        return c;
      },
      orderBy: (...o: any[]) => {
        desc = o.some(
          x => x instanceof SQL && dialect.sqlToQuery(x).sql.endsWith(" desc")
        );
        return c;
      },
      then: (yes: any, no: any) =>
        Promise.resolve()
          .then(() => {
            if (!Object.hasOwn(this.rows, name))
              throw Error("UNKNOWN_TABLE:" + name);
            let rows = this.rows[name]
              .filter(r => !where || this.matches(r, where))
              .toSorted((a, b) => (desc ? b.id - a.id : a.id - b.id));
            return structuredClone(
              cols
                ? rows.map(r =>
                    Object.fromEntries(Object.keys(cols).map(k => [k, r[k]]))
                  )
                : rows
            );
          })
          .then(yes, no),
    };
    return c;
  }
  mutation(run: () => any[]) {
    let result: any[] | undefined;
    const apply = () => {
      if (!this.active) throw Error("WRITE_OUTSIDE_TX");
      return structuredClone((result ??= run()));
    };
    return {
      returning: (cols?: any) =>
        Promise.resolve().then(() => {
          const r = apply();
          return cols
            ? r.map(x =>
                Object.fromEntries(Object.keys(cols).map(k => [k, x[k]]))
              )
            : r;
        }),
      then: (yes: any, no: any) => Promise.resolve().then(apply).then(yes, no),
    };
  }
  insert(t: any) {
    const name = getTableName(t);
    return {
      values: (v: any) =>
        this.mutation(() => {
          const input = Array.isArray(v) ? v : [v];
          return input.map(data => {
            if (
              data.dedupeKey &&
              this.rows[name].some(
                r =>
                  r.shipmentId === data.shipmentId &&
                  r.dedupeKey === data.dedupeKey
              )
            )
              throw Error("UNIQUE");
            const row = {
              id: Math.max(0, ...this.rows[name].map(r => Number(r.id))) + 1,
              createdAt: new Date(),
              ...structuredClone(data),
            };
            this.rows[name].push(row);
            return row;
          });
        }),
    };
  }
  update(t: any) {
    const name = getTableName(t);
    return {
      set: (patch: any) => ({
        where: (where: SQL) =>
          this.mutation(() => {
            const rows = this.rows[name].filter(r => this.matches(r, where));
            for (const row of rows) {
              for (const [key, value] of Object.entries(patch)) {
                if (value instanceof SQL) {
                  const q = dialect.sqlToQuery(value);
                  const add = /^"wallets"\."points" \+ \$1$/.test(q.sql);
                  if (!add) throw Error("UNKNOWN_UPDATE_SQL:" + q.sql);
                  row[key] = (Number(row[key]) + Number(q.params[0])).toFixed(
                    2
                  );
                } else row[key] = structuredClone(value);
              }
            }
            return rows;
          }),
      }),
    };
  }
  async transaction(fn: any) {
    let release!: () => void;
    const prior = this.tail;
    this.tail = new Promise<void>(r => (release = r));
    await prior;
    const saved = structuredClone(this.rows);
    this.active = true;
    try {
      return await fn(this);
    } catch (e) {
      this.rows = saved;
      throw e;
    } finally {
      this.active = false;
      release();
    }
  }
}
const member = { role: "MEMBER" as const, id: 10 },
  staff = { role: "STAFF" as const, id: 90 };
let db: Memory;
function seed(paid = false, invoice = false) {
  db.rows.warehouses = [{ id: 1, isActive: true }];
  db.rows.users = [
    { id: 10, isActive: true, role: "user", permissions: [] },
    { id: 90, isActive: true, role: "admin", permissions: [] },
  ];
  db.rows.wallets = [{ id: 1, userId: 10, points: "30.00", balance: 70 }];
  db.rows.shipments = [
    {
      id: 1,
      shipmentNo: "CANCEL-SYNTHETIC",
      userId: 10,
      warehouseId: 1,
      status: paid ? "PENDING" : "PENDING_PAYMENT",
      revision: 2,
      packageCount: 1,
      totalCost: 516,
      paymentMethod: "TRANSFER",
      paymentSurcharge: "0",
      pointsUsed: "0",
      pointsDiscount: "0",
      breakdownJson: null,
      transactionId: null,
      paymentProof: null,
      containerDate: null,
      loadingDate: null,
      completedAt: null,
      deliveredAt: null,
      invoiceNumber: null,
      invoiceDate: null,
      invoiceStatus: null,
    },
  ];
  db.rows.packages = [
    {
      id: 1,
      userId: 10,
      shipmentId: 1,
      warehouseId: 1,
      status: "IN_SHIPMENT",
      sourceOrderId: null,
      sourceOrderItemId: null,
    },
  ];
  if (paid) {
    const at = new Date("2026-11-20T00:00:00Z");
    db.rows.payments = [
      {
        id: 1,
        relatedType: "shipment",
        relatedId: 1,
        userId: 10,
        amount: "516.00",
        status: "paid",
        paymentMethod: "transfer",
        paymentDate: at,
        refundAmount: null,
      },
    ];
    db.rows.payment_proof_events = [
      {
        id: 1,
        shipmentId: 1,
        eventType: "APPROVED",
        createdAt: at,
        actorUserId: 90,
        operationKey: "original_approval",
        requestHash: "a".repeat(64),
      },
    ];
  }
  if (invoice) {
    db.rows.invoices = [
      {
        id: 1,
        shipmentId: 1,
        userId: 10,
        orderId: "SH-CANCEL-SYNTHETIC",
        status: "issued",
        invoiceNumber: "AA12345678",
        invoiceDate: new Date("2026-11-20"),
        buyerName: "消費者",
        buyerIdentifier: "0000000000",
        totalAmount: "516.00",
        salesAmount: "516.00",
        taxAmount: "0.00",
        amegoResponse: {
          legacyPreserved: "yes",
          piggyOriginalIssueV1: {
            state: "ISSUED",
            merchantIdentity: "AMEGO:12345678:shipment-v1",
          },
        },
      },
    ];
  }
  return db.rows.shipments[0];
}
const submit = (revision = 2, key = "request-0001") =>
  submitShipmentCancellation(
    {
      shipmentId: 1,
      expectedRevision: revision,
      operationKey: key,
      reason: "合成取消原因",
    },
    member
  );
const receipt = (extra: any = {}) => ({
  code: 0,
  data: {
    invoice_number: "AA12345678",
    order_id: "SH-CANCEL-SYNTHETIC",
    buyer_name: "消費者",
    buyer_identifier: "0000000000",
    total_amount: 516,
    sales_amount: 516,
    tax_amount: 0,
    invoice_type: "C0501",
    invoice_status: 99,
    wait: [],
    ...extra,
  },
});
const adapter = () => ({
  merchantIdentity: vi.fn(async () => "AMEGO:12345678:shipment-v1"),
  void: vi.fn(async () => ({ code: 0 })),
  lookup: vi.fn(async () => receipt()),
});
const review = (
  v: any,
  decision: "APPROVE" | "CHECK" | "REJECT",
  key: string,
  a = adapter()
) =>
  reviewShipmentCancellation(
    {
      shipmentId: 1,
      requestKey: v.requestKey,
      expectedRevision: v.revision,
      operationKey: key,
      reason: "合成管理原因",
      decision,
    },
    staff,
    a
  );
beforeEach(() => {
  vi.clearAllMocks();
  db = new Memory();
  io.db = db;
});
describe("cancellation original service, durable fence and original invoice authority", () => {
  it("CHECK on unapproved issued invoice is lookup only, creates no VOID intent", async () => {
    seed(true, true);
    const a = adapter(),
      v = await submit();
    const checked = await review(v, "CHECK", "check-before-approval", a);
    expect(checked.state).toBe("PENDING_REVIEW");
    expect(a.void).not.toHaveBeenCalled();
    expect(
      db.rows.invoices[0].amegoResponse.shipmentCancellationVoidV1
    ).toBeUndefined();
    expect(
      (await review(checked, "APPROVE", "approve-after-check", a)).state
    ).toBe("CANCELLED");
    expect(a.void).toHaveBeenCalledTimes(1);
  });
  it("unknown original issuance recovers only via exact original query then fresh approval, never reissues", async () => {
    seed(true, true);
    Object.assign(db.rows.invoices[0], {
      status: "error",
      invoiceNumber: null,
      invoiceDate: null,
    });
    db.rows.invoices[0].amegoResponse.piggyOriginalIssueV1.state = "UNKNOWN";
    const a = adapter();
    a.lookup.mockResolvedValueOnce(
      receipt({ invoice_type: "C0401", invoice_date: "20261120" })
    );
    const v = await submit(),
      checked = await review(v, "CHECK", "check-unknown-issue", a);
    expect(checked.state).toBe("PENDING_REVIEW");
    expect(a.void).not.toHaveBeenCalled();
    expect(db.rows.invoices[0].invoiceNumber).toBe("AA12345678");
    expect(
      (await review(checked, "APPROVE", "approve-recovered", a)).state
    ).toBe("CANCELLED");
    expect(a.void).toHaveBeenCalledTimes(1);
  });
  it("physical loading and warehouse scope never expand into return authorization", async () => {
    seed(true);
    db.rows.shipments[0].containerDate = new Date();
    await expect(submit()).rejects.toThrow("裝櫃");
    db.rows.shipments[0].containerDate = null;
    db.rows.users.find(u => u.id === 90).role = "staff";
    db.rows.users.find(u => u.id === 90).permissions = [
      "shipments",
      "warehouse_scope:2",
    ];
    await expect(getShipmentCancellation(1, staff)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("paid mixed cash preserves principal, paid proof and original ledger without cash release", async () => {
    seed();
    seedSeaFinancialCashFixture(db.rows, false);
    const at = new Date("2026-11-20T01:00:00Z");
    Object.assign(db.rows.shipments[0], { status: "PENDING" });
    Object.assign(db.rows.payments[0], { status: "paid", paymentDate: at });
    db.rows.bank_transfers = [
      {
        id: 1,
        paymentId: 1,
        userId: 10,
        status: "approved",
        amount: "316.00",
        reviewedBy: 90,
        reviewedAt: at,
      },
    ];
    db.rows.payment_proof_events = [
      {
        id: 1,
        shipmentId: 1,
        eventType: "APPROVED",
        createdAt: at,
        actorUserId: 90,
        operationKey: "original_mixed_approval",
        requestHash: "a".repeat(64),
      },
    ];
    const v = await submit(3);
    expect(v.paid).toBe(true);
    expect((await review(v, "APPROVE", "approve-mixed")).state).toBe(
      "CANCELLED"
    );
    expect(io.release).not.toHaveBeenCalled();
    expect(db.rows.cash_wallet_operations).toHaveLength(1);
    expect(db.rows.wallets[0].balance).toBe(70);
    expect(db.rows.payments[0].status).toBe("paid");
  });
  it("same-key concurrency issues VOID at most once and preserves package until confirmed", async () => {
    seed(true, true);
    const a = adapter();
    a.lookup.mockResolvedValue(receipt({ invoice_status: 31 }));
    const v = await submit();
    const both = await Promise.all([
      review(v, "APPROVE", "approve-concurrent", a),
      review(v, "APPROVE", "approve-concurrent", a),
    ]);
    expect(both.every(x => x.state === "VOID_PENDING")).toBe(true);
    expect(a.void).toHaveBeenCalledTimes(1);
    expect(db.rows.packages[0].shipmentId).toBe(1);
    expect((await getShipmentCancellation(1, member)).state).toBe(
      "VOID_PENDING"
    );
  });
  it("real points return happens once and money balance is unchanged", async () => {
    seed(true);
    db.rows.shipments[0].pointsUsed = "10.00";
    const done = await review(await submit(), "APPROVE", "approve-points");
    expect(done.state).toBe("CANCELLED");
    expect(db.rows.wallets[0]).toMatchObject({ points: "40.00", balance: 70 });
    expect(db.rows.transactions).toHaveLength(1);
    expect(db.rows.transactions[0]).toMatchObject({
      type: "POINTS_EARN",
      amount: 0,
      pointsChange: 10,
    });
    await getShipmentCancellation(1, member);
    expect(db.rows.transactions).toHaveLength(1);
  });
  it("paid authority NONE cannot issue from status text only and does not call provider", async () => {
    seed();
    db.rows.shipments[0].status = "PENDING";
    const dispatch = vi.fn();
    await expect(
      issueOriginalShipmentInvoice(
        {
          shipmentId: 1,
          userId: 10,
          orderId: "SH-CANCEL-SYNTHETIC",
          totalAmount: "516.00",
        },
        dispatch
      )
    ).rejects.toThrow("ORIGINAL_SHIPMENT_PAID_EVIDENCE_REQUIRED");
    expect(dispatch).not.toHaveBeenCalled();
    expect(db.rows.invoices).toHaveLength(0);
  });
  it("issuer saves exact merchant and merges provider receipt with journal", async () => {
    seed(true);
    const dispatch = vi.fn(async () => ({
      status: "issued" as const,
      invoiceNumber: "AA12345678",
      invoiceDate: new Date("2026-11-20"),
      amegoResponse: { code: 0, invoice_number: "AA12345678" },
    }));
    const saved = await issueOriginalShipmentInvoice(
      {
        shipmentId: 1,
        userId: 10,
        orderId: "SH-CANCEL-SYNTHETIC",
        totalAmount: "516.00",
        amegoResponse: { kept: "original" },
      },
      dispatch
    );
    expect(dispatch).toHaveBeenCalledWith("AMEGO:12345678:shipment-v1");
    expect(saved.amegoResponse).toMatchObject({
      kept: "original",
      code: 0,
      piggyOriginalIssueV1: {
        state: "ISSUED",
        merchantIdentity: "AMEGO:12345678:shipment-v1",
      },
    });
  });
  it("issuer rechecks active cancellation after IO and never writes issued on a cancelled request", async () => {
    seed(true);
    const dispatch = vi.fn(async () => {
      const current = await getShipmentCancellation(1, member);
      await submit(current.revision, "request-during-issue");
      return {
        status: "issued" as const,
        invoiceNumber: "AA12345678",
        invoiceDate: new Date("2026-11-20"),
        amegoResponse: { code: 0 },
      };
    });
    await expect(
      issueOriginalShipmentInvoice(
        {
          shipmentId: 1,
          userId: 10,
          orderId: "SH-CANCEL-SYNTHETIC",
          totalAmount: "516.00",
        },
        dispatch
      )
    ).rejects.toThrow("SHIPMENT_CANCELLATION_PENDING");
    expect(db.rows.invoices[0].status).toBe("error");
    expect(db.rows.invoices[0].amegoResponse.piggyOriginalIssueV1.state).toBe(
      "DISPATCHING"
    );
    expect((await getShipmentCancellation(1, member)).state).toBe(
      "PAYMENT_CHECK_REQUIRED"
    );
  });
  it("canonical shipment ledger never queries or voids a linked Mall invoice", async () => {
    seed(true, true);
    db.rows.invoices[0].orderId = "MALL-1";
    const a = adapter();
    const done = await review(
      await submit(),
      "APPROVE",
      "approve-wrong-link",
      a
    );
    expect(done.state).toBe("PAYMENT_CHECK_REQUIRED");
    expect(a.lookup).not.toHaveBeenCalled();
    expect(a.void).not.toHaveBeenCalled();
  });

  it("direct unpaid empty default-issued placeholder cancels/releases parcel and preserves placeholder", async () => {
    seed();
    db.rows.shipments[0].invoiceStatus = "issued";
    db.rows.invoices = [
      {
        id: 1,
        shipmentId: 1,
        userId: 10,
        status: "issued",
        invoiceNumber: null,
        invoiceDate: null,
        amegoResponse: null,
      },
    ];
    const v = await submit();
    expect(v).toMatchObject({
      state: "CANCELLED",
      paid: false,
      refundStatus: "NOT_REQUIRED",
    });
    expect(db.rows.packages[0].shipmentId).toBeNull();
    expect(db.rows.invoices[0].status).toBe("issued");
    expect(io.release).not.toHaveBeenCalled();
  });
  it("paid no-invoice requests review then cancels with original money preserved, operation replay and CAS", async () => {
    seed(true);
    const v = await submit();
    expect(v).toMatchObject({
      state: "PENDING_REVIEW",
      paid: true,
      refundStatus: "MANUAL_REVIEW",
    });
    expect(db.rows.packages[0].shipmentId).toBe(1);
    expect(await submit()).toEqual(v);
    await expect(submit(2, "request-stale")).rejects.toThrow(
      "REVISION_CONFLICT"
    );
    const done = await review(v, "APPROVE", "approve-0001");
    expect(done.state).toBe("CANCELLED");
    expect(db.rows.payments[0].status).toBe("paid");
    expect(db.rows.payments[0].refundAmount).toBeNull();
    expect(db.rows.wallets[0].balance).toBe(70);
    expect(io.release).not.toHaveBeenCalled();
  });
  it.each(["DISPATCHING", "UNKNOWN"])(
    "error + %s is not never sent and fences shipping/new payment without blocking status reads",
    async state => {
      seed();
      db.rows.invoices = [
        {
          id: 1,
          shipmentId: 1,
          userId: 10,
          status: "error",
          invoiceNumber: null,
          invoiceDate: null,
          amegoResponse: { piggyOriginalIssueV1: { state } },
        },
      ];
      const v = await submit();
      expect(v.state).toBe("PAYMENT_CHECK_REQUIRED");
      expect(db.rows.packages[0].shipmentId).toBe(1);
      await expect(
        db.transaction((tx: any) => assertShipmentCancellationOpenTx(tx, 1))
      ).rejects.toThrow("SHIPMENT_CANCELLATION_PENDING");
      await expect(
        db.transaction((tx: any) =>
          updateShipmentLocked(tx, 1, { status: "PROCESSING" })
        )
      ).rejects.toThrow("SHIPMENT_CANCELLATION_PENDING");
      expect((await getShipmentCancellation(1, member)).state).toBe(
        "PAYMENT_CHECK_REQUIRED"
      );
    }
  );
  it.each(["failed", "expired"])(
    "historical %s external form never becomes never-sent",
    async status => {
      seed();
      db.rows.payments = [
        {
          id: 1,
          userId: 10,
          relatedType: "shipment",
          relatedId: 1,
          status,
          paymentMethod: "credit_card",
          ecpayResponse: { form: "original" },
        },
      ];
      expect((await submit()).state).toBe("PAYMENT_CHECK_REQUIRED");
      expect(db.rows.packages[0].shipmentId).toBe(1);
    }
  );
  it("APP_CASHIER_INTENT UNKNOWN is persistent payment check", async () => {
    seed();
    db.rows.shipment_status_events = [
      {
        id: 1,
        shipmentId: 1,
        action: "APP_CASHIER_INTENT",
        metadata: { state: "UNKNOWN" },
      },
    ];
    expect((await submit()).state).toBe("PAYMENT_CHECK_REQUIRED");
  });
  it("accepted VOID is not confirmation; CHECK only looks up, confirms original, same-TX cancellation and no double void", async () => {
    seed(true, true);
    const a = adapter();
    a.lookup.mockResolvedValueOnce(
      receipt({ invoice_type: "C0401", wait: [{ invoice_type: "C0501" }] })
    );
    const v = await submit(),
      pending = await review(v, "APPROVE", "approve-unknown", a);
    expect(pending.state).toBe("VOID_PENDING");
    expect(db.rows.packages[0].shipmentId).toBe(1);
    expect(a.void).toHaveBeenCalledTimes(1);
    const done = await review(pending, "CHECK", "check-original", a);
    expect(done).toMatchObject({
      state: "CANCELLED",
      invoiceStatus: "VOIDED",
      refundStatus: "MANUAL_REVIEW",
    });
    expect(a.void).toHaveBeenCalledTimes(1);
    expect(db.rows.invoices[0].amegoResponse.legacyPreserved).toBe("yes");
    expect(db.rows.shipments[0].invoiceStatus).toBe("voided");
    expect(db.rows.payments[0].status).toBe("paid");
    expect(await review(v, "APPROVE", "approve-unknown", a)).toEqual(pending);
    expect(a.void).toHaveBeenCalledTimes(1);
  });
  it("strict identity/amount/wait/acceptance rejects false confirmed outcomes", () => {
    seed(true, true);
    const invoice = db.rows.invoices[0];
    expect(confirmedShipmentInvoiceVoid({ code: 0 }, invoice)).toBe(false);
    for (const extra of [
      { order_id: "MALL-1" },
      { invoice_number: "BB12345678" },
      { buyer_name: "Other" },
      { total_amount: 515 },
      { sales_amount: 515 },
      { invoice_status: 3 },
      { wait: [{}] },
      { wait: null },
    ])
      expect(confirmedShipmentInvoiceVoid(receipt(extra), invoice)).toBe(false);
    expect(confirmedShipmentInvoiceVoid(receipt(), invoice)).toBe(true);
  });
  it("old invoice lacking merchant verifies only original ledger before freezing identity then void", async () => {
    seed(true, true);
    delete db.rows.invoices[0].amegoResponse.piggyOriginalIssueV1;
    const a = adapter();
    a.lookup.mockResolvedValueOnce(receipt({ invoice_type: "C0401" }));
    const done = await review(await submit(), "APPROVE", "approve-legacy", a);
    expect(done.state).toBe("CANCELLED");
    expect(a.lookup).toHaveBeenCalledTimes(2);
    expect(a.void).toHaveBeenCalledWith(
      "AA12345678",
      "AMEGO:12345678:shipment-v1",
      "合成管理原因"
    );
  });
  it("wrong old merchant lookup leaves UNKNOWN and never voids", async () => {
    seed(true, true);
    db.rows.invoices[0].amegoResponse = {};
    const a = adapter();
    a.lookup.mockResolvedValue(receipt({ buyer_identifier: "99999999" }));
    expect(
      (await review(await submit(), "APPROVE", "approve-legacy", a)).state
    ).toBe("PAYMENT_CHECK_REQUIRED");
    expect(a.void).not.toHaveBeenCalled();
  });
  it("paid full cash never performs unpaid release or cash refund", async () => {
    seed();
    seedSeaFinancialCashFixture(db.rows, true);
    await db.transaction(async (tx: any) => {
      await readShipmentCashFundingTx(
        tx,
        db.rows.shipments[0],
        db.rows.payments
      );
      await assertOriginalCashPaidTx(
        tx,
        db.rows.shipments[0],
        db.rows.payments
      );
    });
    const v = await submit(3);
    expect(v.paid).toBe(true);
    const done = await review(v, "APPROVE", "approve-cash");
    expect(done.state).toBe("CANCELLED");
    expect(done.refundStatus).toBe("MANUAL_REVIEW");
    expect(io.release).not.toHaveBeenCalled();
    expect(db.rows.cash_wallet_operations).toHaveLength(1);
    expect(db.rows.payments[0].status).toBe("paid");
  });
  it("owner isolation, staff scope and rejection preserve original parcel", async () => {
    seed(true);
    await expect(
      getShipmentCancellation(1, { role: "MEMBER", id: 11 })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const v = await submit();
    await expect(
      reviewShipmentCancellation(
        {
          shipmentId: 1,
          expectedRevision: v.revision,
          requestKey: v.requestKey!,
          operationKey: "member-approve",
          reason: "no",
          decision: "APPROVE",
        },
        member
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await listShipmentCancellationReviews(staff, {})).toHaveLength(1);
    const rejected = await review(v, "REJECT", "reject-0001");
    expect(rejected.state).toBe("REJECTED");
    expect(db.rows.packages[0].shipmentId).toBe(1);
    await db.transaction((tx: any) => assertShipmentCancellationOpenTx(tx, 1));
  });
  it("trusted original provider paid receipt survives pending cancellation and transitions review; arbitrary source cannot bypass", async () => {
    seed();
    db.rows.payments = [
      {
        id: 1,
        userId: 10,
        relatedType: "shipment",
        relatedId: 1,
        status: "pending",
        amount: "516.00",
        paymentMethod: "credit_card",
        paymentGateway: "newebpay",
        newebpayResponse: { original: true },
      },
    ];
    expect((await submit()).state).toBe("PAYMENT_CHECK_REQUIRED");
    await expect(
      db.transaction((tx: any) =>
        updateShipmentLocked(
          tx,
          1,
          { status: "PENDING", paymentProof: "NEWEBPAY:X" },
          { source: "sea_financial_guard" }
        )
      )
    ).rejects.toThrow("SHIPMENT_CANCELLATION_PENDING");
    await db.transaction(async (tx: any) => {
      const p = db.rows.payments[0],
        at = new Date();
      Object.assign(p, {
        status: "paid",
        paymentDate: at,
        newebpayTradeNo: "ORIGINAL-TRADE",
        refundAmount: null,
      });
      db.rows.payment_proof_events.push({
        id: 1,
        shipmentId: 1,
        eventType: "APPROVED",
        actorUserId: null,
        createdAt: at,
        operationKey: "service:provider_paid:1",
        requestHash: proofPayloadHash({
          type: "APPROVED",
          paymentId: 1,
          evidence: {
            kind: "verified_provider",
            providerTradeNo: "ORIGINAL-TRADE",
            amount: "516.00",
          },
        }),
      });
      await updateShipmentLocked(
        tx,
        1,
        { status: "PENDING", paymentProof: "NEWEBPAY:ORIGINAL-TRADE" },
        { source: "sea_financial_guard" }
      );
    });
    expect(await getShipmentCancellation(1, member)).toMatchObject({
      state: "PENDING_REVIEW",
      paid: true,
    });
    expect(db.rows.payments[0].status).toBe("paid");
  });
});
