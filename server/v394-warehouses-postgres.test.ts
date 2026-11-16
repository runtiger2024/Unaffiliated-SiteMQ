import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { count, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolClient } from "pg";
import * as schema from "../drizzle/schema";
import type { WarehouseSaveInput } from "../shared/warehouse";

// The production db module is NEVER evaluated: both seams use the exact real
// Drizzle outer transaction and nested real PostgreSQL SAVEPOINT transactions.
const seams = vi.hoisted(() => ({ getDb: vi.fn(), withTransaction: vi.fn() }));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => seams);
import {
  assignLegacyPackageWarehouse, assertShipmentWarehouseBinding,
  createPackagesWithWarehouse, getSelectableWarehouses, getWarehouseById,
  lockShipmentWarehousePackages, resolveExistingWarehouseSelection,
  saveWarehouse, setDefaultWarehouse, setWarehouseActive,
  updatePackageAtWarehouse, updatePackagesAtWarehouse,
} from "./services/warehouses";

/** No DATABASE_URL fallback, alternate host, implicit port, database or options. */
function authorizedTestConnection(value: string | undefined): string {
  if (!value) throw new Error("Dedicated V394_TEST_DATABASE_URL is required; no fallback is permitted");
  let url: URL;
  try { url = new URL(value); }
  catch { throw new Error("Refused: malformed isolated test connection"); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) ||
      url.hostname !== "127.0.0.1" || url.port !== "5432" ||
      url.pathname !== "/v394_qa" || url.search || url.hash) {
    throw new Error("Refused: only the authorized isolated local test database is permitted");
  }
  return value;
}

// These are intentionally nonsecret, invalid/synthetic strings used only to
// verify fail-closed parsing. None is ever given to a PostgreSQL driver.
describe("V394 isolated warehouse connection safety", () => {
  it.each([
    undefined,
    "",
    "not-a-uri",
    "mysql://127.0.0.1:5432/v394_qa",
    "postgresql://localhost:5432/v394_qa",
    "postgresql://192.0.2.1:5432/v394_qa",
    "postgresql://127.0.0.1/v394_qa",
    "postgresql://127.0.0.1:5433/v394_qa",
    "postgresql://127.0.0.1:5432/another_database",
    "postgresql://127.0.0.1:5432/v394_qa?host=192.0.2.1",
    "postgresql://127.0.0.1:5432/v394_qa#fragment",
    "postgresql://127.0.0.1:5432/v394_qa/",
  ])("rejects unauthorized candidate %# before opening a pool", candidate => {
    expect(() => authorizedTestConnection(candidate)).toThrow();
  });
  it.each(["postgres", "postgresql"])("permits explicit authorized endpoint syntax %s", protocol => {
    const synthetic = `${protocol}://127.0.0.1:5432/v394_qa`;
    expect(authorizedTestConnection(synthetic)).toBe(synthetic);
  });
});

