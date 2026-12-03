import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { and, asc, eq } from 'drizzle-orm';
import { packageBoxes, packages, activityLogs, type Package } from '../../drizzle/schema';
import { getPackageById } from '../db';
import { updatePackageAtWarehouse, type WarehouseActor } from './warehouses';
import { assertClaimedIntakePackage, assertWarehouseIntakeActor } from './warehouseIntake';
import { persistentActor } from './adminPermissionMatrix';

const positiveMeasurement = z.number().positive().nullable().optional();
const fields = {
  boxNumber: z.number().int().positive(),
  length: positiveMeasurement, width: positiveMeasurement, height: positiveMeasurement,
  weight: positiveMeasurement, type: z.string().trim().min(1).max(32).optional(),
  remark: z.string().optional(),
};
export const boxMeasurementCreateInput = z.object({
  packageId: z.number().int().positive(), ...fields,
  boxNumber: fields.boxNumber.optional(), warehouseImages: z.array(z.string()).optional(),
  quantity: z.number().int().min(1).max(200).default(1),
  expectedRevision: z.number().int().min(0).max(2147483647).optional(),
});
export const boxMeasurementUpdateInput = z.object({
  id: z.number().int().positive(), packageId: z.number().int().positive(), ...fields,
  boxNumber: fields.boxNumber.optional(),
});
export const boxMeasurementDeleteInput = z.object({ id: z.number().int().positive(), packageId: z.number().int().positive() });

/** Measurement evidence is not approval, receiving, assignment or pricing. */
export function assertBoxMeasurementsEditable(pkg: Pick<Package, 'userId' | 'status' | 'claimReviewStatus' | 'shipmentId'>): void {
  if (pkg.shipmentId != null || !['PENDING', 'PENDING_INFO', 'PENDING_REVIEW', 'RECEIVED', 'ARRIVED', 'RETURNED'].includes(pkg.status)) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: '包裹已有集運關聯或目前無法修改分箱證據' });
  }
  if (pkg.userId <= 0) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: '包裹尚未認領，請使用待會員認領工作池' });
  if (!['PENDING_INFO', 'PENDING_REVIEW'].includes(pkg.status)) assertClaimedIntakePackage(pkg);
}
export function boxMeasurementsPending(pkg: Pick<Package, 'status' | 'claimReviewStatus' | 'billingCategory'>): boolean {
  return ['PENDING_INFO', 'PENDING_REVIEW'].includes(pkg.status) ||
    ['pending_info', 'pending_review', 'rejected'].includes(pkg.claimReviewStatus ?? '') || !pkg.billingCategory;
}
export function assertBoxBelongsToPackage(box: { packageId: number } | undefined, packageId: number): void {
  if (!box || box.packageId !== packageId) throw new TRPCError({ code: 'CONFLICT', message: '分箱不屬於本包裹，請重新讀取' });
}
export function boxMeasurementCbm(row: { length?: number | null; width?: number | null; height?: number | null }): number | null {
  const dims = [row.length, row.width, row.height];
  if (dims.some(v => v != null) && !dims.every(v => v != null && Number.isFinite(v) && v > 0)) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: '長寬高須一起填寫或全部留白' });
  }
  if (!dims.every(v => v != null)) return null;
  const cbm = Number(((row.length! * row.width! * row.height!) / 1_000_000).toFixed(6));
  if (!Number.isFinite(cbm)) throw new TRPCError({ code: 'BAD_REQUEST', message: '分箱材積超出可量測範圍' });
  return cbm;
}

/** All CRUD entry points use source parents -> configuration -> active warehouse -> package -> boxes.
 * An empty warehouse patch retains its lifecycle/source guards; omitting actor avoids its receive audit.
 * The only audit here is a box evidence event in the same transaction as the revision and snapshot.
 */
