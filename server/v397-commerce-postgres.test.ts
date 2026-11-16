import { randomUUID } from "node:crypto";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";
import { describe, expect, it, vi } from "vitest";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolClient } from "pg";
import * as s from "../drizzle/schema";
import type { MallAdminInputs, MallAdminProductDTO, MallCartDTO, MallInputs } from "../shared/mall";
import type { MallBulkInput } from "../shared/mallV397Bulk";
import type { MallInvoiceIntentPayload } from "../shared/mallV397Invoice";
import { mallTaipeiMinute } from "../shared/mallV397Checkout";

type QaDb = NodePgDatabase<typeof s>;
type QaTx = Parameters<Parameters<QaDb["transaction"]>[0]>[0];
const io = vi.hoisted(() => {
  const forbidden = (): never => { throw new Error("V397_QA_UNINJECTED_DB_OR_EXTERNAL_IO_FORBIDDEN"); };
  return {
    forbidden,
    getDb: vi.fn<() => Promise<QaTx>>(forbidden),
    withTransaction: vi.fn<(run: (tx: QaTx) => Promise<unknown>) => Promise<unknown>>(forbidden),
    getUserById: vi.fn<(id: number) => Promise<s.User | null>>(forbidden),
    getUserPermissions: vi.fn<(id: number) => Promise<string[]>>(forbidden),
  };
});
// Exact façade injection only. Every query/result below is executed by real Drizzle/pg.
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => new Proxy(io, {
  get(target, key) { return key === "then" ? undefined : key in target ? Reflect.get(target, key) : io.forbidden; },
}));
vi.mock("/home/ubuntu/piggy-code-review/server/db/core.ts", () => { throw new Error("V397_QA_DB_CORE_IMPORT_FORBIDDEN"); });
vi.mock("/home/ubuntu/piggy-code-review/server/_core/env.ts", () => { throw new Error("V397_QA_ENV_IMPORT_FORBIDDEN"); });
vi.mock("/home/ubuntu/piggy-code-review/server/services/amego.ts", () => new Proxy({
  issueMallInvoiceExact: io.forbidden, queryMallInvoiceExact: io.forbidden,
  voidMallInvoiceExact: io.forbidden, allowanceMallInvoiceExact: io.forbidden,
}, { get(target, key) { return key === "then" ? undefined : key in target ? Reflect.get(target, key) : io.forbidden; } }));
vi.mock("/home/ubuntu/piggy-code-review/server/linePush.ts", () => ({ sendLinePush: io.forbidden, writePushLog: io.forbidden }));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/notification.ts", () => ({ notifyOwner: io.forbidden }));
import { addCart, checkout, saveProduct } from "./services/mallCommerce";
import { listProducts, order as readOrder, product, publicProduct, readCart } from "./services/mallQueries";
import { savePromotion } from "./services/mallPricing";
import { allocateMallOrderNo } from "./services/mallOrderNumbers";
import { bulkUpdate, cost, previewBulk, saveCost } from "./services/mallProductAdmin";
import { reviewPayment, submitPaymentProof } from "./services/mallPayments";
import { issueMallInvoice, type MallInvoiceAdapter } from "./services/mallInvoice";
import { invoicePayloadHash, merchantBan } from "./services/mallInvoiceSnapshot";
import { recordMallWarehouseScan, updateItemProgress } from "./services/mallProcurementProgress";
import { completeGroup } from "./services/mallFulfillment";
import { lockPackageSourceParents } from "./services/packageSourceSafety";
import { confirmShipmentComplete, getShipmentCompletion } from "./services/shipmentCompletion";
import { anonymizeAccountForDeletion } from "./services/shipmentAnonymization";

function authorized(value: string | undefined): string {
  if (!value) throw new Error("V397_QA_DEDICATED_URL_REQUIRED_NO_FALLBACK");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("V397_QA_MALFORMED_URL"); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || url.hostname !== "127.0.0.1" || url.port !== "5432" || url.pathname !== "/v394_qa" || url.search || url.hash)
    throw new Error("V397_QA_UNAUTHORIZED_TARGET");
  return value;
}
function blockExternalIo() {
  const originalConnect = Socket.prototype.connect;
  vi.spyOn(Socket.prototype, "connect").mockImplementation(function (this: Socket, ...args: unknown[]): Socket {
    const first = Array.isArray(args[0]) ? args[0][0] as unknown : args[0];
    const options = first !== null && typeof first === "object" ? first as Record<string, unknown> : null;
    const host = options?.host ?? (typeof first === "number" ? args[1] : undefined);
    const port = options?.port ?? first;
    if (host !== "127.0.0.1" || String(port) !== "5432" || options?.path !== undefined)
      throw new Error("V397_QA_NONLOCAL_SOCKET_FORBIDDEN");
    return Reflect.apply(originalConnect, this, args) as Socket;
  });
  vi.spyOn(http, "request").mockImplementation(io.forbidden);
  vi.spyOn(http, "get").mockImplementation(io.forbidden);
  vi.spyOn(https, "request").mockImplementation(io.forbidden);
  vi.spyOn(https, "get").mockImplementation(io.forbidden);
  vi.stubGlobal("fetch", io.forbidden);
}
function pgFailure(error: unknown, code: string, fragment?: string): boolean {
  let current = error;
  for (let depth = 0; depth < 6; depth++) {
    if (current === null || typeof current !== "object") return false;
    const row = current as Record<string, unknown>;
    if (row.code === code && (!fragment || typeof row.message === "string" && row.message.includes(fragment))) return true;
    current = row.cause;
  }
  return false;
}
async function expectPgFailure(run: () => Promise<unknown>, code: string, fragment?: string) {
  let caught: unknown;
  try { await run(); } catch (error) { caught = error; }
  expect(pgFailure(caught, code, fragment), `expected PostgreSQL ${code}${fragment ? ` ${fragment}` : ""}`).toBe(true);
}
const privateFields = /productCostCny|chinaFreightCny|reinforcementCny|taiwanFreightTwd|exchangeRate|rateSource|rateAsOf/;
function assertPublic(value: unknown) { expect(JSON.stringify(value)).not.toMatch(privateFields); }
function confirmation(cart: MallCartDTO): NonNullable<MallInputs["checkout"]["priceConfirmation"]> {
  if (!cart.priceConfirmationToken) throw new Error("V397_QA_SIGNED_CART_QUOTE_MISSING");
  return { token: cart.priceConfirmationToken, confirmed: true };
}
function editInput(p: MallAdminProductDTO): MallAdminInputs["saveProduct"] {
  return { id: p.id, expectedRevision: p.revision, name: p.name, description: p.description,
    imageUrls: p.imageUrls, youtubeUrl: p.youtubeUrl, warehouseId: p.warehouseId,
    isActive: p.isActive, sortOrder: p.sortOrder, skus: p.skus.map(row => ({
      id: row.id, expectedRevision: row.revision, skuCode: row.skuCode,
      color: row.color, size: row.size, style: row.style, imageUrl: row.imageUrl,
      warehousePrice: row.warehousePrice, directPrice: row.directPrice,
      saleMode: row.saleMode, stockOnHand: row.stockOnHand, preorderLimit: row.preorderLimit,
      leadTimeDays: row.leadTimeDays, batchKey: row.batchKey, isActive: row.isActive,
    })) };
}