// Normal all-project unit-test runs skip this opt-in integration test. The
// isolated runner itself refuses a missing dedicated private key (exit 2).
describe.skipIf(!process.env.V394_TEST_DATABASE_URL)("V394 real isolated PostgreSQL warehouses", () => {
  let pool: Pool | undefined;
  let heldLockClient: PoolClient | undefined;
  let baselineWarehouses: schema.Warehouse[] = [];
  let globalLockAcquired = false;
  beforeAll(async () => {
    const connectionString = authorizedTestConnection(process.env.V394_TEST_DATABASE_URL);
    pool = new Pool({ connectionString, ssl: false, max: 2, connectionTimeoutMillis: 5000 });
    heldLockClient = await pool.connect();
    await heldLockClient.query("SET statement_timeout = '120s'");
    await heldLockClient.query("SELECT pg_advisory_lock(hashtext('v394:test-global'))");
    globalLockAcquired = true;
    const verification = await heldLockClient.query("SELECT current_database() AS database, host(inet_server_addr()) AS address, inet_server_port() AS port");
    expect(verification.rows).toEqual([{ database: "v394_qa", address: "127.0.0.1", port: 5432 }]);
    baselineWarehouses = await drizzle(pool, { schema }).select().from(schema.warehouses).orderBy(schema.warehouses.id);
  }, 130000);
  afterAll(async () => {
    try {
      if (heldLockClient && globalLockAcquired) {
        await heldLockClient.query("SELECT pg_advisory_unlock(hashtext('v394:test-global'))");
      }
    } finally {
      heldLockClient?.release();
      await pool?.end();
    }
  }, 15000);
  it("executes one coherent warehouse/prealert/receive/shipment lifecycle and rolls back every fixture", async () => {
    if (!pool || !globalLockAcquired) throw new Error("Isolated suite lock was not acquired");
    const realDb = drizzle(pool, { schema });
    const namespace = `V394_WQA_${randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`;
    const rollback = new Error("V394_EXPECTED_FIXTURE_ROLLBACK");
    let completed = false;
    let nestedCommitted = 0;
    let nestedRolledBack = 0;
    let fixtureUserIds: number[] = [];
    let fixtureWarehouseIds: number[] = [];
    const { users, warehouses, packages, shipments, mallProducts, mallSkus,
      mallOrders, mallFulfillmentGroups, activityLogs } = schema;
    try {
      await realDb.transaction(async tx => {
        await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
        await tx.execute(sql`SET LOCAL statement_timeout = '15s'`);
        // Configuration lock is held until outer rollback, avoiding interference
        // with concurrent warehouse tests that use the same production lock.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('v394:warehouses'))`);
        seams.getDb.mockResolvedValue(tx);
        seams.withTransaction.mockImplementation(async (callback: (nested: typeof tx) => Promise<unknown>) => {
          try {
            const result = await tx.transaction(nested => callback(nested));
            nestedCommitted++;
            return result;
          } catch (error) {
            nestedRolledBack++;
            throw error;
          }
        });
        const [admin, member] = await tx.insert(users).values([
          { openId: `${namespace}_ADMIN`, name: "V394 synthetic QA administrator", email: "v394-qa-admin@example.invalid", role: "admin" },
          { openId: `${namespace}_MEMBER`, name: "V394 synthetic QA member", email: "v394-qa-member@example.invalid", role: "user" },
        ]).returning();
        fixtureUserIds = [admin.id, member.id];
        const actor = { id: admin.id, email: admin.email };
        const fields = (suffix: string): WarehouseSaveInput => ({
          code: `${namespace}_${suffix}`, name: `V394 synthetic QA warehouse ${suffix}`,
          recipient: "V394 synthetic QA recipient", phone: "QA_NOT_A_PHONE",
          postalCode: "QA_ONLY", address: "V394 QA fixture address; not a delivery address", isActive: true,
        });
        let a = await saveWarehouse(fields("A"), actor);
        let b = await saveWarehouse(fields("B"), actor);
        fixtureWarehouseIds = [a.id, b.id];
        expect(a).toMatchObject({ isActive: true, isDefault: false, revision: 1 });
        expect(b).toMatchObject({ isActive: true, isDefault: false, revision: 1 });
        const current = async (id: number) => {
          const row = (await getWarehouseById(id))!;
          return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
        };
        const audits = async () => (await tx.select({ n: count() }).from(activityLogs).where(eq(activityLogs.userId, admin.id)))[0].n;
        const packageCount = async () => (await tx.select({ n: count() }).from(packages).where(eq(packages.userId, member.id)))[0].n;
        const packageRow = async (id: number) => (await tx.select().from(packages).where(eq(packages.id, id)))[0];
        const assertRejectedNoWarehouseWrite = async (operation: () => Promise<unknown>, id = a.id, code = "BAD_REQUEST") => {
          const before = await current(id);
          const beforeAudits = await audits();
          await expect(operation()).rejects.toMatchObject({ code });
          expect(await current(id)).toEqual(before);
          expect(await audits()).toBe(beforeAudits);
        };
        const newPackage = (suffix: string, warehouseId?: number | null) => ({
          trackingNumber: `${namespace}_${suffix}`, productName: "V394 synthetic QA package", userId: member.id,
          status: "PENDING", ...(warehouseId === undefined ? {} : { warehouseId }),
        });
        const [legacy, untouchedLegacy] = await tx.insert(packages).values([
          newPackage("LEGACY_ASSIGN", null), newPackage("LEGACY_UNTOUCHED", null),
        ]).returning();
        const historicalPackages = await tx.select().from(packages).where(eq(packages.userId, member.id));
        a = await setDefaultWarehouse({ id: a.id, expectedRevision: a.revision }, actor);
        const recipientSnapshot = { name: "V394 synthetic QA recipient", phone: "QA_NOT_A_PHONE", address: "V394 QA fixture address" };
        const warehouseSnapshot = { id: a.id, code: a.code, name: a.name, recipient: a.recipient,
          phone: a.phone, postalCode: a.postalCode, address: a.address, isDefault: a.isDefault };
        const [order] = await tx.insert(mallOrders).values({
          orderNo: `${namespace}_ORDER`, userId: member.id, idempotencyKey: `${namespace}_KEY`, requestHash: "0".repeat(64),
          amount: "1.00", recipientSnapshot, invoiceSnapshot: { email: "v394-qa@example.invalid", taxId: "", invoiceTitle: "", type: "PERSONAL" },
        }).returning();
        const [historicalGroup] = await tx.insert(mallFulfillmentGroups).values({
          orderId: order.id, deliveryMode: "WAREHOUSE", warehouseId: a.id, saleMode: "IN_STOCK",
          warehouseSnapshot, recipientSnapshot, status: "COMPLETED", extraChargeStatus: "NOT_REQUIRED",
        }).returning();
        const aRevisionBeforeSwitch = a.revision;
        b = await setDefaultWarehouse({ id: b.id, expectedRevision: b.revision }, actor);
        a = await current(a.id);
        expect(a).toMatchObject({ isDefault: false, revision: aRevisionBeforeSwitch + 1 });
        expect(b).toMatchObject({ isDefault: true, isActive: true, revision: 2 });
        expect(await tx.select({ id: warehouses.id }).from(warehouses).where(eq(warehouses.isDefault, true))).toEqual([{ id: b.id }]);
        expect(await tx.select().from(packages).where(eq(packages.userId, member.id))).toEqual(historicalPackages);
        expect((await tx.select().from(mallFulfillmentGroups).where(eq(mallFulfillmentGroups.id, historicalGroup.id)))[0]).toEqual(historicalGroup);
        expect((await tx.select().from(mallOrders).where(eq(mallOrders.id, order.id)))[0]).toEqual(order);
        await assertRejectedNoWarehouseWrite(() => setDefaultWarehouse({ id: a.id, expectedRevision: aRevisionBeforeSwitch }, actor), a.id, "CONFLICT");
        await assertRejectedNoWarehouseWrite(() => saveWarehouse({ ...fields("A"), id: a.id, expectedRevision: aRevisionBeforeSwitch }, actor), a.id, "CONFLICT");
        await assertRejectedNoWarehouseWrite(() => setWarehouseActive({ id: a.id, isActive: false, expectedRevision: aRevisionBeforeSwitch }, actor), a.id, "CONFLICT");
        await assertRejectedNoWarehouseWrite(() => saveWarehouse(fields("A"), actor), a.id, "CONFLICT");
        await assertRejectedNoWarehouseWrite(() => saveWarehouse({ ...fields("B"), name: "Duplicate attempt must roll back", id: a.id, expectedRevision: a.revision }, actor), a.id, "CONFLICT");
        await assertRejectedNoWarehouseWrite(() => setWarehouseActive({ id: b.id, isActive: false, expectedRevision: b.revision }, actor), b.id);
        await assertRejectedNoWarehouseWrite(() => saveWarehouse({ ...fields("B"), id: b.id, expectedRevision: b.revision, isActive: false }, actor), b.id);

        // A is empty/nondefault and can deactivate. Disabled A is never selectable,
        // cannot become default or receive even an explicit legacy assignment.
        a = await setWarehouseActive({ id: a.id, isActive: false, expectedRevision: a.revision }, actor);
        expect((await getSelectableWarehouses()).some(row => row.id === a.id)).toBe(false);
        expect(await getWarehouseById(a.id)).toMatchObject({ isActive: false });
        await assertRejectedNoWarehouseWrite(() => setDefaultWarehouse({ id: a.id, expectedRevision: a.revision }, actor));
        await assertRejectedNoWarehouseWrite(() => assignLegacyPackageWarehouse({ packageId: legacy.id, warehouseId: a.id, expectedRevision: a.revision, reason: "V394 synthetic QA explicit target" }, actor));
        const beforeDisabledPrealerts = await packageCount();
        await expect(createPackagesWithWarehouse([newPackage("DISABLED_SINGLE", a.id)])).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(createPackagesWithWarehouse([newPackage("VALID_BEFORE_DISABLED", b.id), newPackage("DISABLED_BATCH", a.id)])).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(await packageCount()).toBe(beforeDisabledPrealerts);
        a = await setWarehouseActive({ id: a.id, isActive: true, expectedRevision: a.revision }, actor);
        expect(a.revision).toBe(5);
        expect((await getSelectableWarehouses()).filter(row => fixtureWarehouseIds.includes(row.id))).toHaveLength(2);
        const beforeReadAudits = await audits();
        await getSelectableWarehouses();
        expect(await audits()).toBe(beforeReadAudits);
        expect((await packageRow(legacy.id)).warehouseId).toBeNull();
        const fixtureWarehouses = (await tx.select().from(warehouses).where(inArray(warehouses.id, fixtureWarehouseIds)));
        expect(resolveExistingWarehouseSelection(untouchedLegacy, [fixtureWarehouses.find(row => row.id === b.id)!])).toBeNull();
        await expect(updatePackageAtWarehouse(legacy.id, undefined, { status: "RECEIVED" }, actor)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(updatePackageAtWarehouse(legacy.id, b.id, { status: "RECEIVED" }, actor)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(assignLegacyPackageWarehouse({ packageId: legacy.id, warehouseId: b.id, expectedRevision: 1, reason: "V394 synthetic QA stale target" }, actor)).rejects.toMatchObject({ code: "CONFLICT" });
        expect(await assignLegacyPackageWarehouse({ packageId: legacy.id, warehouseId: b.id, expectedRevision: b.revision, reason: "V394 synthetic QA explicit evidence" }, actor)).toEqual({ success: true, packageId: legacy.id, warehouseId: b.id });
        expect((await packageRow(untouchedLegacy.id)).warehouseId).toBeNull();
        await expect(assignLegacyPackageWarehouse({ packageId: legacy.id, warehouseId: a.id, expectedRevision: a.revision, reason: "V394 synthetic QA cannot reassign" }, actor)).rejects.toMatchObject({ code: "CONFLICT" });

        // Isolate every live-dependency guard rather than allowing one dependency
        // to mask a missing check for another. No mall checkout/payment is called.
        const [product] = await tx.insert(mallProducts).values({ name: `${namespace}_PRODUCT`, description: "V394 synthetic QA product; never published", warehouseId: a.id, isActive: true }).returning();
        await assertRejectedNoWarehouseWrite(() => setWarehouseActive({ id: a.id, isActive: false, expectedRevision: a.revision }, actor));
        await assertRejectedNoWarehouseWrite(() => saveWarehouse({ ...fields("A"), id: a.id, expectedRevision: a.revision, isActive: false }, actor));
        await tx.update(mallProducts).set({ isActive: false }).where(eq(mallProducts.id, product.id));
        const [sku] = await tx.insert(mallSkus).values({ productId: product.id, skuCode: `${namespace}_SKU`, combinationKey: "QA_ONLY", warehousePrice: "1.00", directPrice: "1.00", saleMode: "IN_STOCK", stockOnHand: 1 }).returning();
        await assertRejectedNoWarehouseWrite(() => setWarehouseActive({ id: a.id, isActive: false, expectedRevision: a.revision }, actor));
        await tx.update(mallSkus).set({ stockReserved: 1 }).where(eq(mallSkus.id, sku.id));
        await assertRejectedNoWarehouseWrite(() => setWarehouseActive({ id: a.id, isActive: false, expectedRevision: a.revision }, actor));
        await tx.update(mallSkus).set({ stockOnHand: 0, stockReserved: 0, preorderLimit: 1, preorderReserved: 1 }).where(eq(mallSkus.id, sku.id));
        await assertRejectedNoWarehouseWrite(() => setWarehouseActive({ id: a.id, isActive: false, expectedRevision: a.revision }, actor));
        await tx.update(mallSkus).set({ preorderReserved: 0 }).where(eq(mallSkus.id, sku.id));
        const [livePackage] = await tx.insert(packages).values(newPackage("LIVE_DEPENDENCY", a.id)).returning();
        await assertRejectedNoWarehouseWrite(() => setWarehouseActive({ id: a.id, isActive: false, expectedRevision: a.revision }, actor));
        await tx.update(packages).set({ status: "CANCELLED" }).where(eq(packages.id, livePackage.id));
        await tx.update(mallFulfillmentGroups).set({ status: "PENDING" }).where(eq(mallFulfillmentGroups.id, historicalGroup.id));
        await assertRejectedNoWarehouseWrite(() => setWarehouseActive({ id: a.id, isActive: false, expectedRevision: a.revision }, actor));
        await tx.update(mallFulfillmentGroups).set({ status: "COMPLETED" }).where(eq(mallFulfillmentGroups.id, historicalGroup.id));
        const newShipment = (suffix: string, warehouseId: number | null) => ({ shipmentNo: `${namespace}_${suffix}`, recipientName: "V394 synthetic QA recipient", phone: "QA_NOT_A_PHONE", shippingAddress: "V394 QA fixture address", idNumber: "QA_NOT_AN_ID", userId: member.id, warehouseId });
        const [liveShipment] = await tx.insert(shipments).values(newShipment("LIVE_SHIPMENT", a.id)).returning();
        await assertRejectedNoWarehouseWrite(() => setWarehouseActive({ id: a.id, isActive: false, expectedRevision: a.revision }, actor));
        await tx.update(shipments).set({ status: "DELIVERED" }).where(eq(shipments.id, liveShipment.id));
        a = await setWarehouseActive({ id: a.id, isActive: false, expectedRevision: a.revision }, actor);
        expect(a.isActive).toBe(false); // terminal history/zero stock do not block
        a = await setWarehouseActive({ id: a.id, isActive: true, expectedRevision: a.revision }, actor);

        // Single and batch actual prealert helper: ambiguous/invalid target fails
        // atomically; explicit active selections persist PENDING warehouse IDs.
        const beforeAmbiguous = await packageCount();
        await expect(createPackagesWithWarehouse([newPackage("AMBIGUOUS_SINGLE")])).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(await packageCount()).toBe(beforeAmbiguous);
        const [pa] = await createPackagesWithWarehouse([newPackage("PREALERT_A", a.id)]);
        const [pa2, pa3, pb] = await createPackagesWithWarehouse([newPackage("BATCH_A2", a.id), newPackage("BATCH_A3", a.id), newPackage("BATCH_B", b.id)]);
        expect((await packageRow(pa))).toMatchObject({ warehouseId: a.id, status: "PENDING" });
        expect((await packageRow(pb))).toMatchObject({ warehouseId: b.id, status: "PENDING" });
        const beforeInvalid = await packageCount();
        await expect(createPackagesWithWarehouse([newPackage("BATCH_VALID_FIRST", a.id), newPackage("BATCH_INVALID_SECOND", 2147483647)])).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(await packageCount()).toBe(beforeInvalid);
        await expect(updatePackageAtWarehouse(pa, b.id, { status: "RECEIVED" }, actor)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(updatePackagesAtWarehouse([pa, pb], a.id, { status: "RECEIVED" }, actor)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(updatePackagesAtWarehouse([pa, untouchedLegacy.id], a.id, { status: "RECEIVED" }, actor)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect((await packageRow(pa)).status).toBe("PENDING");
        expect((await packageRow(pb)).status).toBe("PENDING");
        expect((await packageRow(untouchedLegacy.id))).toMatchObject({ status: "PENDING", warehouseId: null });
        await updatePackageAtWarehouse(pa, a.id, { status: "RECEIVED", warehouseId: b.id }, actor);
        expect((await packageRow(pa))).toMatchObject({ warehouseId: a.id, status: "RECEIVED" });
        await updatePackagesAtWarehouse([pa2, pa3], a.id, { status: "RECEIVED", warehouseId: b.id }, actor);
        expect((await packageRow(pa2))).toMatchObject({ warehouseId: a.id, status: "RECEIVED" });
        expect((await packageRow(pa3))).toMatchObject({ warehouseId: a.id, status: "RECEIVED" });
        await updatePackageAtWarehouse(pb, b.id, { status: "RECEIVED" }, actor);
        await tx.update(packages).set({ status: "RECEIVED" }).where(eq(packages.id, untouchedLegacy.id));

        // Exercise transaction-time shipment locks against real PostgreSQL rows,
        // not a handwritten imitation or an external dispatch operation.
        expect(await tx.transaction(nested => lockShipmentWarehousePackages(nested, [pa, pa2], member.id, a.id, a.id))).toHaveLength(2);
        await expect(tx.transaction(nested => lockShipmentWarehousePackages(nested, [pa, pb], member.id, a.id, a.id))).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(tx.transaction(nested => lockShipmentWarehousePackages(nested, [pa, untouchedLegacy.id], member.id, a.id, a.id))).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(tx.transaction(nested => lockShipmentWarehousePackages(nested, [pa, pa], member.id, a.id, a.id))).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(tx.transaction(nested => lockShipmentWarehousePackages(nested, [pa], admin.id, a.id, a.id))).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(tx.transaction(nested => lockShipmentWarehousePackages(nested, [pa], member.id, b.id))).rejects.toMatchObject({ code: "CONFLICT" });
        expect(await tx.transaction(nested => lockShipmentWarehousePackages(nested, [untouchedLegacy.id], member.id, null))).toHaveLength(1);
        const [boundShipment, legacyShipment] = await tx.insert(shipments).values([newShipment("BOUND_SHIPMENT", a.id), newShipment("LEGACY_SHIPMENT", null)]).returning();
        await tx.update(packages).set({ shipmentId: boundShipment.id }).where(inArray(packages.id, [pa, pa2]));
        await expect(assertShipmentWarehouseBinding(boundShipment, a.id)).resolves.toBeUndefined();
        await expect(assertShipmentWarehouseBinding({ id: boundShipment.id, warehouseId: b.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await tx.update(packages).set({ shipmentId: boundShipment.id }).where(eq(packages.id, pb));
        await expect(assertShipmentWarehouseBinding(boundShipment)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await tx.update(packages).set({ shipmentId: null }).where(eq(packages.id, pb));
        await tx.update(packages).set({ shipmentId: boundShipment.id }).where(eq(packages.id, untouchedLegacy.id));
        await expect(assertShipmentWarehouseBinding(boundShipment)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await tx.update(packages).set({ shipmentId: legacyShipment.id }).where(eq(packages.id, untouchedLegacy.id));
        await expect(assertShipmentWarehouseBinding(legacyShipment)).resolves.toBeUndefined();
        await expect(assertShipmentWarehouseBinding(legacyShipment, b.id)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect((await packageRow(untouchedLegacy.id)).warehouseId).toBeNull();
        expect(nestedCommitted).toBeGreaterThan(0);
        expect(nestedRolledBack).toBeGreaterThan(0);
        completed = true;
        // Always roll back: even successful service commits are only savepoint
        // releases within this outer transaction. No reset/truncate/drop/schema.
        throw rollback;
      });
      throw new Error("Expected outer transaction rollback did not occur");
    } catch (error) {
      if (error !== rollback) throw error;
    } finally {
      seams.getDb.mockReset();
      seams.withTransaction.mockReset();
      if (fixtureWarehouseIds.length) {
        expect(await realDb.select({ n: count() }).from(warehouses).where(inArray(warehouses.id, fixtureWarehouseIds))).toEqual([{ n: 0 }]);
      }
      if (fixtureUserIds.length) {
        for (const table of [packages, shipments, mallOrders, activityLogs]) {
          expect(await realDb.select({ n: count() }).from(table).where(inArray(table.userId, fixtureUserIds))).toEqual([{ n: 0 }]);
        }
        expect(await realDb.select({ n: count() }).from(users).where(inArray(users.id, fixtureUserIds))).toEqual([{ n: 0 }]);
      }
      expect(await realDb.select().from(warehouses).orderBy(warehouses.id)).toEqual(baselineWarehouses);
    }
    expect(completed).toBe(true);
  }, 90000);
});
