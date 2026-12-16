import { requireWarehouseActor } from "./adminPermissionMatrix";
import { withWarehouseIcons, saveWarehouseIcon, verifyWarehouseIconReceipt } from "./warehouseIcons";
import { isShippablePackageStatus, normalizePackageStatusWrite } from "../../shared/packageStatus";
import { TRPCError } from "@trpc/server";
import { and, asc, count, eq, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import {
  activityLogs, mallFulfillmentGroups, mallProducts, mallSkus, packages, shipments,
  warehouses, type InsertPackage, type Package, type Warehouse,
} from "../../drizzle/schema";
import {
  assertRevision, assertSameWarehouse, assertWarehouseCanDeactivate, publicWarehouse,
  warehouseInputs, type PublicWarehouse, type WarehouseDTO, type WarehouseInputs,
} from "../../shared/warehouse";
import { getDb, withTransaction } from "../db";
import { assertLockedPackageSource, assertSourcePackagePatch, assertOrdinaryAdminPackagePatch, hasPackageSource, lockPackageSourceParents } from "./packageSourceSafety";
import { recordMallWarehouseScan } from "./mallProcurementProgress";
import { sortedSkus } from "./mallCore";
import { assertClaimedIntakePackage, assertWarehouseIntakeActor, replaceWarehouseIntakeBoxes, warehouseShelfLocationSchema, warehouseTrackingSchema, type WarehouseIntakeBox } from "./warehouseIntake";

export type WarehouseDb = Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select" | "insert" | "update" | "execute">;
export interface WarehouseActor { id: number; email?: string | null }
const selectionMessage = "請先選擇實際作業倉庫，再重新操作";
const legacyMessage = "此包裹尚未確認倉庫，請由管理員先確認並指派倉庫";

async function database(): Promise<WarehouseDb> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "倉庫資料暫時無法讀取，請稍後重試" });
  return db;
}
function badRequest(error: unknown): never {
  if (error instanceof TRPCError) throw error;
  throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "倉庫資料無效" });
}
function checkRevision(row: Warehouse, expected: number) {
  try { assertRevision(row.revision, expected); }
  catch { throw new TRPCError({ code: "CONFLICT", message: "資料已更新，請重新讀取後再操作" }); }
}
function dto(row: Warehouse & { iconUrl?: string | null }): WarehouseDTO {
  return { ...publicWarehouse(row), isActive: row.isActive, revision: row.revision, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
/** Shared by warehouse creation/default/activation and ambiguous legacy operations. */
export async function lockWarehouseConfiguration(tx: WarehouseDb): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('v394:warehouses'))`);
}
async function audit(tx: WarehouseDb, actor: WarehouseActor, action: string, targetId: number, details: Record<string, unknown>) {
  await tx.insert(activityLogs).values({ action, targetId: String(targetId), userId: actor.id, userEmail: actor.email ?? "", details: JSON.stringify(details) });
}
export async function getSelectableWarehouses(db?: WarehouseDb): Promise<PublicWarehouse[]> {
  const source = db ?? await database();
  const rows = await source.select().from(warehouses).where(eq(warehouses.isActive, true)).orderBy(asc(warehouses.code));
  return (await withWarehouseIcons(source, rows)).map(publicWarehouse);
}
/** Historical lookup is read-only and deliberately includes inactive warehouses. */
export async function getWarehouseById(id: number, db?: WarehouseDb): Promise<(Warehouse & { iconUrl?: string | null }) | null> {
  const source = db ?? await database();
  const rows = await source.select().from(warehouses).where(eq(warehouses.id, id)).limit(1);
  return (await withWarehouseIcons(source, rows))[0] ?? null;
}
export async function lockActiveWarehouse(tx: WarehouseDb, id: number): Promise<Warehouse> {
  const [row] = await tx.select().from(warehouses).where(eq(warehouses.id, id)).for("update");
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "找不到指定倉庫，請重新選擇" });
  if (!row.isActive) throw new TRPCError({ code: "BAD_REQUEST", message: "此倉庫已停用，請重新選擇" });
  return row;
}
async function lockWarehouse(tx: WarehouseDb, id: number): Promise<Warehouse> {
  const [row] = await tx.select().from(warehouses).where(eq(warehouses.id, id)).for("update");
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "倉庫不存在" });
  return row;
}
export async function listAdminWarehouses(): Promise<WarehouseDTO[]> {
  const source = await database();
  return (await withWarehouseIcons(source, await source.select().from(warehouses).orderBy(asc(warehouses.code)))).map(dto);
}
async function assertCanDeactivate(tx: WarehouseDb, row: Warehouse) {
  const [products] = await tx.select({ count: count() }).from(mallProducts).where(and(eq(mallProducts.warehouseId, row.id), eq(mallProducts.isActive, true)));
  const [groups] = await tx.select({ count: count() }).from(mallFulfillmentGroups).where(and(eq(mallFulfillmentGroups.warehouseId, row.id), notInArray(mallFulfillmentGroups.status, ["COMPLETED", "CANCELLED"])));
  const [openPackages] = await tx.select({ count: count() }).from(packages).where(and(eq(packages.warehouseId, row.id), notInArray(packages.status, ["DELIVERED", "CANCELLED"]), sql`NOT EXISTS (SELECT 1 FROM ${shipments} WHERE ${shipments.id} = ${packages.shipmentId} AND ${shipments.status} = 'DELIVERED')`));
  const [openShipments] = await tx.select({ count: count() }).from(shipments).where(and(eq(shipments.warehouseId, row.id), notInArray(shipments.status, ["DELIVERED", "CANCELLED", "RETURNED"])));
  const [stock] = await tx.select({ count: count() }).from(mallSkus).innerJoin(mallProducts, eq(mallProducts.id, mallSkus.productId)).where(and(eq(mallProducts.warehouseId, row.id), or(sql`${mallSkus.stockOnHand} > 0`, sql`${mallSkus.stockReserved} > 0`, sql`${mallSkus.preorderReserved} > 0`)));
  try { assertWarehouseCanDeactivate({ isDefault: row.isDefault, activeProducts: products.count, openOrders: groups.count, openPackages: openPackages.count, openShipments: openShipments.count }); }
  catch (error) { badRequest(error); }
  if (stock.count > 0) throw new TRPCError({ code: "BAD_REQUEST", message: "倉庫仍有商品庫存或預留數量，請先完成庫存處理" });
}
export async function saveWarehouse(input: WarehouseInputs["save"], actor: WarehouseActor): Promise<WarehouseDTO> {
  const parsed = warehouseInputs.save.parse(input);
  try {
    return await withTransaction(async (rawTx) => {
      const tx: WarehouseDb = rawTx;
      await lockWarehouseConfiguration(tx);
      const { id, expectedRevision, iconUrl, iconUploadToken, ...fields } = parsed;
      // Recheck persistent management authority inside the same transaction as the icon mutation.
      if (iconUrl !== undefined) await requireWarehouseActor(tx, actor.id);
      if (id === undefined) {
        if (iconUrl) verifyWarehouseIconReceipt(actor.id, iconUrl, iconUploadToken);
        const [row] = await tx.insert(warehouses).values({ ...fields, isDefault: false }).returning();
        if (iconUrl !== undefined) await saveWarehouseIcon(tx, row.id, iconUrl);
        await audit(tx, actor, "CREATE_WAREHOUSE", row.id, { code: row.code, revision: row.revision, ...(iconUrl !== undefined ? { iconChanged: !!iconUrl, iconRemoved: iconUrl === null, iconUrl } : {}) });
        return dto({ ...row, ...(iconUrl !== undefined ? { iconUrl } : {}) });
      }
      const before = await lockWarehouse(tx, id);
      checkRevision(before, expectedRevision!);
      const [beforeWithIcon] = await withWarehouseIcons(tx, [before]);
      if (iconUrl && iconUrl !== beforeWithIcon.iconUrl) verifyWarehouseIconReceipt(actor.id, iconUrl, iconUploadToken);
      if (before.isActive && !fields.isActive) await assertCanDeactivate(tx, before);
      const [row] = await tx.update(warehouses).set({ ...fields, revision: before.revision + 1, updatedAt: new Date() }).where(eq(warehouses.id, id)).returning();
      if (iconUrl !== undefined) await saveWarehouseIcon(tx, id, iconUrl);
      await audit(tx, actor, "UPDATE_WAREHOUSE", id, { code: row.code, previousRevision: before.revision, revision: row.revision, isActive: row.isActive, ...(iconUrl !== undefined ? { iconChanged: iconUrl !== beforeWithIcon.iconUrl, iconRemoved: iconUrl === null, previousIconUrl: beforeWithIcon.iconUrl ?? null, iconUrl } : {}) });
      return dto({ ...row, ...(iconUrl !== undefined ? { iconUrl } : beforeWithIcon.iconUrl !== undefined ? { iconUrl: beforeWithIcon.iconUrl } : {}) });
    });
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } }).code ?? (error as { cause?: { code?: string } }).cause?.code;
    if (code === "23505") throw new TRPCError({ code: "CONFLICT", message: "倉庫代碼已存在，請使用其他代碼" });
    throw error;
  }
}
export async function setWarehouseActive(input: WarehouseInputs["setActive"], actor: WarehouseActor): Promise<WarehouseDTO> {
  return withTransaction(async (rawTx) => {
    const tx: WarehouseDb = rawTx;
    await lockWarehouseConfiguration(tx);
    const before = await lockWarehouse(tx, input.id);
    checkRevision(before, input.expectedRevision);
    if (before.isActive && !input.isActive) await assertCanDeactivate(tx, before);
    if (before.isActive === input.isActive) return dto(before);
    const [row] = await tx.update(warehouses).set({ isActive: input.isActive, revision: before.revision + 1, updatedAt: new Date() }).where(eq(warehouses.id, input.id)).returning();
    await audit(tx, actor, "SET_WAREHOUSE_ACTIVE", input.id, { isActive: input.isActive, revision: row.revision });
    return dto(row);
  });
}
export async function setDefaultWarehouse(input: WarehouseInputs["setDefault"], actor: WarehouseActor): Promise<WarehouseDTO> {
  return withTransaction(async (rawTx) => {
    const tx: WarehouseDb = rawTx;
    await lockWarehouseConfiguration(tx);
    const before = await lockActiveWarehouse(tx, input.id);
    checkRevision(before, input.expectedRevision);
    if (before.isDefault) return dto(before);
    // Clear first to honour the partial unique index, then set in the same transaction.
    await tx.update(warehouses).set({ isDefault: false, revision: sql`${warehouses.revision} + 1`, updatedAt: new Date() }).where(eq(warehouses.isDefault, true));
    const [row] = await tx.update(warehouses).set({ isDefault: true, revision: before.revision + 1, updatedAt: new Date() }).where(eq(warehouses.id, input.id)).returning();
    await audit(tx, actor, "SET_DEFAULT_WAREHOUSE", input.id, { revision: row.revision });
    return dto(row);
  });
}
export async function assignLegacyPackageWarehouse(input: WarehouseInputs["assignLegacyPackage"], actor: WarehouseActor) {
  return withTransaction(async (rawTx) => {
    const tx: WarehouseDb = rawTx;
    await lockWarehouseConfiguration(tx);
    const target = await lockActiveWarehouse(tx, input.warehouseId);
    checkRevision(target, input.expectedRevision);
    const [pkg] = await tx.select().from(packages).where(eq(packages.id, input.packageId)).for("update");
    if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
    if (pkg.warehouseId !== null) throw new TRPCError({ code: "CONFLICT", message: "包裹已有倉庫，不能重新指派" });
    if (pkg.shipmentId || ["SHIPPED", "IN_SHIPMENT", "DELIVERED", "CANCELLED", "LOST"].includes(pkg.status) || hasPackageSource(pkg)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "此包裹已有履約關聯或無法作業，不可指派倉庫" });
    }
    await tx.update(packages).set({ warehouseId: target.id, updatedAt: new Date() }).where(and(eq(packages.id, pkg.id), isNull(packages.warehouseId)));
    await audit(tx, actor, "ASSIGN_LEGACY_PACKAGE_WAREHOUSE", pkg.id, { warehouseId: target.id, warehouseRevision: target.revision, reason: input.reason.trim() });
    return { success: true as const, packageId: pkg.id, warehouseId: target.id };
  });
}
/** New operation only: one active warehouse auto-selects; zero configured warehouses stays legacy. Never choose a default among multiple warehouses. */
export function resolveNewWarehouseSelection(rows: readonly Pick<Warehouse, "id" | "isActive">[], requested?: number): number | null {
  const active = rows.filter(row => row.isActive);
  if (requested !== undefined) {
    if (!active.some(row => row.id === requested)) throw new TRPCError({ code: "BAD_REQUEST", message: "指定倉庫不存在或已停用，請重新選擇" });
    return requested;
  }
  if (active.length === 1) return active[0].id;
  if (rows.length === 0) return null;
  throw new TRPCError({ code: "BAD_REQUEST", message: active.length ? selectionMessage : "目前沒有可用倉庫，請聯絡客服" });
}
export function resolveExistingWarehouseSelection(pkg: Pick<Package, "warehouseId">, rows: readonly Pick<Warehouse, "id" | "isActive">[], requested?: number): number | null {
  if (pkg.warehouseId == null) {
    if (requested !== undefined || rows.filter(row => row.isActive).length > 1) throw new TRPCError({ code: "BAD_REQUEST", message: legacyMessage });
    if (rows.length && !rows.some(row => row.isActive)) throw new TRPCError({ code: "BAD_REQUEST", message: "目前沒有可用倉庫，請聯絡客服" });
    return null; // Explicitly not the new default, including a single newly configured warehouse.
  }
  const selected = resolveNewWarehouseSelection(rows, requested);
  if (selected !== pkg.warehouseId) throw new TRPCError({ code: "BAD_REQUEST", message: "包裹所屬倉庫與實際作業倉庫不同，請確認後重試" });
  return selected;
}
export function sameShipmentWarehouse(rows: readonly Pick<Package, "warehouseId">[], requested?: number): number | null {
  let id: number | null;
  try { id = assertSameWarehouse(rows.map(row => row.warehouseId)); } catch (error) { badRequest(error); }
  if (requested !== undefined && requested !== id!) throw new TRPCError({ code: "BAD_REQUEST", message: "選擇的倉庫與包裹不一致，請重新選擇同倉包裹" });
  return id!;
}
export async function createPackagesWithWarehouse(rows: Array<InsertPackage & { warehouseId?: number | null }>, operation?: {actorId:number;kind:import('./operationReceipts').ReceiptKind;key:string;hash:string;replayed?:boolean}): Promise<number[]> {
  return withTransaction(async (rawTx) => {
    const tx: WarehouseDb = rawTx;
    const receipt=await import('./operationReceipts');
    if(operation){const previous=await receipt.lockOperationReceipt(rawTx,operation.actorId,operation.kind,operation.key,operation.hash);if(previous){operation.replayed=true;return previous;}}
    await lockWarehouseConfiguration(tx);
    const warehouseRows = await tx.select().from(warehouses).orderBy(asc(warehouses.id));
    const resolved = rows.map(row => ({ ...normalizePackageStatusWrite(row), warehouseId: resolveNewWarehouseSelection(warehouseRows, row.warehouseId ?? undefined) }));
    for (const id of Array.from(new Set(resolved.map(row => row.warehouseId)))) if (id !== null) await lockActiveWarehouse(tx, id);
    const inserted = await tx.insert(packages).values(resolved).returning({ id: packages.id });
    const ids=inserted.map(row=>row.id);
    if(operation)await receipt.saveOperationReceipt(rawTx,operation.actorId,operation.kind,operation.key,operation.hash,ids);
    return ids;
  });
}
/** Unreported intake stays unclaimed; tracking/boxes/evidence/audit commit together. */
export async function createUnclaimedPackageAtWarehouse(data: InsertPackage & { warehouseId?: number | null }, actor: WarehouseActor, boxes?: WarehouseIntakeBox[]): Promise<number> {
  const trackingNumber = warehouseTrackingSchema.parse(data.trackingNumber);
  const shelfLocation = data.shelfLocation == null ? null : warehouseShelfLocationSchema.parse(data.shelfLocation);
  try {
    return await withTransaction(async rawTx => {
      const tx: WarehouseDb = rawTx;
      await assertWarehouseIntakeActor(rawTx, actor.id, false);
      await lockWarehouseConfiguration(tx);
      const warehouseRows = await tx.select().from(warehouses).orderBy(asc(warehouses.id));
      const warehouseId = resolveNewWarehouseSelection(warehouseRows, data.warehouseId ?? undefined);
      await assertWarehouseIntakeActor(rawTx, actor.id, false, warehouseId);
      if (warehouseId !== null) await lockActiveWarehouse(tx, warehouseId);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`warehouse:intake:${trackingNumber}`}))`);
      const [existing] = await tx.select({ id: packages.id }).from(packages).where(eq(packages.trackingNumber, trackingNumber)).limit(1);
      if (existing) throw new TRPCError({ code: "CONFLICT", message: "此物流單號已存在，請重新查找，不可重複建立入庫" });
      const [row] = await tx.insert(packages).values({ ...data, trackingNumber, warehouseId, shelfLocation, status: "UNCLAIMED", userId: 0, billingCategory: null, arrivedBoxesJson: null }).returning({ id: packages.id });
      if (boxes !== undefined) await replaceWarehouseIntakeBoxes(rawTx, row.id, boxes, true);
      await audit(tx, actor, "CREATE_AND_SCAN_IN", row.id, { trackingNumber, warehouseId, shelfLocation, assignedUserId: null, note: "未預報包裹，等待會員認領與計價審核" });
      return row.id;
    });
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } }).code ?? (error as { cause?: { code?: string } }).cause?.code;
    if (code === "23505") throw new TRPCError({ code: "CONFLICT", message: "此物流單號已存在，請重新查找，不可重複建立入庫" });
    throw error;
  }
}
/** Warehouse binding plus receive update is atomic; callbacks must use tx, not global getDb helpers. */
export async function updatePackageAtWarehouse(id: number, requested: number | undefined, data: Partial<InsertPackage>, actor?: WarehouseActor, validate?: (pkg: Package) => void, afterUpdate?: (tx: any, pkg: Package) => Promise<void>): Promise<{ pkg: Package; warehouseId: number | null }> {
  data = normalizePackageStatusWrite(data);
  return withTransaction(async (rawTx) => {
    const tx: WarehouseDb = rawTx;
    const discovered = await tx.select().from(packages).where(eq(packages.id, id)).limit(1);
    const source = await lockPackageSourceParents(rawTx, discovered);
    const progressItems = Array.from(source.items.values()).filter(item => item.progressStatus != null);
    if (data.status === "RECEIVED" && progressItems.length) await sortedSkus(rawTx, progressItems.map(item => item.skuId));
    await lockWarehouseConfiguration(tx);
    const warehouseRows = await tx.select().from(warehouses).orderBy(asc(warehouses.id));
    // Lock warehouse before package, same order as deactivation/legacy assignment.
    const selected = requested ?? (warehouseRows.filter(row => row.isActive).length === 1 ? warehouseRows.find(row => row.isActive)!.id : undefined);
    if (selected !== undefined) await lockActiveWarehouse(tx, selected);
    const [pkg] = await tx.select().from(packages).where(eq(packages.id, id)).for("update");
    if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
    assertLockedPackageSource(source, pkg);
    assertSourcePackagePatch(pkg, data);
    const warehouseId = resolveExistingWarehouseSelection(pkg, warehouseRows, requested);
    if (pkg.shipmentId || ["SHIPPED", "IN_SHIPMENT", "DELIVERED", "CANCELLED", "LOST"].includes(pkg.status)) throw new TRPCError({ code: "BAD_REQUEST", message: "包裹已有集運關聯或無法入庫" });
    if (data.status === "RECEIVED") assertClaimedIntakePackage(pkg);
    // Dedicated measurement callbacks apply their own locked claim evidence rules.
    if (!validate) assertOrdinaryAdminPackagePatch(pkg, data);
    validate?.(pkg);
    const { warehouseId: ignoredWarehouseId, ...safeData } = data;
    if (source.items.get(pkg.sourceOrderItemId ?? -1)?.progressStatus != null && safeData.status !== undefined && safeData.status !== pkg.status && safeData.status !== "RECEIVED") throw new TRPCError({ code: "BAD_REQUEST", message: "商城來源包裹不得任意跳轉狀態，請使用實際掃碼入庫流程" });
    if (safeData.status === "RECEIVED") await recordMallWarehouseScan(rawTx, source, pkg, actor?.id, warehouseId, validate !== undefined);
    await tx.update(packages).set({ ...safeData, updatedAt: new Date() }).where(eq(packages.id, id));
    if (afterUpdate) await afterUpdate(rawTx, pkg);
    if (actor) await audit(tx, actor, "RECEIVE_PACKAGE_WAREHOUSE", id, { warehouseId, previousStatus: pkg.status, shelfLocation: safeData.shelfLocation ?? pkg.shelfLocation ?? null });
    return { pkg, warehouseId };
  });
}
/** Transaction-time revalidation prevents stale selection, ownership and cross-warehouse races. */
export async function lockShipmentWarehousePackages(tx: WarehouseDb, ids: number[], userId: number, expectedWarehouseId: number | null, requested?: number): Promise<Package[]> {
  if (new Set(ids).size !== ids.length) throw new TRPCError({ code: "BAD_REQUEST", message: "包裹不可重複選擇" });
  const discovered = await tx.select().from(packages).where(inArray(packages.id, ids));
  const source = await lockPackageSourceParents(tx, discovered);
  if (expectedWarehouseId !== null) await lockActiveWarehouse(tx, expectedWarehouseId);
  const rows = await tx.select().from(packages).where(inArray(packages.id, ids)).orderBy(asc(packages.id)).for("update");
  if (rows.length !== ids.length || rows.some(row => row.userId !== userId || !isShippablePackageStatus(row))) throw new TRPCError({ code: "CONFLICT", message: "部分包裹已更新或無法集運，請重新選擇" });
  for (const pkg of rows) assertLockedPackageSource(source, pkg);
  if (sameShipmentWarehouse(rows, requested) !== expectedWarehouseId) throw new TRPCError({ code: "CONFLICT", message: "包裹倉庫已更新，請重新選擇" });
  return rows;
}
/** Adds missing IDs to old explicit projections without changing their pricing/photo payload. */
export async function enrichPackageWarehouseIds<T extends { id: number }>(rows: T[]): Promise<Array<T & { warehouseId: number | null }>> {
  if (!rows.length) return [];
  const bindings = await (await database()).select({ id: packages.id, warehouseId: packages.warehouseId }).from(packages).where(inArray(packages.id, rows.map(row => row.id)));
  const byId = new Map(bindings.map(row => [row.id, row.warehouseId]));
  return rows.map(row => ({ ...row, warehouseId: byId.get(row.id) ?? null }));
}

