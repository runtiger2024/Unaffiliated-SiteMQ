import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, asc, eq, inArray } from "drizzle-orm";
import { readFileSync } from "node:fs";
import type { TrpcContext } from "./_core/context";

const io = vi.hoisted(() => ({ db: null as any, forbidden: vi.fn((..._: any[]): never => { throw new Error("DISPATCH_EXTERNAL_PROVIDER_OR_UNCONFIGURED_HELPER_FORBIDDEN"); }) }));
// Only connection/read/audit helpers are redirected. Every router, lifecycle,
// warehouse authorization, proof hash and financial/source guard is real SQL.
vi.mock("./db", () => new Proxy({
  getDb: async () => { if (!io.db) return io.forbidden(); return io.db; },
  withTransaction: async (fn: any) => { if (!io.db) return io.forbidden(); return io.db.transaction(fn); },
  getShipmentById: async (id: number) => (await io.db.select().from(shipments).where(eq(shipments.id, id)))[0] ?? null,
  getShipmentsByIds: async (ids: number[]) => io.db.select().from(shipments).where(inArray(shipments.id, ids)),
  createActivityLog: async (data: any) => io.db.insert(activityLogs).values(data),
  getUserPermissions: async (id: number) => {
    const [user] = await io.db.select().from(users).where(eq(users.id, id));
    if (!user?.isActive) return [];
    const roles = await io.db.select({ permissions: adminRoles.permissions }).from(adminRoleAssignments)
      .innerJoin(adminRoles, eq(adminRoles.id, adminRoleAssignments.roleId))
      .where(and(eq(adminRoleAssignments.userId, id), eq(adminRoles.isActive, true)));
    return Array.from(new Set([...(user.permissions ?? []), ...roles.flatMap((r: any) => r.permissions ?? []), ...(user.role === "admin" ? ["super_admin"] : [])]));
  },
}, { get(t, key) { if (key in t) return Reflect.get(t, key); if (key === "then") return undefined; return io.forbidden; } }));
vi.mock("./_core/env", () => ({ ENV: {} }));
vi.mock("./linePush", () => ({ sendLinePush: io.forbidden, getSiteUrl: io.forbidden, writePushLog: io.forbidden }));
vi.mock("./services/autoInvoice", () => ({ autoIssueShipmentInvoice: io.forbidden }));
vi.mock("./db/shipments", () => ({ getShipmentPackagesByShipmentIds: io.forbidden }));

import { shipmentsRouter } from "./routers/admin/shipments";
import { router } from "./_core/trpc";
import { proofPayloadHash } from "./services/paymentProofHistory";
import { shipments, packages, packageBoxes, shipmentBoxes, payments, warehouses, users, activityLogs, adminRoles, adminRoleAssignments, paymentProofEvents, shipmentStatusEvents } from "../drizzle/schema";
import type { PickingTask } from "../shared/warehouseCompletion";