async function mutate<T>(packageId: number, actor: WarehouseActor, work: (tx: any, pkg: Package) => Promise<T>, action: string, expectedRevision?: number): Promise<T> {
  const routing = await getPackageById(packageId);
  if (!routing) throw new TRPCError({ code: 'NOT_FOUND', message: '包裹不存在' });
  let result!: T;
  await updatePackageAtWarehouse(packageId, routing.warehouseId ?? undefined, {}, undefined, pkg => {
    if (pkg.warehouseId !== routing.warehouseId) throw new TRPCError({ code: 'CONFLICT', message: '包裹倉庫已更新，請重新讀取' });
    assertBoxMeasurementsEditable(pkg);
    if (!Number.isSafeInteger(pkg.claimInfoRevision) || pkg.claimInfoRevision < 0 || pkg.claimInfoRevision >= 2147483647) {
      throw new TRPCError({ code: 'CONFLICT', message: '包裹資料已更新，請聯絡客服確認' });
    }
    // This callback sees the locked package, not the earlier routing/summary read.
    if (expectedRevision !== undefined && expectedRevision !== pkg.claimInfoRevision) {
      throw new TRPCError({ code: 'CONFLICT', message: '包裹資料已更新，請重新讀取後再新增分箱' });
    }
  }, async (tx, pkg) => {
    await assertWarehouseIntakeActor(tx, actor.id, false);
    const a = await persistentActor(tx, actor.id);
    if (!a.full && (pkg.warehouseId == null || !a.permissions.includes(`warehouse_scope:${pkg.warehouseId}`))) {
      throw new TRPCError({ code: 'FORBIDDEN', message: '無本倉作業權限' });
    }
    result = await work(tx, pkg);
    // Legacy pending boxes must not retain a billable default after evidence editing.
    if (boxMeasurementsPending(pkg)) await tx.update(packageBoxes).set({ type: 'pending_review' }).where(eq(packageBoxes.packageId, packageId));
    const rows = await tx.select().from(packageBoxes).where(eq(packageBoxes.packageId, packageId)).orderBy(asc(packageBoxes.boxNumber)).for('update');
    if (rows.length > 200 || new Set(rows.map((b: any) => b.boxNumber)).size !== rows.length) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: '分箱數量或箱號重複' });
    }
    for (const box of rows) {
      boxMeasurementCbm(box);
      if (!Number.isSafeInteger(box.boxNumber) || box.boxNumber <= 0 || (box.weight != null && (!Number.isFinite(box.weight) || box.weight <= 0))) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '分箱箱號與重量須為正數' });
      }
    }
    const arrivedBoxesJson = rows.map((b: any) => ({ boxNumber: b.boxNumber, length: b.length, width: b.width, height: b.height, weight: b.weight, cbm: b.cbm, type: b.type }));
    const at = new Date(Math.max(Date.now(), pkg.updatedAt.getTime() + 1));
    const revision = pkg.claimInfoRevision + 1;
    const [updated] = await tx.update(packages).set({ arrivedBoxesJson, claimInfoRevision: revision, updatedAt: at })
      .where(and(eq(packages.id, packageId), eq(packages.claimInfoRevision, pkg.claimInfoRevision))).returning({ id: packages.id });
    if (!updated) throw new TRPCError({ code: 'CONFLICT', message: '包裹資料已更新，請重新讀取' });
    await tx.insert(activityLogs).values({ action, targetId: String(packageId), userId: actor.id, userEmail: actor.email ?? '', createdAt: at,
      details: JSON.stringify({ boxes: rows.length, warehouseId: pkg.warehouseId, fromStatus: pkg.status, toStatus: pkg.status,
        previousRevision: pkg.claimInfoRevision, revision, evidenceOnly: true }) });
  });
  return result;
}

