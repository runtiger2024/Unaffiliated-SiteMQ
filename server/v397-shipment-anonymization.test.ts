import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, type SQL } from "drizzle-orm";
import { PgDialect, type PgTable } from "drizzle-orm/pg-core";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";
import type { Shipment, User } from "../drizzle/schema";
import type { AccountDeletionDb } from "./services/shipmentAnonymization";
const io = vi.hoisted(() => {
  const forbidden = (): never => { throw new Error("ANONYMIZATION_UNCONFIGURED_IO"); };
  return { forbidden, coreDb: vi.fn<() => Promise<unknown>>(forbidden) };
});
vi.mock("./db/core", () => ({ getDb: io.coreDb, withTransaction: io.forbidden }));
vi.mock("./_core/env", () => ({ ENV: {} }));
import { deleteUserById as rootDelete } from "./db";
import { deleteUserById as splitDelete, getUserByOpenId, getUserByEmail } from "./db/users";
import { assertShipmentPatchAllowed } from "./services/shipmentLifecycle";

const at = new Date("2026-11-16T12:00:00Z");
const member: User = {
  id: 9, openId: "apple:deleted-member-fixture", piggyId: "PII", email: "member@example.test",
  passwordHash: "fixture-not-a-password", name: "Private member", avatar: "https://example.test/avatar",
  phone: "0900000000", defaultAddress: "Private address", defaultTaxId: "12345678",
  defaultInvoiceTitle: "Private invoice", permissions: ["shipments"], isActive: true,
  loginMethod: "apple", role: "user", level: "VIP", memberNo: "RP1000009", referralCode: "RP1000009",
  referrerId: 4, lineUserId: "fixture-line", lineDisplayName: "Private LINE", linePictureUrl: "https://example.test/line",
  lineLinkedAt: at, emailVerified: true, emailVerifyToken: "fixture-verify", emailVerifyExpiry: at,
  passwordResetToken: "fixture-reset", passwordResetExpiry: at, notificationPrefs: { email: true, line: true },
  createdAt: at, updatedAt: at, lastSignedIn: at,
};
const shipment: Shipment = {
  id: 71, shipmentNo: "LH20261116001", numberScheme: null, taipeiBusinessDate: null, dailySequence: null,
  recipientName: "Historical recipient", phone: "0900000000", shippingAddress: "Historical receipt address",
  idNumber: "TEST_ONLY", taxId: null, invoiceTitle: null, note: "Historical note", adminNote: null,
  additionalServices: null, deliveryLocationRate: null, deliveryLocationName: null, status: "DELIVERED", revision: 9,
  deliveredAt: at, completedAt: at, completedBy: 99, completedByRole: "STAFF", completionRequestKey: "first-receipt-key",
  totalCost: 100, totalWeight: 1, totalCbm: 1, totalCai: 1, packageCount: 1, trackingNumberTW: "TW-TEST",
  paymentProof: "MANUAL:test", paymentProofUploadedAt: at, carrierType: "專車派送", carrierId: null,
  loadingDate: at, containerDate: at, feeAdjustNote: null, originalFee: null, returnReason: null,
  invoiceNumber: "TEST-INVOICE", invoiceDate: at, invoiceRandomCode: "0000", invoiceStatus: "issued",
  productUrl: null, shipmentProductImages: null, paymentMethod: "TRANSFER", pointsUsed: "0", pointsDiscount: "0",
  paymentSurcharge: "0", breakdownJson: null, transactionId: null, appRequestKey: "same-client-key", userId: 9,
  disclaimerAgreedAt: at, warehouseId: 2, sourceOrderId: null, sourceOrderItemId: null, createdAt: at, updatedAt: at,
};
type Row = Record<string, unknown>;
const dialect = new PgDialect();
/** Limited SQL evaluator: unknown syntax fails, and WHERE/CAS is actually applied. */
function matches(condition: SQL, row: Row): boolean {
  const query = dialect.sqlToQuery(condition);
  const tokens = query.sql.match(/\$\d+|"[^"]+"|\band\b|\bor\b|\blower\b|\bLOWER\b|[().=]/g) ?? [];
  if (tokens.join("") !== query.sql.replace(/\s/g, "")) throw new Error(`UNMOCKED_SQL:${query.sql}`);
  let index = 0;
  const consume = (value: string) => { if (tokens[index++] !== value) throw new Error(`BAD_SQL:${query.sql}`); };
  const operand = (): unknown => {
    const token = tokens[index++];
    if (token === "lower" || token === "LOWER") { consume("("); const value = operand(); consume(")"); return typeof value === "string" ? value.toLowerCase() : null; }
    if (token?.startsWith("$")) return query.params[Number(token.slice(1)) - 1];
    if (token?.startsWith('"')) { consume("."); const column = tokens[index++]; if (!column?.startsWith('"')) throw new Error("UNKNOWN_COLUMN"); return row[column.slice(1, -1)]; }
    throw new Error("UNKNOWN_OPERAND");
  };
  const primary = (): boolean => {
    if (tokens[index] === "(") { consume("("); const value = expression(); consume(")"); return value; }
    const left = operand(); consume("="); const right = operand(); return left === right;
  };
  const conjunction = (): boolean => { let value = primary(); while (tokens[index] === "and") { consume("and"); const next = primary(); value = value && next; } return value; };
  const expression = (): boolean => { let value = conjunction(); while (tokens[index] === "or") { consume("or"); const next = conjunction(); value = value || next; } return value; };
  const result = expression(); if (index !== tokens.length) throw new Error("UNCONSUMED_SQL"); return result;
}
const cleanupTables = ["app_refresh_tokens", "app_push_devices", "app_oauth_handoffs", "user_external_identities", "email_otps", "comment_likes", "note_likes", "comments", "user_notes", "notification_outbox", "notifications", "recipients", "referral_rewards", "admin_role_assignments", "line_push_logs", "mall_wishlist_items", "member_onboarding_progress", "mall_cart_items", "transactions", "wallets"];
class Memory {
  rows = new Map<string, Row[]>(); trace: string[] = []; inside = false; failure = ""; loseCas = false;
  constructor() {
    this.rows.set("users", [structuredClone(member), { ...structuredClone(member), id: 99, openId: "staff:fixture", email: "staff@example.test", role: "admin" }]);
    this.rows.set("shipments", [structuredClone(shipment)]);
    this.rows.set("packages", [{ id: 700, userId: 9, shipmentId: 71, status: "DELIVERED" }]);
    this.rows.set("shipment_status_events", [{ id: 1, shipmentId: 71, userId: 9, actorUserId: 99, action: "CONFIRM_COMPLETE", shipmentRevision: 9, createdAt: at }]);
    this.rows.set("activity_logs", []);
    for (const table of cleanupTables) this.rows.set(table, [{ id: 20, userId: 9 }, { id: 21, userId: 99 }]);
    this.rows.set("app_oauth_handoffs", [{ id: 20, userId: 9 }, { id: 21, userId: 99, initiatorUserId: 9 }, { id: 22, userId: 99 }]);
    this.rows.set("wallets", [{ id: 30, userId: 9 }, { id: 31, userId: 99 }]);
    this.rows.set("transactions", [{ id: 40, walletId: 30 }, { id: 41, walletId: 31 }]);
    this.rows.set("email_otps", [{ id: 20, email: "MEMBER@example.test" }, { id: 21, email: "staff@example.test" }]);
    this.rows.set("referral_rewards", [{ id: 20, referrerId: 9 }, { id: 21, referrerId: 99 }]);
  }
  data(table: string) { const rows = this.rows.get(table); if (!rows) throw new Error(`UNMOCKED_TABLE:${table}`); return rows; }
  get subject() { return this.data("users").find(row => row.id === 9)!; }
  get firstShipment() { return this.data("shipments")[0]; }
  check(stage: string) { if (!this.inside) throw new Error("WRITE_OUTSIDE_TX"); if (this.failure === stage) throw new Error(`INJECTED_FAILURE:${stage}`); this.trace.push(stage); }
  select = (projection?: Row) => {
    let table = ""; let condition: SQL | undefined; let lock: string | undefined; let ordered = false; let limit = Infinity;
    const result = () => {
      if (!["users", "shipments", "wallets"].includes(table)) throw new Error(`UNMOCKED_SELECT:${table}`);
      if (this.inside && !lock) throw new Error(`MISSING_TX_LOCK:${table}`);
      if (lock && lock !== (table === "users" ? "no key update" : "update")) throw new Error("UNMOCKED_LOCK");
      if (this.inside && table !== "users" && !ordered) throw new Error(`MISSING_STABLE_ORDER:${table}`);
      this.trace.push(`select:${table}:${lock ?? "read"}${ordered ? ":ordered" : ""}`);
      let rows = this.data(table).filter(row => !condition || matches(condition, row));
      if (ordered) rows = [...rows].sort((a, b) => Number(a.id) - Number(b.id));
      rows = rows.slice(0, limit);
      return rows.map(row => projection ? Object.fromEntries(Object.keys(projection).map(key => [key, row[key]])) : structuredClone(row));
    };
    const q = {
      from: (t: PgTable) => { table = getTableName(t); return q; }, where: (value: SQL) => { condition = value; return q; },
      orderBy: (..._values: SQL[]) => { ordered = true; return q; }, for: (value: string) => { lock = value; return q; },
      limit: (value: number) => { limit = value; return q; },
      then: (resolve: (value: Row[]) => unknown, reject?: (cause: unknown) => unknown) => Promise.resolve().then(result).then(resolve, reject),
    }; return q;
  };
  update = (t: PgTable) => ({ set: (patch: Row) => ({ where: (condition: SQL) => ({ returning: async (projection: Row) => {
    const table = getTableName(t); if (!["users", "shipments"].includes(table)) throw new Error(`UNMOCKED_UPDATE:${table}`);
    this.check(`update:${table}`);
    if (table === "shipments" && Object.keys(patch).some(key => !["revision", "updatedAt"].includes(key))) throw new Error("SHIPMENT_COMPLETION_IMMUTABLE");
    if (table === "shipments" && this.loseCas) return [];
    const rows = this.data(table).filter(row => matches(condition, row));
    for (const row of rows) Object.assign(row, patch);
    return rows.map(row => Object.fromEntries(Object.keys(projection).map(key => [key, row[key]])));
  } }) }) });
  delete = (t: PgTable) => ({ where: async (condition: SQL) => {
    const table = getTableName(t); if (!cleanupTables.includes(table)) throw new Error(`UNMOCKED_DELETE:${table}`);
    this.check(`delete:${table}`); this.rows.set(table, this.data(table).filter(row => !matches(condition, row)));
  } });
  insert = (t: PgTable) => ({ values: async (row: Row) => {
    const table = getTableName(t); if (table !== "activity_logs") throw new Error(`UNMOCKED_INSERT:${table}`);
    this.check(`insert:${String(row.action)}`); const rows = this.data(table);
    rows.push(structuredClone(row));
  } });
  transaction = async (fn: (tx: Memory) => Promise<unknown>) => {
    if (this.inside) throw new Error("NESTED_TX"); const snapshot = structuredClone(this.rows); const trace = [...this.trace];
    this.inside = true;
    try { return await fn(this); } catch (cause) { this.rows = snapshot; this.trace = trace; throw cause; } finally { this.inside = false; }
  };
  adapter(): AccountDeletionDb { return this as unknown as AccountDeletionDb; }
}
beforeEach(() => {
  io.coreDb.mockReset().mockImplementation(io.forbidden);
  vi.spyOn(Socket.prototype, "connect").mockImplementation(io.forbidden);
  vi.spyOn(http, "request").mockImplementation(io.forbidden);
  vi.spyOn(https, "request").mockImplementation(io.forbidden);
  vi.stubGlobal("fetch", io.forbidden);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const entries = [
  { name: "root", run: (m: Memory, id = 9) => rootDelete(id, m.adapter()) },
  { name: "split", run: (m: Memory, id = 9) => { io.coreDb.mockResolvedValue(m); return splitDelete(id); } },
];
for (const entry of entries) describe(`actual ${entry.name} deletion runtime`, () => {
  it("retains STAFF-completed receipt, owner, package and first actor; bumps revision with audited identity erasure", async () => {
    const mem = new Memory(); const receipt = structuredClone(mem.firstShipment); const packages = structuredClone(mem.data("packages"));
    expect(() => assertShipmentPatchAllowed(shipment, { userId: 0 })).toThrow("SHIPMENT_ALREADY_COMPLETED");
    await entry.run(mem);
    expect(mem.firstShipment).toEqual({ ...receipt, revision: 10, updatedAt: expect.any(Date) });
    expect(mem.data("packages")).toEqual(packages);
    expect(mem.subject).toMatchObject({ id: 9, isActive: false, loginMethod: "deleted", name: "已刪除帳戶", permissions: [], role: "user", memberNo: null, referralCode: null });
    expect(mem.subject.openId).toMatch(/^deleted:[0-9a-f-]{36}$/);
    for (const key of ["piggyId", "email", "passwordHash", "avatar", "phone", "defaultAddress", "defaultTaxId", "defaultInvoiceTitle", "referrerId", "lineUserId", "lineDisplayName", "linePictureUrl", "lineLinkedAt", "emailVerifyToken", "emailVerifyExpiry", "passwordResetToken", "passwordResetExpiry"]) expect(mem.subject[key], key).toBeNull();
    expect(mem.data("users")[1].isActive).toBe(true);
    expect(mem.data("shipment_status_events")[0]).toEqual({ id: 1, shipmentId: 71, userId: 9, actorUserId: 99, action: "CONFIRM_COMPLETE", shipmentRevision: 9, createdAt: at });
    expect(mem.data("shipment_status_events")).toHaveLength(1);
    expect(mem.data("activity_logs")).toHaveLength(2);
    expect(mem.data("activity_logs")[1]).toMatchObject({ action: "ACCOUNT_ANONYMIZED", userId: 9, userEmail: "" });
    expect(JSON.parse(String(mem.data("activity_logs")[0].details))).toMatchObject({ ownerAnonymized: true, completionActorAnonymized: false, previousRevision: 9, revision: 10 });
    expect(mem.trace.slice(0, 3)).toEqual(["select:users:no key update", "select:shipments:update:ordered", "update:shipments"]);
  });
  it("member who is both owner and completedBy is deleted without changing FK actor or duplicating receipt", async () => {
    const mem = new Memory(); Object.assign(mem.firstShipment, { completedBy: 9, completedByRole: "MEMBER" });
    await entry.run(mem);
    expect(mem.firstShipment).toMatchObject({ userId: 9, completedBy: 9, completedByRole: "MEMBER", completionRequestKey: "first-receipt-key", revision: 10, completedAt: at, deliveredAt: at });
    expect(mem.data("users").some(u => u.id === mem.firstShipment.completedBy)).toBe(true);
    expect(JSON.parse(String(mem.data("activity_logs")[0].details))).toMatchObject({ ownerAnonymized: true, completionActorAnonymized: true });
  });
  it("deleting STAFF actor preserves another member's ownership and records actor-only identity revision", async () => {
    const mem = new Memory(); await entry.run(mem, 99);
    expect(mem.firstShipment).toMatchObject({ userId: 9, completedBy: 99, completedByRole: "STAFF", revision: 10 });
    expect(mem.subject.isActive).toBe(true); expect(mem.data("users")[1].isActive).toBe(false);
    expect(JSON.parse(String(mem.data("activity_logs")[0].details))).toMatchObject({ ownerAnonymized: false, completionActorAnonymized: true });
  });
  it("revokes sessions/handoffs/devices/outbox/OTPs/cart and preserves previous privacy cleanup atomically", async () => {
    const mem = new Memory(); await entry.run(mem);
    for (const table of cleanupTables) expect(mem.data(table), table).toHaveLength(1);
    expect(mem.data("app_oauth_handoffs")[0].id).toBe(22);
    expect(mem.data("transactions")[0].walletId).toBe(31);
    expect(mem.data("email_otps")[0].email).toBe("staff@example.test");
  });
  it("repeat deletion is idempotent: no revision, UUID, event or audit duplication", async () => {
    const mem = new Memory(); await entry.run(mem); const snapshot = structuredClone(mem.rows); await entry.run(mem);
    expect(mem.rows).toEqual(snapshot); expect(mem.data("shipment_status_events")).toHaveLength(1);
    expect(mem.data("activity_logs")).toHaveLength(2);
  });
  it("same client keys from different deleted users never collide under a shared sentinel", async () => {
    const mem = new Memory(); mem.data("shipments").push({ ...structuredClone(shipment), id: 72, userId: 99, completedBy: 99, completedByRole: "MEMBER" });
    await entry.run(mem); await entry.run(mem, 99);
    expect(mem.data("shipments").map(r => [r.userId, r.appRequestKey])).toEqual([[9, "same-client-key"], [99, "same-client-key"]]);
    expect(mem.data("users")[0].openId).not.toBe(mem.data("users")[1].openId);
  });
  it("incomplete historical shipment does not manufacture deliveredAt or completion evidence", async () => {
    const mem = new Memory(); Object.assign(mem.firstShipment, { status: "PENDING_PAYMENT", deliveredAt: null, completedAt: null, completedBy: null, completedByRole: null, completionRequestKey: null });
    await entry.run(mem);
    expect(mem.firstShipment).toMatchObject({ userId: 9, status: "PENDING_PAYMENT", revision: 10, deliveredAt: null, completedAt: null, completedBy: null, completionRequestKey: null });
  });
  it("privacy audit never overwrites status timeline dates for incomplete shipments", async () => {
    const mem = new Memory(); const timeline = structuredClone(mem.data("shipment_status_events"));
    Object.assign(mem.firstShipment, { status: "PROCESSING", deliveredAt: null, completedAt: null, completedBy: null, completedByRole: null, completionRequestKey: null });
    await entry.run(mem); expect(mem.data("shipment_status_events")).toEqual(timeline);
  });
  for (const stage of ["update:shipments", "insert:SHIPMENT_ACCOUNT_ANONYMIZED", "delete:app_push_devices", "update:users", "insert:ACCOUNT_ANONYMIZED"]) it(`failure at ${stage} rolls back receipt, identity, revisions and all cleanup`, async () => {
    const mem = new Memory(); const snapshot = structuredClone(mem.rows); mem.failure = stage;
    await expect(entry.run(mem)).rejects.toThrow(`INJECTED_FAILURE:${stage}`);
    expect(mem.rows).toEqual(snapshot); expect(mem.trace).toEqual([]);
  });
  it("lost shipment revision CAS aborts deletion without erasing identity or children", async () => {
    const mem = new Memory(); const snapshot = structuredClone(mem.rows); mem.loseCas = true;
    await expect(entry.run(mem)).rejects.toThrow("ACCOUNT_DELETION_SHIPMENT_REVISION_CONFLICT"); expect(mem.rows).toEqual(snapshot);
  });
  it("invalid/exhausted revision fails closed without mutating history", async () => {
    const mem = new Memory(); mem.firstShipment.revision = 2147483647; const snapshot = structuredClone(mem.rows);
    await expect(entry.run(mem)).rejects.toThrow("ACCOUNT_DELETION_SHIPMENT_REVISION_INVALID"); expect(mem.rows).toEqual(snapshot);
  });
  it("ordinary inactive account is anonymized; missing account is a harmless no-op", async () => {
    const mem = new Memory(); mem.subject.isActive = false; await entry.run(mem); expect(mem.subject.email).toBeNull();
    const snapshot = structuredClone(mem.rows); await entry.run(mem, 999); expect(mem.rows).toEqual(snapshot);
  });
});
describe("identity and isolation boundaries", () => {
  it("actual identity lookups cannot resolve old provider/openId or email after deletion", async () => {
    const mem = new Memory(); io.coreDb.mockResolvedValue(mem);
    expect((await getUserByOpenId(member.openId))?.id).toBe(9);
    expect((await getUserByEmail(member.email!))?.id).toBe(9);
    await splitDelete(9);
    expect(await getUserByOpenId(member.openId)).toBeNull(); expect(await getUserByEmail(member.email!)).toBeNull();
    expect(mem.data("user_external_identities").some(row => row.userId === 9)).toBe(false);
  });
  it("root missing adapter honors existing test getDb connection prohibition", async () => {
    expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined();
    await expect(rootDelete(9)).rejects.toThrow("TEST_DATABASE_CONNECTION_FORBIDDEN");
  });
  it("split missing mock or unavailable DB fails without fallback", async () => {
    await expect(splitDelete(9)).rejects.toThrow("ANONYMIZATION_UNCONFIGURED_IO"); io.coreDb.mockResolvedValue(null);
    await expect(splitDelete(9)).rejects.toThrow("資料庫連線失敗");
  });
  it("invalid ids are rejected before root/split database discovery", async () => {
    for (const id of [0, -1, 1.5, Number.NaN]) {
      await expect(rootDelete(id)).rejects.toThrow("ACCOUNT_DELETION_USER_INVALID");
      await expect(splitDelete(id)).rejects.toThrow("ACCOUNT_DELETION_USER_INVALID");
    }
    expect(io.coreDb).not.toHaveBeenCalled();
  });
  it("completed ordinary writer remains immutable with no anonymization bypass option", () => {
    expect(() => assertShipmentPatchAllowed(shipment, { userId: 0 })).toThrow("SHIPMENT_ALREADY_COMPLETED");
    expect(() => assertShipmentPatchAllowed(shipment, { completedBy: 9 })).toThrow("SHIPMENT_COMPLETION_FIELDS_IMMUTABLE");
  });
  it("all network operations are fail-closed and no provider/server is needed", () => {
    expect(() => fetch("https://example.test")).toThrow("ANONYMIZATION_UNCONFIGURED_IO");
    expect(() => new Socket().connect(5432, "127.0.0.1")).toThrow("ANONYMIZATION_UNCONFIGURED_IO");
    expect(() => http.request("http://127.0.0.1")).toThrow("ANONYMIZATION_UNCONFIGURED_IO");
    expect(() => https.request("https://example.test")).toThrow("ANONYMIZATION_UNCONFIGURED_IO");
  });
});
