import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { ShipmentTx } from "./services/shipmentCompletion";

const active = vi.hoisted(() => ({ db: null as any, upload: vi.fn(), forbidden: vi.fn(() => { throw new Error("EXTERNAL_IO_FORBIDDEN"); }) }));
vi.mock("./db", () => ({ getDb: async () => active.db, withTransaction: async (fn: any) => active.db.transaction(fn), getUserPermissions: async () => ["shipments"], getPaymentById: active.forbidden }));
vi.mock("./services/mallCore", async original => ({ ...await original<any>(), assertUploadUrls: active.upload }));
vi.mock("pg", () => ({ Pool: active.forbidden, default: { Pool: active.forbidden } }));
vi.mock("./linePush", () => ({ sendLinePush: active.forbidden, getSiteUrl: active.forbidden }));
vi.mock("./services/ecpay", () => ({ creditCardRefund: active.forbidden }));

import { writeShipmentProof, shipmentProofReview } from "./services/shipmentPaymentProof";
import { updateShipmentLocked, SHIPMENT_STATUS_MESSAGES } from "./services/shipmentLifecycle";
import { persistShipmentNotification } from "./services/shipmentCompletion";
import { listVisibleNotifications } from "./services/v402Notifications";
import { notificationDestination } from "../client/src/lib/notificationDestination";

const at = new Date("2026-12-16T00:00:00Z"), dialect = new PgDialect();
type Row = Record<string, any>;
/** Synthetic SQL adapter: actual domain/lifecycle/notification code runs unchanged.
 * It checks WHERE scopes, CAS, transaction-only writes and rollback; not PostgreSQL QA. */