const EXACT_URL = "postgresql://ubuntu@127.0.0.1:55628/dispatch_synthetic";
const SCHEMA = "dispatch_router_synthetic";
const at = new Date("2026-11-26T00:00:00.000Z");
const containerAt = new Date("2026-11-27T00:00:00.000Z");
const rows = [
  { id: 676, owner: 9100, actor: 973, payment: 191, due: 4314, submitted: 28, approved: 29, paymentAt: new Date("2026-11-26T01:44:01.874Z"), parcels: [{ id: 1484, boxes: 4 }] },
  { id: 677, owner: 9101, actor: 6, payment: 192, due: 2709, submitted: 30, approved: 31, paymentAt: new Date("2026-11-26T10:08:07.672Z"), parcels: [{ id: 1441, boxes: 1 }, { id: 1444, boxes: 1 }, { id: 1488, boxes: 2 }] },
];
const tables = ["users", "admin_roles", "admin_role_assignments", "warehouses", "shipments", "packages", "package_boxes", "shipment_boxes", "payments", "payment_proof_events", "shipment_status_events", "notifications", "notification_outbox", "activity_logs", "invoices", "bank_transfers", "wallets", "transactions", "system_settings", "warehouse_picking_tasks", "warehouse_picking_receipts", "warehouse_picking_audit"];
const immutable = tables.filter(t => !["shipments", "shipment_status_events", "notifications", "notification_outbox", "activity_logs"].includes(t));
let pool: Pool;
let db: ReturnType<typeof drizzle>;
let created = false;
const ctx = { user: { id: 9090, role: "admin", email: "synthetic-dispatch@invalid.test" }, req: { headers: {} }, res: {} } as TrpcContext;
const routes = router({ admin: router({ shipments: shipmentsRouter }) });
const caller = () => routes.createCaller(ctx).admin.shipments;
const call = (patch: any = {}) => caller().updateStatus({ id: 676, expectedRevision: 3, status: "PROCESSING", ...patch });
const batch = (ids = [676, 677], patch: any = {}) => caller().batchUpdateStatus({ ids, status: "PROCESSING", ...patch });
async function snapshot() {
  const result: Record<string, any[]> = {};
  for (const table of tables) result[table] = (await pool.query(`SELECT * FROM "${SCHEMA}"."${table}" t ORDER BY to_jsonb(t)::text`)).rows;
  return result;
}
async function unchanged(fn: () => Promise<any>, message?: string) {
  const before = await snapshot();
  if (message) await expect(fn()).rejects.toThrow(message); else await expect(fn()).rejects.toThrow();
  expect(await snapshot()).toEqual(before);
  expect(io.forbidden).not.toHaveBeenCalled();
}
async function successful(fn: () => Promise<any>, ids: number[], explicitDate = false) {
  const before = await snapshot();
  const result = await fn();
  expect(result).toMatchObject({ success: true });
  const after = await snapshot();
  for (const table of immutable) expect(after[table], `immutable ${table}`).toEqual(before[table]);
  for (const original of before.shipments) {
    const current = after.shipments.find(s => s.id === original.id)!;
    if (!ids.includes(original.id)) { expect(current).toEqual(original); continue; }
    expect(current).toMatchObject({ ...original, status: "PROCESSING", revision: 4, updatedAt: current.updatedAt, containerDate: current.containerDate });
    expect(current.containerDate).toBeInstanceOf(Date);
    if (explicitDate) expect(current.containerDate).toEqual(containerAt);
    expect(current.loadingDate).toBeNull();
    const events = after.shipment_status_events.filter(e => e.shipmentId === original.id && e.status === "PROCESSING");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ previousStatus: "PENDING", action: "STATUS_CHANGE", actorUserId: 9090, shipmentRevision: 4 });
    expect(after.notifications.filter(n => n.link === `/dashboard/shipments?shipmentId=${original.id}`)).toHaveLength(1);
  }
  expect(after.shipment_status_events).toHaveLength(before.shipment_status_events.length + ids.length);
  expect(after.notifications).toHaveLength(before.notifications.length + ids.length);
  expect(after.notification_outbox).toHaveLength(before.notification_outbox.length + ids.length);
  expect(io.forbidden).not.toHaveBeenCalled();
  return result;
}
async function picking(state: "OPEN" | "COMPLETED" = "COMPLETED", mutate?: (t: PickingTask) => void) {
  const row = (await db.select().from(shipments).where(eq(shipments.id, 676)))[0];
  const parcels = await db.select().from(packages).where(eq(packages.shipmentId, 676)).orderBy(asc(packages.id));
  const boxes = await db.select().from(shipmentBoxes).where(eq(shipmentBoxes.shipmentId, 676)).orderBy(asc(shipmentBoxes.id));
  // Exact original warehouseCompletion subject() digest, never a constant fake hash.
  const snapshotHash = proofPayloadHash({ ownerId: row.userId, warehouseId: row.warehouseId,
    parcels: parcels.map(p => ({ id: p.id, trackingNumber: p.trackingNumber })),
    boxes: boxes.map(b => ({ id: b.id, packageId: b.packageId, sourceBoxNumber: b.sourceBoxNumber, label: b.shipmentBoxNo })) });
  const t: PickingTask = { shipmentId: row.id, shipmentNo: row.shipmentNo!, ownerId: row.userId, warehouseId: row.warehouseId!, parentRevision: 3, revision: 6, snapshotHash, state,
    boxes: boxes.map(b => ({ boxId: b.id, packageId: b.packageId, trackingNumber: parcels.find(p => p.id === b.packageId)!.trackingNumber, sourceBoxNumber: b.sourceBoxNumber, label: b.shipmentBoxNo, state: state === "COMPLETED" ? "CONFIRMED" : "PENDING", method: state === "COMPLETED" ? "SCAN" : null, actorId: state === "COMPLETED" ? 9090 : null, checkedAt: state === "COMPLETED" ? at.toISOString() : null, reason: null })),
    createdBy: 9090, createdAt: at.toISOString(), completedBy: state === "COMPLETED" ? 9090 : null, completedAt: state === "COMPLETED" ? at.toISOString() : null };
  mutate?.(t);
  await pool.query("INSERT INTO warehouse_picking_tasks(shipment_id,owner_id,warehouse_id,parent_revision,revision,state,dto) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)", [t.shipmentId, t.ownerId, t.warehouseId, t.parentRevision, t.revision, t.state, JSON.stringify(t)]);
  return t;
}