export async function updatePackagesAtWarehouse(ids: number[], requested: number | undefined, data: Partial<InsertPackage>, actor: WarehouseActor): Promise<void> {
  data = normalizePackageStatusWrite(data);
  await withTransaction(async (rawTx) => {
    const tx: WarehouseDb = rawTx;
    const discovered = await tx.select().from(packages).where(inArray(packages.id, ids));
    const source = await lockPackageSourceParents(rawTx, discovered);
    const progressItems = Array.from(source.items.values()).filter(item => item.progressStatus != null);
    if (data.status === "RECEIVED" && progressItems.length) await sortedSkus(rawTx, progressItems.map(item => item.skuId));
    await lockWarehouseConfiguration(tx);
    const warehouseRows = await tx.select().from(warehouses).orderBy(asc(warehouses.id));
    const selected = requested ?? (warehouseRows.filter(row => row.isActive).length === 1 ? warehouseRows.find(row => row.isActive)!.id : undefined);
    if (selected !== undefined) await lockActiveWarehouse(tx, selected);
    const rows = await tx.select().from(packages).where(inArray(packages.id, ids)).orderBy(asc(packages.id)).for("update");
    if (new Set(ids).size !== ids.length || rows.length !== ids.length) throw new TRPCError({ code: "BAD_REQUEST", message: "包裹選取已更新，請重新選擇" });
    for (const pkg of rows) {
      assertLockedPackageSource(source, pkg);
      assertSourcePackagePatch(pkg, data);
      resolveExistingWarehouseSelection(pkg, warehouseRows, requested);
      if (pkg.shipmentId || ["SHIPPED", "IN_SHIPMENT", "DELIVERED", "CANCELLED", "LOST"].includes(pkg.status)) throw new TRPCError({ code: "BAD_REQUEST", message: "部分包裹已有集運關聯或無法入庫" });
      if (data.status === "RECEIVED") assertClaimedIntakePackage(pkg);
      assertOrdinaryAdminPackagePatch(pkg, data);
    }
    const { warehouseId: ignoredWarehouseId, ...safeData } = data;
    if (rows.some(pkg => source.items.get(pkg.sourceOrderItemId ?? -1)?.progressStatus != null && safeData.status !== undefined && safeData.status !== pkg.status && safeData.status !== "RECEIVED")) throw new TRPCError({ code: "BAD_REQUEST", message: "商城來源包裹不得批次任意跳轉狀態" });
    if (safeData.status === "RECEIVED") for (const pkg of rows) await recordMallWarehouseScan(rawTx, source, pkg, actor.id, pkg.warehouseId, false);
    await tx.update(packages).set({ ...safeData, updatedAt: new Date() }).where(inArray(packages.id, ids));
    await audit(tx, actor, "BATCH_RECEIVE_PACKAGE_WAREHOUSE", ids[0], { ids, packageWarehouses: rows.map(row => ({ packageId: row.id, warehouseId: row.warehouseId })), status: data.status });
  });
}