class Memory {
  rows: Record<string, Row[]> = {
    shipments: [{ id: 5001, shipmentNo: "SYNTHETIC-NOTIFICATION", userId: 5002, revision: 1, status: "PENDING_PAYMENT", totalCost: 400, paymentMethod: "TRANSFER", paymentProof: null, paymentProofUploadedAt: null, invoiceNumber: null, invoiceStatus: null, invoiceDate: null, completedAt: null, deliveredAt: null, loadingDate: null, containerDate: null, transactionId: null, breakdownJson: null, createdAt: at, updatedAt: at }],
    payments: [{ id: 5003, userId: 5002, relatedType: "shipment", relatedId: 5001, merchantTradeNo: "TRANSFER-SYNTHETIC-NOTIFICATION", amount: "400.00", paymentMethod: "transfer", status: "pending", paymentDate: null, refundAmount: null }],
    invoices: [], bank_transfers: [], shipment_status_events: [], payment_proof_events: [], activity_logs: [], notifications: [], notification_outbox: [], users: [{ id: 5002, lineUserId: "SYNTHETIC-LINE-NOT-A-RECIPIENT" }], cash_wallet_operations: [],
  };
  active = false; fail = ""; writes: string[] = []; locks: string[] = []; commits = 0; rollbacks = 0;
  matches(row: Row, where?: SQL): boolean {
    if (!where) return true;
    const { sql, params } = dialect.sqlToQuery(where);
    if (params.includes("SEA_FINANCIAL_INTENT")) {
      if (!sql.includes('"shipmentId" = $1')) throw new Error("UNSUPPORTED_INTENT_QUERY");
      return row.shipmentId === params[0] && (row.action === "SEA_FINANCIAL_INTENT" || row.dedupeKey?.startsWith("sea_fin_"));
    }
    const expression = sql.startsWith("(") && sql.endsWith(")") ? sql.slice(1, -1) : sql;
    return expression.split(/\s+and\s+/i).every(part => {
      const equal = /^"[^"]+"\."([^"]+)" = \$(\d+)$/.exec(part);
      if (equal) return row[equal[1]] === params[Number(equal[2]) - 1];
      const nullCheck = /^"[^"]+"\."([^"]+)" is null$/i.exec(part);
      if (nullCheck) return row[nullCheck[1]] == null;
      const included = /^"[^"]+"\."([^"]+)" in \(([^)]+)\)$/i.exec(part);
      if (included) return included[2].split(",").some(p => row[included[1]] === params[Number(p.trim().slice(1)) - 1]);
      throw new Error(`UNSUPPORTED_SQL:${sql}`);
    });
  }
  select(projection?: Row) {
    let name = "", where: SQL | undefined, limit: number | undefined;
    const q: any = {
      from: (table: any) => { name = getTableName(table); if (!Object.hasOwn(this.rows, name)) throw new Error(`UNSUPPORTED_TABLE:${name}`); return q; },
      where: (value: SQL) => { where = value; return q; }, orderBy: () => q,
      limit: (value: number) => { limit = value; return q; },
      for: () => { if (!this.active) throw new Error("LOCK_OUTSIDE_TRANSACTION"); this.locks.push(name); return q; },
      then: (resolve: any, reject: any) => Promise.resolve().then(() => {
        const rows = this.rows[name].filter(r => this.matches(r, where)).slice(0, limit);
        return structuredClone(projection ? rows.map(r => Object.fromEntries(Object.keys(projection).map(k => [k, r[k]]))) : rows);
      }).then(resolve, reject),
    };
    return q;
  }
  mutation(name: string, apply: () => Row[]) {
    let result: Row[] | undefined;
    const run = () => {
      if (!this.active || name === "cash_wallet_operations") throw new Error("WRITE_FORBIDDEN");
      if (this.fail === name) throw new Error(`INJECTED_FAILURE:${name}`);
      if (!result) { this.writes.push(name); result = apply(); }
      return structuredClone(result);
    };
    return { returning: () => Promise.resolve().then(run), then: (resolve: any, reject: any) => Promise.resolve().then(run).then(resolve, reject) };
  }
  insert(table: any) {
    const name = getTableName(table);
    return { values: (values: Row) => this.mutation(name, () => {
      const row = { id: this.rows[name].length + 1, createdAt: new Date(), isRead: false, memberHiddenAt: null, ...structuredClone(values) };
      this.rows[name].push(row); return [row];
    }) };
  }
  update(table: any) {
    const name = getTableName(table);
    return { set: (patch: Row) => ({ where: (where: SQL) => this.mutation(name, () => {
      const rows = this.rows[name].filter(r => this.matches(r, where));
      rows.forEach(r => Object.assign(r, structuredClone(patch))); return rows;
    }) }) };
  }
  async execute(value: SQL) {
    const query = dialect.sqlToQuery(value);
    if (!query.sql.includes("WITH bounds AS") || !query.sql.includes('n."userId"=') || !query.sql.includes('n."memberHiddenAt" IS NULL')) throw new Error("UNSUPPORTED_EXECUTE");
    const uid = query.params[0];
    const rows = this.rows.notifications.filter(n => n.userId === uid && n.memberHiddenAt === null).map(n => ({ ...n, tuple_at: "2026-12-16 00:00:00.000000" }));
    return { rows: [{ data: rows, total: rows.length, unread: rows.filter(r => !r.isRead).length, upper: Math.max(0, ...rows.map(r => r.id)) }] };
  }
  async transaction<T>(fn: (tx: ShipmentTx) => Promise<T>): Promise<T> {
    if (this.active) throw new Error("NESTED_TRANSACTION_FORBIDDEN");
    const snapshot = structuredClone(this.rows); this.active = true;
    try { const result = await fn(this as unknown as ShipmentTx); this.commits++; return result; }
    catch (error) { this.rows = snapshot; this.rollbacks++; throw error; }
    finally { this.active = false; }
  }
}
let memory: Memory;
const member = { role: "MEMBER" as const, id: 5002 }, staff = { role: "STAFF" as const, id: 5090, userId: 5002 };
const submit = (patch: Row = {}) => writeShipmentProof({ id: 5001, submissionKey: "synthetic_notification_submit", expectedRevision: 1, expectedProofEventId: null, proofUrl: "https://res.cloudinary.com/synthetic/image/upload/proof.jpg", ...patch }, member, "SUBMITTED");
const rejectedInput = (proofEventId: number) => ({ id: 5001, operationKey: "synthetic_notification_reject", expectedRevision: 2, expectedProofEventId: proofEventId, reasonCode: "UNREADABLE" as const, customerReason: "請提供包含銀行日期與金額的清晰畫面" });
const rejection = () => memory.rows.notifications.filter(n => n.title === "付款憑證已退回");
beforeEach(() => { memory = new Memory(); active.db = memory; active.upload.mockReset().mockResolvedValue(undefined); active.forbidden.mockClear(); });

describe("payment proof rejection notification: actual domain and persistence", () => {
  it("returns trusted customer reason, same-order link and compatible Web/App notification DTO", async () => {
    const a = await submit();
    await writeShipmentProof(rejectedInput(a.proofEventId!), staff, "REJECTED");
    expect(rejection()).toHaveLength(1);
    const row = rejection()[0];
    expect(row).toMatchObject({ userId: 5002, type: "SHIPMENT", link: "/dashboard/shipments?shipmentId=5001" });
    expect(row.message).toContain("退回原因：請提供包含銀行日期與金額的清晰畫面");
    expect(row.message).toContain("原集運單"); expect(row.message).toContain("重新上傳付款憑證");
    expect(row.message).not.toContain("集運單已建立");
    const outbox = memory.rows.notification_outbox.find(n => n.notificationId === row.id)!;
    expect(outbox).toMatchObject({ actionUrl: row.link, event: "status_pending_payment" }); expect(outbox.message).toContain(row.message);
    const page = await listVisibleNotifications(5002, {});
    expect(page.data.find(n => n.id === row.id)).toMatchObject({ title: row.title, message: row.message, link: row.link });
    expect(await listVisibleNotifications(6002, {})).toMatchObject({ data: [], total: 0 });
    expect(notificationDestination(row.link)).toBe(row.link);
    const exports: Record<string, any> = {};
    const code = ts.transpileModule(readFileSync("/home/ubuntu/reports/app-phrase-help-20261215-1940/app/src/lib/engagement/rules.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    runInNewContext(code, { exports, URL });
    expect(exports.notificationTarget(row.link)).toEqual({ pathname: "/shipment-proof", params: { id: "5001" } });
    expect(active.forbidden).not.toHaveBeenCalled();
  });
  it("keeps initial creation and ordinary proof-review meaning unchanged", async () => {
    await memory.transaction(tx => persistShipmentNotification(tx, memory.rows.shipments[0] as any, "集運單狀態更新", `${SHIPMENT_STATUS_MESSAGES.PENDING_PAYMENT}（SYNTHETIC-NOTIFICATION）`, "status_pending_payment"));
    await submit();
    expect(memory.rows.notifications.map(n => n.title)).toEqual(["集運單狀態更新", "集運單狀態更新"]);
    expect(memory.rows.notifications[0].message).toContain("集運單已建立，請完成付款以繼續處理");
    expect(memory.rows.notifications[1].message).toContain("付款憑證已收到，正在審核中");
    expect(rejection()).toHaveLength(0);
  });
  it("same-key rejection replay does not duplicate notification/outbox or alter money", async () => {
    const a = await submit(), money = structuredClone(memory.rows.payments);
    const input = rejectedInput(a.proofEventId!);
    expect((await writeShipmentProof(input, staff, "REJECTED")).operation.outcome).toBe("APPLIED");
    const snapshot = structuredClone(memory.rows);
    expect((await writeShipmentProof(input, staff, "REJECTED")).operation.outcome).toBe("REPLAYED");
    expect(memory.rows).toEqual(snapshot); expect(rejection()).toHaveLength(1);
    expect(memory.rows.payments).toEqual(money); expect(memory.rows.invoices).toEqual([]); expect(memory.rows.cash_wallet_operations).toEqual([]);
    expect(memory.rows.shipments[0]).toMatchObject({ status: "PENDING_PAYMENT", paymentProof: null, revision: 3 });
    expect((await shipmentProofReview(5001, 5002))).toMatchObject({ canSubmitProof: true, displayState: "UNREADABLE", customerReason: input.customerReason });
    await submit({ submissionKey: "synthetic_notification_resubmit", expectedRevision: 3, expectedProofEventId: a.proofEventId });
    expect(memory.rows.shipments).toHaveLength(1); expect(memory.rows.shipments[0]).toMatchObject({ id: 5001, status: "AWAITING_REVIEW" });
    expect(memory.rows.notifications.at(-1)!.message).toContain("付款憑證已收到，正在審核中");
  });
  it.each(["notifications", "notification_outbox"])("late %s failure rolls proof, revision, lifecycle and all notifications back", async table => {
    const a = await submit(), before = structuredClone(memory.rows); memory.fail = table;
    await expect(writeShipmentProof(rejectedInput(a.proofEventId!), staff, "REJECTED")).rejects.toThrow(`INJECTED_FAILURE:${table}`);
    expect(memory.rows).toEqual(before); expect(memory.rollbacks).toBe(1);
  });
  it("rejects foreign owner, member review, stale revision and missing public reason with no writes", async () => {
    const a = await submit(), before = structuredClone(memory.rows), input = rejectedInput(a.proofEventId!);
    await expect(writeShipmentProof(input, { ...staff, userId: 6002 }, "REJECTED")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(writeShipmentProof(input, member, "REJECTED")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(writeShipmentProof({ ...input, expectedRevision: 1 }, staff, "REJECTED")).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(writeShipmentProof({ ...input, customerReason: " " }, staff, "REJECTED")).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(memory.rows).toEqual(before); expect(active.forbidden).not.toHaveBeenCalled();
  });
  it("generic status reason, private notes and unrelated proof event cannot become rejection text", async () => {
    await submit(); memory.rows.shipments[0].adminNote = "PRIVATE_ADMIN_NOTE";
    await memory.transaction(tx => updateShipmentLocked(tx, 5001, { status: "PENDING_PAYMENT", paymentProof: null, paymentProofUploadedAt: null }, { source: "payment_proof", actorUserId: 5090, reason: "PRIVATE_GENERIC_REASON", paymentProofRejection: { id: 77, shipmentId: 6001, actorUserId: 5090, eventType: "REJECTED", reasonCode: "UNREADABLE", customerReason: "FOREIGN_PROOF_REASON" } as any }));
    expect(rejection()).toHaveLength(0);
    expect(memory.rows.notifications.at(-1)!.message).not.toMatch(/PRIVATE_|FOREIGN_/);
  });
  it("without a LINE binding persists in-app only, and GET never writes historical notifications", async () => {
    memory.rows.users[0].lineUserId = null;
    const a = await submit(); await writeShipmentProof(rejectedInput(a.proofEventId!), staff, "REJECTED");
    expect(rejection()).toHaveLength(1); expect(memory.rows.notification_outbox).toEqual([]);
    const before = structuredClone(memory.rows); await listVisibleNotifications(5002, {}); await shipmentProofReview(5001, 5002);
    expect(memory.rows).toEqual(before); expect(active.forbidden).not.toHaveBeenCalled();
  });
});