describe("PG17.9 actual tRPC admin.shipments dispatch / real Drizzle / synthetic original evidence", () => {
  beforeAll(async () => {
    if (process.env.DISPATCH_LOCAL_PG_QA !== "1") throw new Error("DISPATCH_LOCAL_PG_QA=1_REQUIRED_WITH_OWNED_PG17.9_AT_127.0.0.1:55628/dispatch_synthetic");
    if (process.env.DATABASE_URL) throw new Error("FORMAL_DATABASE_URL_FORBIDDEN");
    pool = new Pool({ connectionString: EXACT_URL, ssl: false, max: 4, options: `-c search_path=${SCHEMA} -c timezone=UTC -c statement_timeout=10000 -c lock_timeout=3000`, connectionTimeoutMillis: 2000 });
    const info = (await pool.query("SELECT current_database() AS db,current_user AS usr,host(inet_server_addr()) AS host,inet_server_port() AS port,current_setting('server_version_num')::int AS version")).rows[0];
    expect(info).toEqual({ db: "dispatch_synthetic", usr: "ubuntu", host: "127.0.0.1", port: 55628, version: 170009 });
    console.info("DISPATCH_SYNTHETIC_PG", JSON.stringify(info));
    await pool.query(`CREATE SCHEMA "${SCHEMA}"`); created = true;
    await pool.query(readFileSync(new URL("./fixtures/shipment-dispatch-synthetic.sql", import.meta.url), "utf8"));
    db = drizzle(pool); io.db = db;
  });
  beforeEach(async () => {
    io.forbidden.mockClear();
    await pool.query(`TRUNCATE ${tables.map(t => `"${SCHEMA}"."${t}"`).join(",")} RESTART IDENTITY CASCADE`);
    await db.insert(users).values([
      { id: 9100, openId: "SYNTHETIC-MEMBER-676", lineUserId: "SYNTHETIC-LINE-676" },
      { id: 9101, openId: "SYNTHETIC-MEMBER-677", lineUserId: "SYNTHETIC-LINE-677" },
      ...[9090, 973, 6].map(id => ({ id, openId: `SYNTHETIC-ADMIN-${id}`, role: "admin" as const })),
    ]);
    await db.insert(adminRoles).values({ id: 1, name: "SYNTHETIC dispatch staff", permissions: ["shipments", "warehouse_scan", "warehouse_scope:1"] });
    await db.insert(adminRoleAssignments).values([9090, 973, 6].map(userId => ({ userId, roleId: 1, assignedBy: 9090 })));
    await db.insert(warehouses).values({ id: 1, code: "SYNTHETIC", name: "Synthetic warehouse", recipient: "Synthetic", phone: "0", address: "Synthetic local only", isActive: true, isDefault: true });
    for (const r of rows) {
      const proofUrl = `https://synthetic.invalid/dispatch-proof-${r.id}.png`;
      const submittedAt = new Date(r.paymentAt.getTime() - 60000);
      await db.insert(shipments).values({ id: r.id, shipmentNo: `SYNTHETIC${r.id}`, userId: r.owner, warehouseId: 1, recipientName: "Synthetic", phone: "0", shippingAddress: "Synthetic local fixture", idNumber: "SYNTHETIC", status: "PENDING", revision: 3, totalCost: r.due, paymentSurcharge: "0.00", packageCount: r.parcels.length, paymentMethod: "TRANSFER", paymentProof: proofUrl, paymentProofUploadedAt: submittedAt, breakdownJson: { synthetic: true, originalAmount: r.due }, createdAt: at, updatedAt: r.paymentAt });
      await db.insert(payments).values({ id: r.payment, merchantTradeNo: `SYNTHETIC-PAID-${r.id}`, userId: r.owner, relatedType: "shipment", relatedId: r.id, amount: `${r.due}.00`, paymentMethod: "transfer", status: "paid", paymentDate: r.paymentAt, refundAmount: null });
      await db.insert(paymentProofEvents).values([
        { id: r.submitted, shipmentId: r.id, eventType: "SUBMITTED", proofUrl, originalSubmittedAt: submittedAt, actorUserId: r.owner, operationKey: `synthetic_submit_${r.id}`, requestHash: proofPayloadHash({ syntheticSubmission: r.id }), createdAt: submittedAt },
        { id: r.approved, shipmentId: r.id, eventType: "APPROVED", proofUrl, originalSubmittedAt: submittedAt, actorUserId: r.actor, operationKey: `synthetic_approve_${r.id}`, requestHash: proofPayloadHash({ actorId: r.actor, payload: { type: "APPROVED", id: r.id, expectedRevision: 2, expectedProofEventId: r.submitted } }), createdAt: new Date(r.paymentAt.getTime() - 15) },
      ]);
      await db.insert(shipmentStatusEvents).values({ id: 1000 + r.id, shipmentId: r.id, userId: r.owner, previousStatus: "AWAITING_REVIEW", status: "PENDING", source: "admin_payment_review", actorUserId: r.actor, shipmentRevision: 3, action: "STATUS_CHANGE", dedupeKey: "status_revision_3", createdAt: new Date(r.paymentAt.getTime() + 10) });
      let seq = 0;
      for (const parcel of r.parcels) {
        await db.insert(packages).values({ id: parcel.id, trackingNumber: `SYNTHETIC-PARCEL-${parcel.id}`, productName: "Synthetic", userId: r.owner, warehouseId: 1, shipmentId: r.id, status: "SHIPPED", claimReviewStatus: null });
        for (let n = 1; n <= parcel.boxes; n++) {
          seq++;
          const size = { length: 50, width: 40, height: 30, weight: 8, cbm: 0.06, type: "general" };
          await db.insert(packageBoxes).values({ id: parcel.id * 10 + n, packageId: parcel.id, boxNumber: n, ...size });
          await db.insert(shipmentBoxes).values({ id: r.id * 10 + seq, shipmentId: r.id, packageId: parcel.id, sourceBoxNumber: n, displaySequence: seq, shipmentBoxNo: `SYNTHETIC${r.id}-${seq}`, ...size });
        }
      }
    }
  });
  afterAll(async () => { io.db = null; if (pool) { try { if (created) await pool.query(`DROP SCHEMA "${SCHEMA}" CASCADE`); } finally { await pool.end(); } } });

  it.each([676, 677])("SYNTHETIC%s original rev3 transfer + SHIPPED packages + no picking dispatches once", async id => successful(() => call({ id }), [id]));
  it("single explicit containerDate writes one event/notification, preserves original financial and source rows", async () => successful(() => call({ id: 677, containerDate: "2026-11-27" }), [677], true));
  it("batch dispatches both legal synthetic originals independently without manufacturing picking", async () => {
    expect(await successful(() => batch(), [676, 677])).toMatchObject({ updated: 2, skipped: 0, failures: [] });
  });
  it.each([{ id: 676, field: "loadingDate" }, { id: 677, field: "loadingDate" }, { id: 676, field: "containerDate" }, { id: 677, field: "containerDate" }])("date-only SYNTHETIC$id $field with no task writes date, keeps PENDING and no status notification", async ({ id, field }) => {
    const before = await snapshot();
    await caller().updateStatus({ id, expectedRevision: 3, [field]: "2026-11-27" });
    const after = await snapshot();
    for (const table of immutable) expect(after[table], `date-only immutable ${table}`).toEqual(before[table]);
    for (const original of before.shipments) {
      const current = after.shipments.find(s => s.id === original.id)!;
      expect(current).toEqual(original.id === id ? { ...original, [field]: containerAt, revision: 4, updatedAt: current.updatedAt } : original);
    }
    for (const table of ["shipment_status_events", "notifications", "notification_outbox"]) expect(after[table]).toEqual(before[table]);
    expect(io.forbidden).not.toHaveBeenCalled();
  });
  it.each(["loadingDate", "containerDate"] as const)("date-only first %s with existing OPEN task rejects and changes zero rows", async field => {
    await picking("OPEN"); await unchanged(() => caller().updateStatus({ id: 676, expectedRevision: 3, [field]: "2026-11-27" }));
  });
  it("batch duplicate id produces only one event and notification", async () => {
    expect(await successful(() => batch([676, 676]), [676])).toMatchObject({ updated: 1, skipped: 0 });
  });
  it("batch partial success commits legal row and leaves unpaid row/source/payment untouched", async () => {
    await db.update(payments).set({ status: "pending", paymentDate: null }).where(eq(payments.id, 192));
    const result: any = await successful(() => batch([676, 677], { containerDate: "2026-11-27" }), [676], true);
    expect(result).toMatchObject({ updated: 1, skipped: 1 });
    expect(result.failures).toHaveLength(1); expect(result.failures[0].id).toBe(677);
    expect(result.failures[0].code).not.toBe("OPERATION_UNCONFIRMED");
  });
  it("stale single expectedRevision is conflict and changes zero rows", async () => unchanged(() => call({ expectedRevision: 2 }), "REVISION_CONFLICT"));
  it("repeat committed dispatch with old revision is zero-write conflict, containerDate not overwritten", async () => {
    await call(); await unchanged(() => call({ containerDate: "2026-11-27" }), "REVISION_CONFLICT");
  });
  it.each(["CUSTOMS_INSPECTION", "SHIPPED", "DELIVERED", "AWAITING_REVIEW", "BOGUS"])("illegal direct PENDING -> %s is zero-write", async status => unchanged(() => call({ status }), "SHIPMENT_STATUS_TRANSITION_INVALID"));
  it("paid field without original proof or review event cannot substitute approval", async () => {
    await db.delete(paymentProofEvents); await db.delete(shipmentStatusEvents); await unchanged(() => call());
  });
  it("original APPROVED and review status without actual payment row cannot dispatch", async () => {
    await db.delete(payments).where(eq(payments.id, 191)); await unchanged(() => call());
  });
  it("pending payment cannot dispatch", async () => { await db.update(payments).set({ status: "pending", paymentDate: null }).where(eq(payments.id, 191)); await unchanged(() => call()); });
  it("real paid amount short by one cent cannot dispatch", async () => { await db.update(payments).set({ amount: "4313.99" }).where(eq(payments.id, 191)); await unchanged(() => call()); });
  it("real paid amount over by one cent cannot dispatch", async () => { await db.update(payments).set({ amount: "4314.01" }).where(eq(payments.id, 191)); await unchanged(() => call()); });
  it("refund amount blocks and preserves all rows", async () => { await db.update(payments).set({ refundAmount: "1.00" }).where(eq(payments.id, 191)); await unchanged(() => call()); });
  it("future paymentDate does not establish approval", async () => { await db.update(payments).set({ paymentDate: new Date("2099-01-01Z") }).where(eq(payments.id, 191)); await unchanged(() => call()); });
  it("payment owner mismatch cannot dispatch", async () => { await db.update(payments).set({ userId: 9101 }).where(eq(payments.id, 191)); await unchanged(() => call()); });
  it("package owner mismatch cannot dispatch", async () => { await db.update(packages).set({ userId: 9101 }).where(eq(packages.id, 1484)); await unchanged(() => call()); });
  it("package warehouse mismatch cannot dispatch", async () => { await db.update(packages).set({ warehouseId: 2 }).where(eq(packages.id, 1484)); await unchanged(() => call()); });
  it("missing all original shipment boxes never auto-creates replacements", async () => { await db.delete(shipmentBoxes).where(eq(shipmentBoxes.shipmentId, 676)); await unchanged(() => call()); });
  it("missing a parcel's frozen box rejects incomplete source set", async () => { await db.delete(shipmentBoxes).where(eq(shipmentBoxes.packageId, 1441)); await unchanged(() => call({ id: 677 })); });
  it("wrong frozen package link cannot dispatch", async () => { await db.update(shipmentBoxes).set({ packageId: 1441 }).where(eq(shipmentBoxes.id, 6761)); await unchanged(() => call()); });
  it("zero original sourceBoxNumber cannot dispatch", async () => { await db.update(shipmentBoxes).set({ sourceBoxNumber: 0 }).where(eq(shipmentBoxes.id, 6761)); await unchanged(() => call()); });
  it("blank original box label cannot dispatch", async () => { await db.update(shipmentBoxes).set({ shipmentBoxNo: " " }).where(eq(shipmentBoxes.id, 6761)); await unchanged(() => call()); });
  it("package count mismatch cannot dispatch", async () => { await db.update(shipments).set({ packageCount: 2 }).where(eq(shipments.id, 676)); await unchanged(() => call()); });
  it("claim pending review cannot dispatch", async () => { await db.update(packages).set({ claimReviewStatus: "pending_review" }).where(eq(packages.id, 1484)); await unchanged(() => call()); });
  it("tampered true APPROVED payload hash cannot authorize original flow", async () => { await db.update(paymentProofEvents).set({ requestHash: "b".repeat(64) }).where(eq(paymentProofEvents.id, 29)); await unchanged(() => call()); });
  it("APPROVED proof URL differing from original submitted/current proof cannot dispatch", async () => { await db.update(paymentProofEvents).set({ proofUrl: "https://synthetic.invalid/wrong.png" }).where(eq(paymentProofEvents.id, 29)); await unchanged(() => call()); });
  it("original admin_payment_review actor mismatch cannot authorize original proof", async () => { await db.update(shipmentStatusEvents).set({ actorUserId: 6 }).where(eq(shipmentStatusEvents.id, 1676)); await unchanged(() => call()); });
  it("original admin_payment_review revision mismatch cannot authorize original proof", async () => { await db.update(shipmentStatusEvents).set({ shipmentRevision: 2 }).where(eq(shipmentStatusEvents.id, 1676)); await unchanged(() => call()); });
  it("existing OPEN picking is not bypassed by valid original financial/source evidence", async () => { await picking("OPEN"); await unchanged(() => call()); });
  it("existing MISSING box in picking is not bypassed", async () => { await picking("OPEN", t => { t.boxes[0].state = "MISSING"; t.boxes[0].reason = "synthetic missing original"; }); await unchanged(() => call()); });
  it("COMPLETED exact original snapshot with actual physical evidence dispatches without rewriting task", async () => { const t = await picking(); expect(t.snapshotHash).toMatch(/^[a-f0-9]{64}$/); await successful(() => call(), [676]); });
  it.each(["loadingDate", "containerDate"] as const)("existing OPEN task plus original %s cannot bypass PROCESSING guard", async field => {
    await picking("OPEN"); await db.update(shipments).set({ [field]: at }).where(eq(shipments.id, 676)); await unchanged(() => call());
  });
  it("COMPLETED task wrong snapshot digest remains conflict and zero-write", async () => { await picking("COMPLETED", t => { t.snapshotHash = "a".repeat(64); }); await unchanged(() => call()); });
  it("COMPLETED task missing physical confirmation cannot dispatch", async () => { await picking("COMPLETED", t => { t.boxes[0].state = "PENDING"; }); await unchanged(() => call()); });
  it("COMPLETED MANUAL confirmation without meaningful reason cannot dispatch", async () => { await picking("COMPLETED", t => { t.boxes[0].method = "MANUAL"; t.boxes[0].reason = "x"; }); await unchanged(() => call()); });
  it("COMPLETED confirmation dated in future cannot dispatch", async () => { await picking("COMPLETED", t => { t.boxes[0].checkedAt = "2099-01-01T00:00:00.000Z"; }); await unchanged(() => call()); });
  it("late real SQL notification failure rolls back shipment and status event, no financial/source/provider mutation", async () => {
    await pool.query(`CREATE FUNCTION "${SCHEMA}".synthetic_dispatch_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_DISPATCH_LATE_NOTIFICATION'; END $$; CREATE TRIGGER synthetic_dispatch_failure BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION "${SCHEMA}".synthetic_dispatch_failure()`);
    try {
      const before = await snapshot();
      const error = await call().then(() => null, error => error);
      expect(error).not.toBeNull();
      const messages: string[] = [];
      for (let cause = error; cause; cause = cause.cause) messages.push(String(cause.message));
      expect(messages.join("\n")).toContain("SYNTHETIC_DISPATCH_LATE_NOTIFICATION");
      expect(await snapshot()).toEqual(before);
      expect(io.forbidden).not.toHaveBeenCalled();
    } finally { await pool.query(`DROP TRIGGER synthetic_dispatch_failure ON notifications; DROP FUNCTION "${SCHEMA}".synthetic_dispatch_failure()`); }
  });
});