describe("V397 isolated PostgreSQL connection validation (offline)", () => {
  it.each([undefined, "", "malformed", "mysql://127.0.0.1:5432/v394_qa", "postgres://localhost:5432/v394_qa",
    "postgres://192.0.2.1:5432/v394_qa", "postgres://127.0.0.1/v394_qa", "postgres://127.0.0.1:5433/v394_qa",
    "postgres://127.0.0.1:5432/other", "postgres://127.0.0.1:5432/v394_qa?host=192.0.2.1",
    "postgres://127.0.0.1:5432/v394_qa#x", "postgres://127.0.0.1:5432/v394_qa/"])("refuses candidate %# before Pool creation", value => {
    expect(() => authorized(value)).toThrow();
  });
  it.each(["postgres", "postgresql"])("accepts only explicit local %s syntax", protocol => {
    const value = `${protocol}://127.0.0.1:5432/v394_qa`;
    expect(authorized(value)).toBe(value);
  });
});

describe.skipIf(process.env.V394_MALL_POSTGRES_QA !== "1")("V397 actual PostgreSQL services", () => {
  it("new synthetic commerce, progress and first shipment completion rollback; separately committed synthetic FS concurrency", async () => {
    // Root setup validates the same dedicated opt-in. No generic URL/PG/provider credential is read.
    const connectionString = authorized(process.env.V394_TEST_DATABASE_URL);
    blockExternalIo();
    vi.stubEnv("JWT_SECRET", "V397_LOCAL_SYNTHETIC_SIGNING_KEY_NOT_A_CREDENTIAL_397");
    const pool = new Pool({ connectionString, ssl: false, max: 3, connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 1000, options: "-c statement_timeout=15000 -c lock_timeout=5000 -c timezone=UTC" });
    const ns = `V397QA_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
    const rollback = new Error("V397_QA_OUTER_ROLLBACK_ONLY");
    const proof = "https://res.cloudinary.com/v397-qa-only/image/upload/synthetic-proof.jpg";
    const recipient = { name: "QA delivery identity (not invoice buyer)", phone: "QA_NOT_PHONE", address: "QA synthetic address; never deliver" };
    let client: PoolClient | undefined;
    let locked = false, completed = false;
    let outer: QaTx | null = null;
    let txDepth = 0, released = 0, reverted = 0;
    const checkpoint = async (name: string, run: () => Promise<void>) => {
      await run();
      console.log(`V397_POSTGRES_QA PASS ${name}`);
    };
    try {
      client = await pool.connect();
      await client.query("SELECT pg_advisory_lock(hashtext('v394:test-global'))");
      locked = true;
      const identity = await client.query<{ db: string; host: string; port: number }>(
        "SELECT current_database() AS db, host(inet_server_addr()) AS host, inet_server_port() AS port");
      expect(identity.rows).toEqual([{ db: "v394_qa", host: "127.0.0.1", port: 5432 }]);
      const db = drizzle(client, { schema: s });
      try {
        await db.transaction(async tx => {
          outer = tx;
          io.getDb.mockImplementation(async () => { if (!outer) return io.forbidden(); return outer; });
          io.withTransaction.mockImplementation(async run => {
            if (!outer) return io.forbidden();
            txDepth++;
            try { const result = await outer.transaction(run); released++; return result; }
            catch (error) { reverted++; throw error; }
            finally { txDepth--; }
          });
          const syntheticIds = new Set<number>();
          io.getUserById.mockImplementation(async id => {
            if (!syntheticIds.has(id)) return io.forbidden();
            const [row] = await tx.select().from(s.users).where(eq(s.users.id, id));
            return row ?? null;
          });
          io.getUserPermissions.mockImplementation(async id => {
            const row = await io.getUserById(id);
            return row?.isActive ? row.permissions ?? [] : [];
          });
          await tx.insert(s.mallSettings).values({ id: 1, enabled: true, paymentWindowHours: null, notices: ["V397 synthetic QA only"] })
            .onConflictDoUpdate({ target: s.mallSettings.id, set: { enabled: true, paymentWindowHours: null, notices: ["V397 synthetic QA only"] } });
          await tx.insert(s.systemSettings).values([
            { key: "cloudinary_cloud_name", value: "v397-qa-only" },
            { key: "amego_company_ban", value: "00000000" },
          ]).onConflictDoUpdate({ target: s.systemSettings.key, set: { value: sql`excluded."value"` } });
          const [warehouse] = await tx.insert(s.warehouses).values({ code: ns, name: "QA synthetic warehouse", recipient: "QA warehouse", phone: "QA_NOT_PHONE", address: "QA_NOT_DELIVERY", isActive: true, isDefault: false }).returning();
          const identities = await tx.insert(s.users).values([
            { openId: `${ns}_MEMBER`, memberNo: `RP${BigInt(`0x${ns.slice(-12)}`).toString().slice(-14)}`, name: "QA frozen member buyer", email: "member@example.invalid", lineUserId: `${ns}_NOT_LINE`, permissions: [] },
            { openId: `${ns}_OTHER`, name: "QA other member", email: "other@example.invalid", permissions: [] },
            { openId: `${ns}_STAFF`, name: "QA explicitly granted staff", email: "staff@example.invalid", permissions: ["mall_products", "mall_costs", "mall_orders", "warehouse_scan", "shipments", "invoices", `warehouse_scope:${warehouse.id}`] },
            { openId: `${ns}_ADMIN`, name: "QA generic admin without cost/fulfillment grants", role: "admin", permissions: ["mall_products"] },
          ]).returning();
          identities.forEach(row => syntheticIds.add(row.id));
          const [member, other, staff, genericAdmin] = identities;
          const uids = identities.map(row => row.id);
          const skuRow = async (id: number) => (await tx.select().from(s.mallSkus).where(eq(s.mallSkus.id, id)))[0];
          const orderRow = async (id: number) => (await tx.select().from(s.mallOrders).where(eq(s.mallOrders.id, id)))[0];
          const itemRow = async (id: number) => (await tx.select().from(s.mallOrderItems).where(eq(s.mallOrderItems.id, id)))[0];
          const groupRow = async (id: number) => (await tx.select().from(s.mallFulfillmentGroups).where(eq(s.mallFulfillmentGroups.id, id)))[0];
          const sideEffects = async () => ({
            notifications: await tx.select().from(s.notifications).where(inArray(s.notifications.userId, uids)).orderBy(asc(s.notifications.id)),
            outbox: await tx.select().from(s.notificationOutbox).where(inArray(s.notificationOutbox.userId, uids)).orderBy(asc(s.notificationOutbox.id)),
          });
          const orderState = async (id: number) => ({
            order: await orderRow(id),
            items: await tx.select().from(s.mallOrderItems).where(eq(s.mallOrderItems.orderId, id)).orderBy(asc(s.mallOrderItems.id)),
            groups: await tx.select().from(s.mallFulfillmentGroups).where(eq(s.mallFulfillmentGroups.orderId, id)).orderBy(asc(s.mallFulfillmentGroups.id)),
            payments: await tx.select().from(s.mallPayments).where(eq(s.mallPayments.orderId, id)).orderBy(asc(s.mallPayments.id)),
            events: await tx.select().from(s.mallOrderEvents).where(eq(s.mallOrderEvents.orderId, id)).orderBy(asc(s.mallOrderEvents.id)),
            packages: await tx.select().from(s.packages).where(eq(s.packages.sourceOrderId, id)).orderBy(asc(s.packages.id)),
            intents: await tx.select().from(s.mallInvoiceIntents).where(eq(s.mallInvoiceIntents.orderId, id)),
            invoices: await tx.select().from(s.invoices).where(eq(s.invoices.orderId, `MALL-${id}`)),
            ...await sideEffects(),
          });
          const newProduct = (suffix: string, warehousePrice = "100.00", directPrice = "200.00") => saveProduct(staff.id, {
            name: `${ns}_${suffix}`, description: "Synthetic rollback-only product", imageUrls: [proof], warehouseId: warehouse.id, isActive: true, sortOrder: 0,
            skus: [{ skuCode: `${ns}_${suffix}_SKU`, color: "QA_WHITE", size: "QA_SIZE", style: "QA_STYLE", imageUrl: proof, warehousePrice, directPrice, saleMode: "IN_STOCK", stockOnHand: 20, preorderLimit: null, leadTimeDays: null, batchKey: "", isActive: true }],
          });
          await checkpoint("daily 588 actual UPSERT crosses minutes, resets at Taipei midnight, rollback and five-digit growth", async () => {
            const at = new Date("2196-03-17T00:42:00Z"), minute = mallTaipeiMinute(at);
            const dayKey = "219603170000", nextDayKey = "219603180000";
            expect(await tx.select().from(s.mallOrderNumberCounters).where(inArray(s.mallOrderNumberCounters.taipeiMinute, [dayKey, nextDayKey]))).toEqual([]);
            expect(await allocateMallOrderNo(tx, at)).toBe(`FS${minute}-588`);
            expect(await allocateMallOrderNo(tx, new Date("2196-03-17T00:45:00Z"))).toBe("FS219603170845-589");
            expect(await allocateMallOrderNo(tx, new Date("2196-03-17T15:59:59Z"))).toBe("FS219603172359-590");
            expect(await allocateMallOrderNo(tx, new Date("2196-03-17T16:00:00Z"))).toBe("FS219603180000-588");
            expect(await allocateMallOrderNo(tx, new Date("2196-03-17T16:01:00Z"))).toBe("FS219603180001-589");
            expect((await tx.select().from(s.mallOrderNumberCounters).where(inArray(s.mallOrderNumberCounters.taipeiMinute, [dayKey, nextDayKey])).orderBy(asc(s.mallOrderNumberCounters.taipeiMinute))).map(row => [row.taipeiMinute, row.lastSequence])).toEqual([[dayKey, BigInt(590)], [nextDayKey, BigInt(589)]]);
            await tx.update(s.mallOrderNumberCounters).set({ lastSequence: BigInt(9999) }).where(eq(s.mallOrderNumberCounters.taipeiMinute, dayKey));
            expect(await allocateMallOrderNo(tx, at)).toBe(`FS${minute}-10000`);
            const failure = new Error("QA_FS_SAVEPOINT_ROLLBACK");
            await expect(tx.transaction(async nested => { await allocateMallOrderNo(nested, at); throw failure; })).rejects.toBe(failure);
            expect((await tx.select().from(s.mallOrderNumberCounters).where(eq(s.mallOrderNumberCounters.taipeiMinute, dayKey)))[0].lastSequence).toBe(BigInt(10000));
          });
          const p1 = await newProduct("PROMOTION"), p2 = await newProduct("AMOUNT", "90.00", "300.00");
          const started = new Date(Date.now() - 60000).toISOString(), ends = new Date(Date.now() + 3600000).toISOString();
          let activity = await savePromotion(staff.id, { skuId: p1.skus[0].id, expectedSkuRevision: p1.skus[0].revision, deliveryMode: "WAREHOUSE", type: "DIRECT_PRICE", value: "80", startsAt: started, endsAt: ends, isEnabled: true, reason: "QA exact sale price" });
          await savePromotion(staff.id, { skuId: p1.skus[0].id, expectedSkuRevision: p1.skus[0].revision, deliveryMode: "DIRECT_TW", type: "PERCENT_OFF", value: "10", startsAt: started, endsAt: ends, isEnabled: true, reason: "QA percentage" });
          await savePromotion(staff.id, { skuId: p2.skus[0].id, expectedSkuRevision: p2.skus[0].revision, deliveryMode: "WAREHOUSE", type: "AMOUNT_OFF", value: "50", startsAt: started, endsAt: ends, isEnabled: true, reason: "QA exact reduction" });
          await checkpoint("all three promotion types, SQL sorting before pagination and actual exclusion constraint", async () => {
            const shown = publicProduct(await product(p1.id));
            expect(shown.skus[0]).toMatchObject({ warehousePrice: "100.00", directPrice: "200.00", warehousePricing: { effectivePrice: "80.00" }, directPricing: { effectivePrice: "180.00" } });
            expect(publicProduct(await product(p2.id)).fromWarehousePrice).toBe("40.00");
            for (const sort of ["WAREHOUSE_PRICE_ASC", "WAREHOUSE_PRICE_DESC", "DIRECT_PRICE_ASC", "DIRECT_PRICE_DESC"] as const) {
              const page = await listProducts({ search: ns, page: 1, limit: 1, sort });
              expect(page.total).toBe(2); expect(page.hasMore).toBe(true);
              expect(page.items[0].id).toBe(sort === "WAREHOUSE_PRICE_ASC" || sort === "DIRECT_PRICE_DESC" ? p2.id : p1.id);
              assertPublic(page);
            }
            await expectPgFailure(() => tx.transaction(nested => nested.insert(s.mallPromotions).values({ skuId: p1.skus[0].id, deliveryMode: "WAREHOUSE", type: "DIRECT_PRICE", value: "80.00", startsAt: new Date(started), endsAt: new Date(ends), isEnabled: true, createdBy: staff.id, updatedBy: staff.id, reason: "QA overlapping DB exclusion probe" })), "23P01");
            // The native exclusion is [start,end), so an adjacent future interval is legal.
            await savePromotion(staff.id, { skuId: p1.skus[0].id, expectedSkuRevision: p1.skus[0].revision, deliveryMode: "WAREHOUSE", type: "DIRECT_PRICE", value: "80", startsAt: ends, endsAt: new Date(new Date(ends).getTime() + 3600000).toISOString(), isEnabled: true, reason: "QA half-open adjacent interval" });
          });
          await addCart(member.id, { skuId: p1.skus[0].id, quantity: 2, deliveryMode: "WAREHOUSE" });
          const dual = await addCart(member.id, { skuId: p1.skus[0].id, quantity: 1, deliveryMode: "DIRECT_TW" });
          const warehouseCart = dual.items.find(row => row.deliveryMode === "WAREHOUSE")!, directCart = dual.items.find(row => row.deliveryMode === "DIRECT_TW")!;
          const staleQuote = await readCart(tx, member.id, { cartItemIds: [warehouseCart.id] });
          const note = "QA immutable customer note\n<script>literal plain text, never execute</script>";
          const request: MallInputs["checkout"] = { cartItemIds: [warehouseCart.id], idempotencyKey: `${ns}_WAREHOUSE`, priceConfirmation: confirmation(staleQuote), invoice: { taxId: "00000000", invoiceTitle: "QA frozen company title", email: "invoice@example.invalid" }, customerNote: note };
          await checkpoint("signed scoped quote recomputation rejects changed promotion without cart/order/FS/reservation writes", async () => {
            expect(dual.subtotal).toBe("340.00"); expect(staleQuote.subtotal).toBe("160.00"); expect(staleQuote.items).toHaveLength(1);
            await expect(readCart(tx, other.id, { cartItemIds: [warehouseCart.id] })).rejects.toMatchObject({ code: "NOT_FOUND" });
            activity = await savePromotion(staff.id, { id: activity.id, expectedRevision: activity.revision, skuId: p1.skus[0].id, expectedSkuRevision: p1.skus[0].revision, deliveryMode: "WAREHOUSE", type: "DIRECT_PRICE", value: "70", startsAt: started, endsAt: ends, isEnabled: true, reason: "QA force re-confirmation" });
            const state = async () => ({ sku: await skuRow(p1.skus[0].id), cart: await tx.select().from(s.mallCartItems).where(eq(s.mallCartItems.userId, member.id)).orderBy(asc(s.mallCartItems.id)), orders: await tx.select().from(s.mallOrders).where(inArray(s.mallOrders.userId, uids)), counters: await tx.select().from(s.mallOrderNumberCounters).orderBy(asc(s.mallOrderNumberCounters.taipeiMinute)), ...await sideEffects() });
            const before = await state();
            await expect(checkout(member.id, request)).rejects.toThrow("PRICE_CHANGED");
            expect(await state()).toEqual(before);
            await expect(checkout(member.id, { ...request, priceConfirmation: undefined })).rejects.toThrow("PRICE_CONFIRMATION_REQUIRED");
            expect(await state()).toEqual(before);
            const valid = confirmation(await readCart(tx, member.id, { cartItemIds: [warehouseCart.id] }));
            await expect(checkout(member.id, { ...request, priceConfirmation: { ...valid, token: `${valid.token}x` } })).rejects.toThrow("PRICE_CONFIRMATION_REQUIRED");
            expect(await state()).toEqual(before);
            await expect(checkout(member.id, { ...request, cartItemIds: [directCart.id], recipient, priceConfirmation: valid })).rejects.toThrow("PRICE_CHANGED");
            expect(await state()).toEqual(before);
          });
          request.priceConfirmation = confirmation(await readCart(tx, member.id, { cartItemIds: [warehouseCart.id] }));
          const purchase = await checkout(member.id, request);
          const purchased = await readOrder(purchase.orderId, member.id);
          const boughtItem = purchased.items[0], boughtGroup = purchased.groups[0];
          await checkpoint("new FS checkout, pure warehouse null recipient, RP/member/title/note snapshots and immutable replay", async () => {
            const stored = await orderRow(purchase.orderId), minute = mallTaipeiMinute(stored.createdAt);
            expect(purchase.orderNo).toMatch(new RegExp(`^FS${minute}-[1-9][0-9]*$`)); expect(purchase.amount).toBe("140.00");
            const [counter] = await tx.select().from(s.mallOrderNumberCounters).where(eq(s.mallOrderNumberCounters.taipeiMinute, `${minute.slice(0, 8)}0000`));
            expect(counter.lastSequence).toBe(BigInt(purchase.orderNo.split("-")[1]));
            expect(stored.pricingTokenHash).toMatch(/^[a-f0-9]{64}$/); expect(stored.pricingConfirmedAt).toBeInstanceOf(Date);
            expect(purchased).toMatchObject({ recipientSnapshot: null, customerNote: note, memberSnapshot: { userId: member.id, memberNo: member.memberNo, name: member.name }, invoiceSnapshot: { type: "COMPANY", invoiceTitle: "QA frozen company title", buyerName: "QA frozen company title", buyerNameSource: "COMPANY_TITLE" } });
            expect(boughtGroup.recipientSnapshot).toBeNull(); expect(boughtItem.snapshot.recipient).toBeNull();
            expect(boughtItem.snapshot.member?.memberNo).toBe(member.memberNo);
            expect(boughtItem).toMatchObject({ progress: { status: "ORDERED", makingAt: null, warehouseScannedAt: null }, unitPrice: "70.00", lineTotal: "140.00" });
            expect((await tx.select().from(s.mallCartItems).where(eq(s.mallCartItems.userId, member.id))).map(row => row.id)).toEqual([directCart.id]);
            const before = await orderState(purchase.orderId), stock = await skuRow(p1.skus[0].id), counters = await tx.select().from(s.mallOrderNumberCounters);
            expect(await checkout(member.id, request)).toEqual(purchase);
            await expect(checkout(member.id, { ...request, customerNote: "changed" })).rejects.toMatchObject({ code: "CONFLICT" });
            expect(await orderState(purchase.orderId)).toEqual(before); expect(await skuRow(p1.skus[0].id)).toEqual(stock); expect(await tx.select().from(s.mallOrderNumberCounters)).toEqual(counters);
            await expect(readOrder(purchase.orderId, other.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
            assertPublic(purchased);
          });
          const legacyCart = await addCart(member.id, { skuId: p2.skus[0].id, quantity: 1, deliveryMode: "WAREHOUSE" });
          const legacyId = legacyCart.items.find(row => row.skuId === p2.skus[0].id)!.id;
          const legacy = await checkout(member.id, { cartItemIds: [legacyId], idempotencyKey: `${ns}_LEGACY_RECIPIENT`, recipient, priceConfirmation: confirmation(await readCart(tx, member.id, { cartItemIds: [legacyId] })), invoice: { email: "member@example.invalid" } });
          expect(await readOrder(legacy.orderId, member.id)).toMatchObject({ recipientSnapshot: null, invoiceSnapshot: { buyerName: member.name, buyerNameSource: "MEMBER_SNAPSHOT" }, groups: [{ recipientSnapshot: null }], items: [{ snapshot: { recipient: null } }] });
          await checkpoint("DIRECT_TW still requires recipient; warehouse legacy payload is ignored", async () => {
            const directQuote = await readCart(tx, member.id, { cartItemIds: [directCart.id] });
            const directRequest: MallInputs["checkout"] = { cartItemIds: [directCart.id], idempotencyKey: `${ns}_DIRECT`, invoice: { email: "member@example.invalid" }, priceConfirmation: confirmation(directQuote) };
            const before = await skuRow(p1.skus[0].id);
            await expect(checkout(member.id, directRequest)).rejects.toThrow("DIRECT_RECIPIENT_REQUIRED"); expect(await skuRow(p1.skus[0].id)).toEqual(before);
            const direct = await checkout(member.id, { ...directRequest, recipient });
            expect(await readOrder(direct.orderId, member.id)).toMatchObject({ amount: "180.00", recipientSnapshot: recipient, groups: [{ recipientSnapshot: recipient }], items: [{ snapshot: { recipient } }] });
          });
          await checkpoint("private nullable CNY costs use persisted grants/SQL precision and never modify public prices/snapshots", async () => {
            expect(await cost(staff.id, { skuId: p2.skus[0].id })).toMatchObject({ revision: 0, productCostCny: null, exchangeRate: null, estimate: { complete: false, total: null } });
            await expect(cost(genericAdmin.id, { skuId: p2.skus[0].id })).rejects.toMatchObject({ code: "FORBIDDEN" });
            await expect(cost(member.id, { skuId: p2.skus[0].id })).rejects.toMatchObject({ code: "FORBIDDEN" });
            const beforeSku = await skuRow(p2.skus[0].id), beforeOrder = await orderRow(legacy.orderId);
            const costInput = { skuId: beforeSku.id, expectedSkuRevision: beforeSku.revision, expectedRevision: 0, productCostCny: "10.1234", chinaFreightCny: null, reinforcementCny: null, taiwanFreightTwd: "5.0000", exchangeRate: null, rateSource: null, rateAsOf: null, reason: "QA_PRIVATE_COST_REASON" };
            const partial = await saveCost(staff.id, costInput);
            expect(partial).toMatchObject({ productCostCny: "10.1234", chinaFreightCny: null, exchangeRate: null, estimate: { complete: false, perUnitTotal: null, total: null } });
            const full = await saveCost(staff.id, { ...costInput, expectedRevision: partial.revision, chinaFreightCny: "2.0001", reinforcementCny: "1.0002", exchangeRate: "4.50000001", rateSource: "QA_FIXED_NOT_A_MARKET_RATE", rateAsOf: started });
            const expected = await tx.execute<{ expected: string }>(sql`SELECT round((10.1234::numeric + 2.0001::numeric + 1.0002::numeric) * 4.50000001::numeric + 5.0000::numeric, 2)::text AS expected`);
            expect(full.estimate.total).toBe(expected.rows[0].expected);
            const persisted = (await tx.select().from(s.mallSkuCosts).where(eq(s.mallSkuCosts.skuId, beforeSku.id)))[0];
            expect(persisted.exchangeRate).toBe("4.50000001"); expect(persisted.chinaFreightCny).toBe("2.0001");
            await expect(saveCost(staff.id, costInput)).rejects.toMatchObject({ code: "CONFLICT" });
            expect(await skuRow(beforeSku.id)).toEqual(beforeSku); expect(await orderRow(legacy.orderId)).toEqual(beforeOrder);
            assertPublic(publicProduct(await product(p2.id))); assertPublic(await readCart(tx, member.id)); assertPublic(await readOrder(legacy.orderId, member.id)); assertPublic(await sideEffects());
            const audit = await tx.select().from(s.activityLogs).where(and(eq(s.activityLogs.action, "MALL_SKU_COST_SAVE"), eq(s.activityLogs.userId, staff.id)));
            expect(audit).toHaveLength(2); expect(JSON.stringify(audit)).not.toMatch(privateFields); expect(JSON.stringify(audit)).not.toContain("QA_PRIVATE_COST_REASON");
          });
          await checkpoint("bulk preview and successful replay; one stale SKU rejects every row without partial writes/audit", async () => {
            const a = await product(p1.id, true), b = await product(p2.id, true);
            const input: MallBulkInput = { requestKey: `${ns}_BULK`, reason: "QA stock/sort only", products: [{ productId: a.id, expectedRevision: a.revision, sortOrder: 7 }], skus: [a, b].map(p => ({ skuId: p.skus[0].id, productId: p.id, expectedRevision: p.skus[0].revision, expectedProductRevision: p.revision, stockDelta: 1 })) };
            expect(await previewBulk(staff.id, input)).toMatchObject({ atomic: true, canApply: true, errors: [] });
            const applied = await bulkUpdate(staff.id, input); expect(applied).toMatchObject({ success: true, atomic: true }); assertPublic(applied);
            expect(await bulkUpdate(staff.id, input)).toEqual(applied);
            const fresh = [await product(p1.id, true), await product(p2.id, true)];
            const stale: MallBulkInput = { ...input, requestKey: `${ns}_BULK_STALE`, products: [{ productId: fresh[0].id, expectedRevision: fresh[0].revision, sortOrder: 99 }], skus: fresh.map((p, index) => ({ skuId: p.skus[0].id, productId: p.id, expectedRevision: p.skus[0].revision - index, expectedProductRevision: p.revision, warehousePrice: "110.00", stockDelta: 3 })) };
            const state = async () => ({ products: await tx.select().from(s.mallProducts).where(inArray(s.mallProducts.id, fresh.map(p => p.id))).orderBy(asc(s.mallProducts.id)), skus: await tx.select().from(s.mallSkus).where(inArray(s.mallSkus.productId, fresh.map(p => p.id))).orderBy(asc(s.mallSkus.id)), audit: await tx.select().from(s.activityLogs).where(eq(s.activityLogs.userId, staff.id)).orderBy(asc(s.activityLogs.id)) });
            const before = await state(), rejected = await bulkUpdate(staff.id, stale);
            expect(rejected).toMatchObject({ success: false, atomic: true, errors: [expect.objectContaining({ entity: "SKU", id: fresh[1].skus[0].id, code: "REVISION_CONFLICT" })] });
            expect(await state()).toEqual(before);
          });
          const progressInput = async (target: MallAdminInputs["updateItemProgress"]["target"], suffix: string): Promise<MallAdminInputs["updateItemProgress"]> => ({
            orderId: purchase.orderId, groupId: boughtGroup.id, requestKey: `${ns}_${suffix}`,
            expectedOrderRevision: (await orderRow(purchase.orderId)).revision, expectedGroupRevision: (await groupRow(boughtGroup.id)).revision,
            items: [{ itemId: boughtItem.id, expectedRevision: (await itemRow(boughtItem.id)).revision }], target, reason: "QA adjacent transition", ...(target === "MAKING" ? {} : { evidence: { reference: `${ns}_TRACKING`, note: "QA verified source evidence" } }),
          });
          const unpaid = await progressInput("MAKING", "UNPAID");
          const beforeUnpaid = await orderState(purchase.orderId);
          await expect(updateItemProgress(staff.id, unpaid)).rejects.toThrow("BASE_PAYMENT_REQUIRED"); expect(await orderState(purchase.orderId)).toEqual(beforeUnpaid);
          const adapter = {
            issue: vi.fn<(payload: MallInvoiceIntentPayload) => Promise<unknown>>(),
            lookup: vi.fn<(key: string, merchant: string) => Promise<unknown>>(),
          } satisfies MallInvoiceAdapter;
          adapter.issue.mockImplementation(async payload => {
            expect(txDepth, "adapter must run after service SAVEPOINT release, never inside payment callback").toBe(0);
            const [intent] = await tx.select().from(s.mallInvoiceIntents).where(eq(s.mallInvoiceIntents.orderId, purchase.orderId));
            expect(intent.state).toBe("SENDING"); expect(payload).toEqual(intent.payload);
            expect((await orderRow(purchase.orderId)).paymentStatus).toBe("APPROVED");
            throw new Error("QA_CONFIGURED_ISSUE_TIMEOUT");
          });
          adapter.lookup.mockImplementation(async () => { throw new Error("QA_CONFIGURED_LOOKUP_TIMEOUT"); });
          const submitted = await submitPaymentProof(member.id, { orderId: purchase.orderId, proofUrl: proof, bankLastFive: "00000", note: "QA synthetic manual proof" });
          const review = { paymentId: submitted.id, approved: true, reason: "QA synthetic approval" };
          await checkpoint("real payment approval survives configured post-transaction invoice failure; immutable company/product sale payload", async () => {
            expect(await reviewPayment(staff.id, review, adapter)).toMatchObject({ status: "APPROVED" });
            expect(adapter.issue).toHaveBeenCalledTimes(1); expect(adapter.lookup).not.toHaveBeenCalled();
            const [intent] = await tx.select().from(s.mallInvoiceIntents).where(eq(s.mallInvoiceIntents.orderId, purchase.orderId));
            expect(intent).toMatchObject({ state: "UNKNOWN", orderKey: `MALL-${purchase.orderId}`, merchantIdentity: "AMEGO:00000000:f0401-v397", payload: { buyerIdentifier: "00000000", buyerName: "QA frozen company title", totalAmount: "140.00", items: [{ sourceItemId: boughtItem.id, description: p1.name, quantity: 2, unitPrice: "70.00", amount: "140.00" }] } });
            expect(intent.payloadHash).toBe(invoicePayloadHash(intent.payload)); expect(intent.attemptedAt).toBeInstanceOf(Date);
            const frozen = intent.payload, frozenHash = intent.payloadHash;
            const changed = editInput(await product(p1.id, true)); changed.name = `${ns}_LIVE_RENAMED`; changed.skus[0].warehousePrice = "110.00";
            await saveProduct(staff.id, changed);
            await tx.update(s.users).set({ name: "QA live renamed member" }).where(eq(s.users.id, member.id));
            expect((await orderRow(purchase.orderId)).invoiceSnapshot.invoiceTitle).toBe("QA frozen company title");
            const updatedIntent = (await tx.select().from(s.mallInvoiceIntents).where(eq(s.mallInvoiceIntents.id, intent.id)))[0];
            expect(updatedIntent.payload).toEqual(frozen); expect(updatedIntent.payloadHash).toBe(frozenHash);
            await expectPgFailure(() => tx.transaction(nested => nested.update(s.mallInvoiceIntents).set({ payload: { ...frozen, buyerName: "QA illegal mutation" } }).where(eq(s.mallInvoiceIntents.id, intent.id))), "P0001", "MALL_INVOICE_INTENT_IMMUTABLE");
            await reviewPayment(staff.id, review, adapter); expect(adapter.issue).toHaveBeenCalledTimes(1);
            await issueMallInvoice(staff.id, { orderId: purchase.orderId }, adapter);
            expect(adapter.issue).toHaveBeenCalledTimes(1); expect(adapter.lookup).toHaveBeenLastCalledWith(intent.orderKey, intent.merchantIdentity);
            expect((await tx.select().from(s.mallInvoiceIntents).where(eq(s.mallInvoiceIntents.id, intent.id)))[0].state).toBe("UNKNOWN");
            adapter.lookup.mockImplementation(async (key, merchant) => {
              expect(txDepth).toBe(0); expect(key).toBe(intent.orderKey); expect(merchant).toBe(intent.merchantIdentity);
              return { code: 0, data: { invoice_number: "QA00000397", random_number: "0397", invoice_date: "20261116", invoice_status: 99, invoice_type: "C0401", order_id: key, seller_identifier: merchantBan(merchant), buyer_identifier: frozen.buyerIdentifier, buyer_name: frozen.buyerName, total_amount: frozen.totalAmount, sales_amount: frozen.salesAmount, tax_amount: frozen.taxAmount } };
            });
            expect(await issueMallInvoice(staff.id, { orderId: purchase.orderId }, adapter)).toMatchObject({ status: "ISSUED", invoiceNumber: "QA00000397" });
            const terminal = await orderState(purchase.orderId);
            await issueMallInvoice(staff.id, { orderId: purchase.orderId }, adapter);
            expect(await orderState(purchase.orderId)).toEqual(terminal); expect(adapter.issue).toHaveBeenCalledTimes(1); expect(adapter.lookup).toHaveBeenCalledTimes(2);
          });
          await checkpoint("ORDERED→MAKING→CHINA→warehouse uses actual payment/stock/package/events and old-key replay is immutable", async () => {
            const making = await progressInput("MAKING", "MAKING");
            const before = await orderState(purchase.orderId);
            await expect(updateItemProgress(genericAdmin.id, making)).rejects.toMatchObject({ code: "FORBIDDEN" }); expect(await orderState(purchase.orderId)).toEqual(before);
            const first = await updateItemProgress(staff.id, making); expect(first.items[0].progress.status).toBe("MAKING");
            await expect(updateItemProgress(staff.id, await progressInput("WAREHOUSE_ARRIVED", "SKIP_CHINA"))).rejects.toThrow("ITEM_PROGRESS_TRANSITION_INVALID");
            const stockBefore = await skuRow(p1.skus[0].id);
            const transit = await updateItemProgress(staff.id, await progressInput("CHINA_IN_TRANSIT", "CHINA")); expect(transit.items[0].progress.status).toBe("CHINA_IN_TRANSIT");
            const stockAfter = await skuRow(p1.skus[0].id);
            expect(stockAfter.stockOnHand).toBe(stockBefore.stockOnHand - boughtItem.quantity); expect(stockAfter.stockReserved).toBe(stockBefore.stockReserved - boughtItem.quantity);
            const arrival = await updateItemProgress(staff.id, await progressInput("WAREHOUSE_ARRIVED", "ARRIVAL"));
            expect(arrival.items[0].progress).toMatchObject({ status: "WAREHOUSE_ARRIVED", warehouseScannedAt: null, directTwInTransitAt: null, deliveredTwAt: null });
            const linked = (await tx.select().from(s.packages).where(eq(s.packages.sourceOrderItemId, boughtItem.id)))[0];
            expect(linked).toMatchObject({ userId: member.id, warehouseId: warehouse.id, sourceOrderId: purchase.orderId, quantity: boughtItem.quantity, status: "PENDING", shipmentId: null });
            const settled = await orderState(purchase.orderId), stock = await skuRow(p1.skus[0].id);
            expect(await updateItemProgress(staff.id, making)).toEqual({ ...first, replayed: true });
            await expect(updateItemProgress(staff.id, { ...making, reason: "key payload changed" })).rejects.toThrow("IDEMPOTENCY_KEY_REUSED");
            expect(await orderState(purchase.orderId)).toEqual(settled); expect(await skuRow(p1.skus[0].id)).toEqual(stock);
            expect(settled.events.filter(event => event.type === "ITEM_PROGRESS")).toHaveLength(3);
            await expect(completeGroup(staff.id, { groupId: boughtGroup.id })).rejects.toThrow();
            await expect(tx.transaction(async nested => {
              const context = await lockPackageSourceParents(nested, [linked]);
              await recordMallWarehouseScan(nested, context, linked, staff.id, warehouse.id, false);
            })).rejects.toThrow("實際倉庫掃碼");
            expect(await orderState(purchase.orderId)).toEqual(settled);
            await tx.transaction(async nested => {
              const context = await lockPackageSourceParents(nested, [linked]);
              await nested.select().from(s.warehouses).where(eq(s.warehouses.id, warehouse.id)).for("update");
              const [lockedPackage] = await nested.select().from(s.packages).where(eq(s.packages.id, linked.id)).for("update");
              await recordMallWarehouseScan(nested, context, lockedPackage, staff.id, warehouse.id, true);
              await nested.update(s.packages).set({ status: "RECEIVED" }).where(eq(s.packages.id, linked.id));
            });
            expect((await itemRow(boughtItem.id)).warehouseScannedAt).toBeInstanceOf(Date);
            expect((await orderRow(purchase.orderId)).status).toBe("OPEN");
            expect(adapter.issue).toHaveBeenCalledTimes(1);
          });
          await checkpoint("member and granted staff FIRST completion require actual payment+bank/package+box evidence; replay/DB immutability", async () => {
            const mallPackage = (await tx.select().from(s.packages).where(eq(s.packages.sourceOrderItemId, boughtItem.id)))[0];
            const makeShipment = async (suffix: string, parcel?: s.Package) => {
              const [shipment] = await tx.insert(s.shipments).values({ shipmentNo: `${ns}_${suffix}`, userId: member.id, recipientName: "QA shipment recipient", phone: "QA_NOT_PHONE", shippingAddress: "QA Taiwan address, synthetic only", idNumber: "QA_NOT_ID", status: "DELIVERED", deliveredAt: new Date(Date.now() - 10000), totalCost: 100, paymentSurcharge: "0.00", paymentMethod: "TRANSFER", packageCount: 1, carrierType: "宅配", warehouseId: warehouse.id, sourceOrderId: parcel?.sourceOrderId ?? null, sourceOrderItemId: parcel?.sourceOrderItemId ?? null }).returning();
              const pkg = parcel ?? (await tx.insert(s.packages).values({ userId: member.id, trackingNumber: `${ns}_${suffix}_PKG`, productName: "QA non-mall source parcel", quantity: 1, warehouseId: warehouse.id, status: "RECEIVED" }).returning())[0];
              await tx.update(s.packages).set({ status: "SHIPPED", shipmentId: shipment.id }).where(eq(s.packages.id, pkg.id));
              return { shipment, pkg };
            };
            const payment = async (shipment: s.Shipment, suffix: string) => (await tx.insert(s.payments).values({ merchantTradeNo: `${ns}_${suffix}_PAY`, userId: member.id, relatedType: "shipment", relatedId: shipment.id, amount: "100.00", paymentMethod: "transfer", status: "paid", paymentDate: new Date(Date.now() - 5000), paymentGateway: "manual" }).returning())[0];
            const bank = async (paid: s.Payment, approved: boolean) => (await tx.insert(s.bankTransfers).values({ userId: member.id, paymentId: paid.id, amount: "100.00", bankName: "QA_NOT_BANK", accountLast5: "00000", receiptImageUrl: proof, status: approved ? "approved" : "pending", reviewedBy: approved ? staff.id : null, reviewedAt: approved ? paid.paymentDate : null }).returning())[0];
            const box = async (shipment: s.Shipment, pkg: s.Package) => { await tx.insert(s.shipmentBoxes).values({ shipmentId: shipment.id, packageId: pkg.id, sourceBoxNumber: 1, displaySequence: 1, shipmentBoxNo: `${shipment.shipmentNo}-001`, length: 1, width: 1, height: 1, weight: 1 }); };
            const state = async (shipment: s.Shipment) => ({
              shipment: (await tx.select().from(s.shipments).where(eq(s.shipments.id, shipment.id)))[0],
              events: await tx.select().from(s.shipmentStatusEvents).where(eq(s.shipmentStatusEvents.shipmentId, shipment.id)).orderBy(asc(s.shipmentStatusEvents.id)),
              payments: await tx.select().from(s.payments).where(eq(s.payments.relatedId, shipment.id)).orderBy(asc(s.payments.id)),
              banks: await tx.select().from(s.bankTransfers).where(eq(s.bankTransfers.userId, member.id)).orderBy(asc(s.bankTransfers.id)),
              packages: await tx.select().from(s.packages).where(eq(s.packages.shipmentId, shipment.id)).orderBy(asc(s.packages.id)),
              boxes: await tx.select().from(s.shipmentBoxes).where(eq(s.shipmentBoxes.shipmentId, shipment.id)).orderBy(asc(s.shipmentBoxes.id)),
              rewards: await tx.select().from(s.referralRewards).where(eq(s.referralRewards.relatedShipmentId, shipment.id)),
              parent: await orderState(purchase.orderId),
            });
            const memberActor = { id: member.id, role: "MEMBER" as const }, staffActor = { id: staff.id, role: "STAFF" as const };
            const first = await makeShipment("MEMBER_COMPLETE", mallPackage);
            const input = { shipmentId: first.shipment.id, expectedRevision: first.shipment.revision, requestKey: `${ns}_MEMBER_COMPLETE_KEY` };
            const untouched = await state(first.shipment);
            await expect(confirmShipmentComplete(input, { id: other.id, role: "MEMBER" })).rejects.toMatchObject({ code: "NOT_FOUND" });
            await expect(confirmShipmentComplete(input, { id: genericAdmin.id, role: "STAFF" })).rejects.toMatchObject({ code: "FORBIDDEN" });
            await expect(confirmShipmentComplete({ ...input, expectedRevision: input.expectedRevision + 1 }, memberActor)).rejects.toThrow("REVISION_CONFLICT");
            await expect(confirmShipmentComplete(input, memberActor)).rejects.toThrow("PAYMENT_EVIDENCE_REQUIRED");
            expect(await state(first.shipment)).toEqual(untouched);
            const paid = await payment(first.shipment, "MEMBER");
            await expect(confirmShipmentComplete(input, memberActor)).rejects.toThrow("PAYMENT_EVIDENCE_REQUIRED");
            const transfer = await bank(paid, false);
            await expect(confirmShipmentComplete(input, memberActor)).rejects.toThrow("PAYMENT_EVIDENCE_REQUIRED");
            await tx.update(s.bankTransfers).set({ status: "approved", reviewedBy: staff.id, reviewedAt: paid.paymentDate }).where(eq(s.bankTransfers.id, transfer.id));
            await expect(confirmShipmentComplete(input, memberActor)).rejects.toThrow("SOURCE_EVIDENCE_REQUIRED");
            await box(first.shipment, first.pkg);
            expect(await getShipmentCompletion({ shipmentId: first.shipment.id }, memberActor)).toMatchObject({ canComplete: true, completedAt: null });
            const before = await state(first.shipment), result = await confirmShipmentComplete(input, memberActor), after = await state(first.shipment);
            expect(result).toMatchObject({ replayed: false, status: "DELIVERED", completion: { completedBy: member.id, completedByRole: "MEMBER", deliveredAt: first.shipment.deliveredAt!.toISOString(), revision: first.shipment.revision + 1 } });
            expect(after.events).toHaveLength(1); expect(after.events[0]).toMatchObject({ action: "CONFIRM_COMPLETE", source: "shipment_completion", actorUserId: member.id, shipmentRevision: result.completion.revision });
            expect(after.shipment.deliveredAt).toEqual(before.shipment.deliveredAt); expect(after.payments).toEqual(before.payments); expect(after.banks).toEqual(before.banks); expect(after.packages).toEqual(before.packages); expect(after.boxes).toEqual(before.boxes); expect(after.rewards).toEqual(before.rewards);
            const { notifications: beforeNotices, outbox: beforeOutbox, ...beforeParent } = before.parent;
            const { notifications: afterNotices, outbox: afterOutbox, ...afterParent } = after.parent;
            expect(afterParent).toEqual(beforeParent); expect(afterNotices.length).toBe(beforeNotices.length + 1); expect(afterOutbox.length).toBe(beforeOutbox.length + 1);
            expect(afterOutbox.at(-1)).toMatchObject({ event: "shipment_completed", status: "PENDING", attempts: 0 });
            expect(await confirmShipmentComplete(input, memberActor)).toEqual({ ...result, replayed: true });
            expect(await confirmShipmentComplete({ ...input, expectedRevision: 1, requestKey: `${ns}_COMPETING_STAFF` }, staffActor)).toEqual({ ...result, replayed: true });
            expect(await state(first.shipment)).toEqual(after);
            await expectPgFailure(() => tx.transaction(nested => nested.update(s.shipments).set({ completedBy: staff.id }).where(eq(s.shipments.id, first.shipment.id))), "P0001", "SHIPMENT_COMPLETION_IMMUTABLE");
            await expectPgFailure(() => tx.transaction(nested => nested.update(s.shipments).set({ status: "SHIPPED" }).where(eq(s.shipments.id, first.shipment.id))), "P0001", "SHIPMENT_COMPLETION_IMMUTABLE");
            await expectPgFailure(() => tx.transaction(nested => nested.update(s.shipments).set({ deliveredAt: new Date() }).where(eq(s.shipments.id, first.shipment.id))), "P0001", "SHIPMENT_COMPLETION_IMMUTABLE");
            for (const mutation of [{ userId: other.id }, { totalCost: 101 }, { paymentProof: proof }, { warehouseId: null }]) {
              await expectPgFailure(() => tx.transaction(nested => nested.update(s.shipments).set(mutation).where(eq(s.shipments.id, first.shipment.id))), "P0001", "SHIPMENT_COMPLETION_IMMUTABLE");
            }
            expect(await state(first.shipment)).toEqual(after);
            const second = await makeShipment("STAFF_COMPLETE");
            await bank(await payment(second.shipment, "STAFF"), true); await box(second.shipment, second.pkg);
            const staffInput = { shipmentId: second.shipment.id, expectedRevision: second.shipment.revision, requestKey: `${ns}_STAFF_COMPLETE_KEY` };
            const staffResult = await confirmShipmentComplete(staffInput, staffActor);
            expect(staffResult).toMatchObject({ replayed: false, status: "DELIVERED", completion: { completedBy: staff.id, completedByRole: "STAFF" } });
            const staffAfter = await state(second.shipment);
            expect(await confirmShipmentComplete({ ...staffInput, requestKey: `${ns}_COMPETING_MEMBER`, expectedRevision: 1 }, memberActor)).toEqual({ ...staffResult, replayed: true });
            expect(await state(second.shipment)).toEqual(staffAfter); expect(staffAfter.events).toHaveLength(1);
            expect(adapter.issue).toHaveBeenCalledTimes(1); expect(adapter.lookup).toHaveBeenCalledTimes(2);
            const beforeAnon = await tx.select().from(s.shipments).where(inArray(s.shipments.id, [first.shipment.id, second.shipment.id])).orderBy(asc(s.shipments.id));
            await anonymizeAccountForDeletion(tx, member.id);
            const afterAnon = await tx.select().from(s.shipments).where(inArray(s.shipments.id, [first.shipment.id, second.shipment.id])).orderBy(asc(s.shipments.id));
            for (let index = 0; index < beforeAnon.length; index++) {
              const { revision, updatedAt: ignoredBefore, ...beforeProtected } = beforeAnon[index];
              const { revision: newRevision, updatedAt: ignoredAfter, ...afterProtected } = afterAnon[index];
              expect(afterProtected).toEqual(beforeProtected);
              expect(newRevision).toBe(revision + 1);
            }
            const [tombstone] = await tx.select().from(s.users).where(eq(s.users.id, member.id));
            expect(tombstone).toMatchObject({ id: member.id, isActive: false, email: null, phone: null, loginMethod: "deleted" });
            await anonymizeAccountForDeletion(tx, member.id);
            expect(await tx.select().from(s.shipments).where(inArray(s.shipments.id, [first.shipment.id, second.shipment.id])).orderBy(asc(s.shipments.id))).toEqual(afterAnon);
            await anonymizeAccountForDeletion(tx, staff.id);
            const [staffCompleted] = await tx.select().from(s.shipments).where(eq(s.shipments.id, second.shipment.id));
            expect(staffCompleted.completedBy).toBe(staff.id);
            expect(staffCompleted.completedAt).toEqual(staffAfter.shipment.completedAt);
            expect(staffCompleted.userId).toBe(member.id);
            expect(staffCompleted.revision).toBe(staffAfter.shipment.revision + 2);
          });
          expect(txDepth).toBe(0); expect(released).toBeGreaterThan(0); expect(reverted).toBeGreaterThan(0);
          completed = true;
          throw rollback; // ONE outer BEGIN, unconditional ROLLBACK; no fixture COMMIT.
        });
      } catch (error) { if (error !== rollback) throw error; }
      finally { outer = null; }
      expect(completed).toBe(true);
      expect(await db.select().from(s.users).where(eq(s.users.openId, `${ns}_MEMBER`))).toEqual([]);
      expect(await db.select().from(s.warehouses).where(eq(s.warehouses.code, ns))).toEqual([]);
      expect(await db.select().from(s.mallOrderNumberCounters).where(inArray(s.mallOrderNumberCounters.taipeiMinute, ["219603170000", "219603180000"]))).toEqual([]);
      console.log(`V397_POSTGRES_QA OUTER_ROLLBACK_CONFIRMED savepoint_success=${released} savepoint_failure=${reverted}`);
      await checkpoint("two independent committed cross-minute FS allocations share unused synthetic day, 588/589; exact-row cleanup", async () => {
        const dates = [new Date("2197-03-18T00:42:00Z"), new Date("2197-03-18T00:45:00Z")], dayKey = "219703180000";
        // Refuse pre-existing data. No current-day deletion and no whole-table cleanup.
        expect(await db.select().from(s.mallOrderNumberCounters).where(eq(s.mallOrderNumberCounters.taipeiMinute, dayKey))).toEqual([]);
        const connections: PoolClient[] = [];
        let attempted = false;
        try {
          connections.push(await pool.connect());
          connections.push(await pool.connect());
          const jobs = connections.map((connection, index) => {
            const isolated = drizzle(connection, { schema: s });
            attempted = true;
            return isolated.transaction(nested => allocateMallOrderNo(nested, dates[index]));
          });
          const results = await Promise.allSettled(jobs); // settle BOTH before cleanup, including on failure.
          expect(results.every(result => result.status === "fulfilled")).toBe(true);
          const numbers = results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
          expect(numbers.map(number => Number(number.split("-")[1])).sort()).toEqual([588, 589]);
          expect(numbers[0]).toMatch(/^FS219703180842-(588|589)$/);
          expect(numbers[1]).toMatch(/^FS219703180845-(588|589)$/);
          expect((await db.select().from(s.mallOrderNumberCounters).where(eq(s.mallOrderNumberCounters.taipeiMinute, dayKey)))[0].lastSequence).toBe(BigInt(589));
          expect(await db.select().from(s.mallOrderNumberCounters).where(inArray(s.mallOrderNumberCounters.taipeiMinute, dates.map(mallTaipeiMinute)))).toEqual([]);
        } finally {
          // The absent-row precheck ran under the still-held global session lock.
          try { if (attempted) await db.delete(s.mallOrderNumberCounters).where(eq(s.mallOrderNumberCounters.taipeiMinute, dayKey)); }
          finally { connections.forEach(connection => connection.release()); }
        }
        expect(await db.select().from(s.mallOrderNumberCounters).where(eq(s.mallOrderNumberCounters.taipeiMinute, dayKey))).toEqual([]);
      });
    } finally {
      outer = null;
      io.getDb.mockImplementation(io.forbidden); io.withTransaction.mockImplementation(io.forbidden);
      io.getUserById.mockImplementation(io.forbidden); io.getUserPermissions.mockImplementation(io.forbidden);
      try { if (client && locked) await client.query("SELECT pg_advisory_unlock(hashtext('v394:test-global'))"); }
      finally { client?.release(); await pool.end(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
    }
  }, 120000);
});