export async function createBoxMeasurements(raw: z.input<typeof boxMeasurementCreateInput>, actor: WarehouseActor): Promise<{ id: number; ids: number[]; count: number; claimInfoRevision: number }> {
  const input = boxMeasurementCreateInput.parse(raw);
  return mutate(input.packageId, actor, async (tx, pkg) => {
    const { warehouseImages, boxNumber: requestedBoxNumber, quantity, expectedRevision, ...data } = input;
    // Parent package is already locked; reserve and validate the entire range before inserting any box.
    const existing = await tx.select({ boxNumber: packageBoxes.boxNumber }).from(packageBoxes).where(eq(packageBoxes.packageId, input.packageId)).for('update');
    if (existing.length + quantity > 200) throw new TRPCError({ code: 'BAD_REQUEST', message: '每個包裹最多可新增至 200 箱，請確認現有分箱數量' });
    const boxNumber = requestedBoxNumber ?? Math.max(0, ...existing.map((b: any) => b.boxNumber)) + 1;
    const lastBoxNumber = boxNumber + quantity - 1;
    if (!Number.isSafeInteger(boxNumber) || boxNumber <= 0 || !Number.isSafeInteger(lastBoxNumber) || lastBoxNumber > 2147483647) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: '分箱箱號超出可用範圍' });
    }
    if (existing.some((b: any) => b.boxNumber >= boxNumber && b.boxNumber <= lastBoxNumber)) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: '新增分箱箱號與現有分箱重複，請重新讀取' });
    }
    const type = boxMeasurementsPending(pkg) ? 'pending_review' : input.type ?? pkg.billingCategory ?? 'general';
    const cbm = boxMeasurementCbm(data);
    const rows = await tx.insert(packageBoxes).values(Array.from({ length: quantity }, (_, i) => ({ ...data, boxNumber: boxNumber + i, type, cbm }))).returning({ id: packageBoxes.id });
    if (warehouseImages?.length) await tx.update(packages).set({ warehouseImages: Array.from(new Set([...(pkg.warehouseImages ?? []), ...warehouseImages])) }).where(eq(packages.id, pkg.id));
    const ids = rows.map((row: { id: number }) => row.id);
    return { id: ids[0], ids, count: ids.length, claimInfoRevision: pkg.claimInfoRevision + 1 };
  }, 'CREATE_PACKAGE_BOX', input.expectedRevision);
}
/** Legacy callers still receive a numeric id; omitted quantity retains the original single-box behavior. */
export async function createBoxMeasurement(raw: z.input<typeof boxMeasurementCreateInput>, actor: WarehouseActor): Promise<number> {
  return (await createBoxMeasurements(raw, actor)).id;
}
export async function updateBoxMeasurement(raw: z.input<typeof boxMeasurementUpdateInput>, actor: WarehouseActor): Promise<void> {
  const input = boxMeasurementUpdateInput.parse(raw);
  await mutate(input.packageId, actor, async (tx, pkg) => {
    const [box] = await tx.select().from(packageBoxes).where(eq(packageBoxes.id, input.id)).for('update');
    assertBoxBelongsToPackage(box, input.packageId);
    const { id, packageId, ...data } = input;
    const type = boxMeasurementsPending(pkg) ? 'pending_review' : input.type ?? box.type;
    await tx.update(packageBoxes).set({ ...data, type, cbm: boxMeasurementCbm({ ...box, ...data }), updatedAt: new Date() })
      .where(and(eq(packageBoxes.id, id), eq(packageBoxes.packageId, packageId)));
  }, 'UPDATE_PACKAGE_BOX');
}
export async function deleteBoxMeasurement(raw: z.input<typeof boxMeasurementDeleteInput>, actor: WarehouseActor): Promise<void> {
  const input = boxMeasurementDeleteInput.parse(raw);
  await mutate(input.packageId, actor, async tx => {
    const [box] = await tx.select().from(packageBoxes).where(eq(packageBoxes.id, input.id)).for('update');
    assertBoxBelongsToPackage(box, input.packageId);
    await tx.delete(packageBoxes).where(and(eq(packageBoxes.id, input.id), eq(packageBoxes.packageId, input.packageId)));
  }, 'DELETE_PACKAGE_BOX');
}