/** Guard existing shipments before dispatch; historical all-null shipments remain all-null. */
export async function assertShipmentWarehouseBinding(shipment: { id: number; warehouseId: number | null }, requested?: number): Promise<void> {
  const rows = await (await database()).select({ warehouseId: packages.warehouseId }).from(packages).where(eq(packages.shipmentId, shipment.id));
  if (!rows.length) throw new TRPCError({ code: "BAD_REQUEST", message: "集運單缺少包裹資料，請確認後再出貨" });
  if (sameShipmentWarehouse(rows, requested) !== shipment.warehouseId) throw new TRPCError({ code: "BAD_REQUEST", message: "集運單與包裹倉庫資料不一致，請由管理員確認" });
  if (shipment.warehouseId !== null) {
    const warehouse = await getWarehouseById(shipment.warehouseId);
    if (!warehouse?.isActive) throw new TRPCError({ code: "BAD_REQUEST", message: "集運單倉庫已停用，請聯絡客服" });
  }
}

export async function enrichShipmentWarehouseIds<T extends { id: number }>(rows: T[]): Promise<Array<T & { warehouseId: number | null }>> {
  if (!rows.length) return [];
  const bindings = await (await database()).select({ id: shipments.id, warehouseId: shipments.warehouseId }).from(shipments).where(inArray(shipments.id, rows.map(row => row.id)));
  const byId = new Map(bindings.map(row => [row.id, row.warehouseId]));
  return rows.map(row => ({ ...row, warehouseId: byId.get(row.id) ?? null }));
}
