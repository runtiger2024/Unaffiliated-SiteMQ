import { TRPCError } from "@trpc/server";
import { asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { activityLogs, packageBoxes, packages, warehouses, type InsertPackage, type Package } from "../../drizzle/schema";
import { normalizePackageStatus } from "../../shared/packageStatus";
import { AmbiguousTrackingMatchError, canonicalTrackingNumber, selectTrackingCandidate } from "../../shared/trackingMatch";
import { warehouseIdSchema } from "../../shared/warehouse";
import { withTransaction } from "../db";
import { findForecastedByTrackingNumber } from "../db/packages";
import { persistentActor } from "./adminPermissionMatrix";
import { assertLockedPackageSource, assertSourcePackagePatch, hasPackageSource, lockPackageSourceParents } from "./packageSourceSafety";
import { recordMallWarehouseScan } from "./mallProcurementProgress";
import { sortedSkus } from "./mallCore";
import { assertClaimedIntakePackage } from "./warehouseIntake";
import { lockActiveWarehouse, lockWarehouseConfiguration, resolveExistingWarehouseSelection, resolveNewWarehouseSelection, type WarehouseActor } from "./warehouses";
import { packagePricingTypeSchema, PENDING_PACKAGE_PRICING, validatePackagePricingType } from "./pkg-pricing-1210-selection";

const measurement = z.number().finite().positive();
export const intakeBoxSchema = z.object({ length: measurement.optional(), width: measurement.optional(), height: measurement.optional(), weight: measurement.optional(), type: z.string().trim().min(1).max(32).optional() })
  .superRefine((box, ctx) => {
    const count = [box.length, box.width, box.height].filter(v => v !== undefined).length;
    if (count !== 0 && count !== 3) ctx.addIssue({ code: "custom", message: "每箱長、寬、高須一起填寫；尚未量測請全部留空" });
    if (count === 3 && !Number.isFinite(box.length! * box.width! * box.height! / 1_000_000)) ctx.addIssue({ code: "custom", message: "箱尺寸超出可量測範圍" });
  });
export const adminIntakeInput = z.object({
  userId: z.number().int().nonnegative(), warehouseId: warehouseIdSchema.optional(),
  billingCategory: packagePricingTypeSchema.optional(),
  trackingNumber: z.string().trim().min(1).max(128).refine(v => !!canonicalTrackingNumber(v), "請輸入完整物流單號"),
  productName: z.string().trim().min(1).max(256), quantity: z.number().int().min(1).default(1),
  note: z.string().optional(), productUrl: z.string().optional(), modelNumber: z.string().max(128).optional(), spec: z.string().optional(),
  status: z.string().transform(normalizePackageStatus).default("RECEIVED"), warehouseImages: z.array(z.string().min(1)).max(200).optional(),
  boxLength: measurement.optional(), boxWidth: measurement.optional(), boxHeight: measurement.optional(), boxWeight: measurement.optional(),
  boxes: z.array(intakeBoxSchema).max(200).optional(), matchForecastedId: z.number().int().positive().optional(),
  /** Absent/false preserves the forecast name; source-order names are always immutable. */
  updateMatchedProductName: z.boolean().optional(),
  /** Optional lookup freshness token; old clients still get mandatory locked owner/status/tracking checks. */
  matchForecastedUpdatedAt: z.string().datetime({ offset: true }).optional(),
}).superRefine((input, ctx) => {
  const dimensions = [input.boxLength, input.boxWidth, input.boxHeight].filter(v => v !== undefined).length;
  if (dimensions !== 0 && dimensions !== 3) ctx.addIssue({ code: "custom", message: "每箱長、寬、高須一起填寫；尚未量測請全部留空" });
  if (dimensions === 3 && !Number.isFinite(input.boxLength! * input.boxWidth! * input.boxHeight! / 1_000_000)) ctx.addIssue({ code: "custom", message: "箱尺寸超出可量測範圍" });
  if (input.boxes !== undefined && (dimensions > 0 || input.boxWeight !== undefined)) ctx.addIssue({ code: "custom", message: "分箱與單箱量測不可同時提交，請重新確認箱資料" });
});
export type AdminIntakeInput = z.infer<typeof adminIntakeInput>;
export function intakeBoxes(input: Pick<AdminIntakeInput, "boxes" | "boxLength" | "boxWidth" | "boxHeight" | "boxWeight">) {
  const legacy = [input.boxLength, input.boxWidth, input.boxHeight, input.boxWeight].some(v => v !== undefined);
  if (input.boxes !== undefined && legacy) throw new TRPCError({ code: "BAD_REQUEST", message: "分箱與單箱量測不可同時提交，請重新確認箱資料" });
  const raw = input.boxes ?? (legacy ? [{ length: input.boxLength, width: input.boxWidth, height: input.boxHeight, weight: input.boxWeight }] : []);
  return z.array(intakeBoxSchema).max(200).parse(raw).map((box, i) => ({
    boxNumber: i + 1, length: box.length ?? null, width: box.width ?? null, height: box.height ?? null, weight: box.weight ?? null,
    cbm: box.length !== undefined ? Number((box.length * box.width! * box.height! / 1_000_000).toFixed(6)) : null, type: box.type ?? PENDING_PACKAGE_PRICING,
  }));
}
export function assertForecastIntake(pkg: Package, input: AdminIntakeInput) {
  if (pkg.status !== "PENDING" || pkg.shipmentId !== null || canonicalTrackingNumber(pkg.trackingNumber) !== canonicalTrackingNumber(input.trackingNumber)) {
    throw new TRPCError({ code: "CONFLICT", message: "預報包裹已更新、已入庫或單號不符，請重新查找配對" });
  }
  if (pkg.userId !== input.userId) throw new TRPCError({ code: "CONFLICT", message: "選擇的會員與預報包裹歸戶不同，請重新確認會員與配對資料" });
  if (input.matchForecastedUpdatedAt && pkg.updatedAt.toISOString() !== new Date(input.matchForecastedUpdatedAt).toISOString()) {
    throw new TRPCError({ code: "CONFLICT", message: "預報資料已更新，請重新查找配對後再入庫" });
  }
  assertClaimedIntakePackage(pkg);
}
export function forecastIntakePatch(pkg: Package, input: AdminIntakeInput): Partial<InsertPackage> {
  const patch: Partial<InsertPackage> = { status: "RECEIVED" };
  if (input.warehouseImages?.length) patch.warehouseImages = Array.from(new Set([...(pkg.warehouseImages ?? []), ...input.warehouseImages]));
  if (input.note !== undefined) patch.warehouseRemark = input.note;
  if (input.updateMatchedProductName && input.productName !== pkg.productName) {
    if (hasPackageSource(pkg)) throw new TRPCError({ code: "BAD_REQUEST", message: "採購來源商品名稱不可由入庫修改，請使用來源訂單流程" });
    patch.productName = input.productName;
  }
  return patch;
}
const conflict = () => new TRPCError({ code: "CONFLICT", message: "此物流單號已存在，請重新查找並配對原預報包裹，不可另建近似單號" });
/** Only this finite admin intake path: package/boxes/snapshot/audit are one transaction. */
export async function createAdminIntake(raw: AdminIntakeInput, actor: WarehouseActor): Promise<{ id: number; isMatchedForecast: boolean }> {
  const input = adminIntakeInput.parse(raw);
  let boxes = intakeBoxes(input);
  try {
    return await withTransaction(async tx => {
      const authority = await persistentActor(tx, actor.id);
      if (!authority.full && !authority.permissions.includes("packages")) throw new TRPCError({ code: "FORBIDDEN", message: "入庫權限已變更，請重新確認職務" });
      // Serializes canonical-equivalent admin intake retries without normalizing stored tracking.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`admin:intake:canonical:${canonicalTrackingNumber(input.trackingNumber)}`}))`);
      const fresh = await findForecastedByTrackingNumber(input.trackingNumber, tx);
      if (fresh && input.matchForecastedId !== fresh.id) throw new TRPCError({ code: "CONFLICT", message: "已找到原預報包裹，請重新查找、確認會員並選擇配對入庫，不可另建包裹" });
      if (input.matchForecastedId !== undefined && !fresh) throw new TRPCError({ code: "CONFLICT", message: "原配對預報已更新或不再待入庫，請重新查找配對" });
      const discovered: Package[] = fresh ? await tx.select().from(packages).where(eq(packages.id, fresh.id)).limit(1) : [];
      const source = await lockPackageSourceParents(tx, discovered);
      const progressItems = Array.from(source.items.values()).filter(item => item.progressStatus != null);
      if (progressItems.length) await sortedSkus(tx, progressItems.map(item => item.skuId));
      await lockWarehouseConfiguration(tx);
      const warehouseRows = await tx.select().from(warehouses).orderBy(asc(warehouses.id));
      const selected = input.warehouseId ?? (warehouseRows.filter((row: any) => row.isActive).length === 1 ? warehouseRows.find((row: any) => row.isActive)!.id : undefined);
      if (selected !== undefined) await lockActiveWarehouse(tx, selected);
      // Recheck after waiting for the warehouse lock: same matching contract, no stale first hit.
      const current = await findForecastedByTrackingNumber(input.trackingNumber, tx);
      if ((current?.id ?? null) !== (fresh?.id ?? null)) throw conflict();
      let id: number, warehouseId: number | null;
      const selectTypes = async (defaultType: string) => {
        if (input.billingCategory !== undefined) await validatePackagePricingType(tx, authority, input.billingCategory);
        const selected = [];
        for (let i = 0; i < boxes.length; i++) {
          const type = input.boxes?.[i]?.type ?? input.billingCategory ?? defaultType;
          selected.push({ ...boxes[i], type: await validatePackagePricingType(tx, authority, type) });
        }
        boxes = selected;
      };
      if (fresh) {
        const [pkg]: Package[] = await tx.select().from(packages).where(eq(packages.id, fresh.id)).for("update");
        if (!pkg) throw conflict();
        assertLockedPackageSource(source, pkg);
        assertForecastIntake(pkg, input);
        // Exact priority chooses the forecast only; it must never bypass another
        // canonical-equivalent package. Read without locking unrelated source orders.
        const others: Pick<Package, "trackingNumber">[] = await tx.select({ trackingNumber: packages.trackingNumber }).from(packages).where(ne(packages.id, pkg.id));
        if (others.some(row => canonicalTrackingNumber(row.trackingNumber) === canonicalTrackingNumber(input.trackingNumber))) {
          throw new TRPCError({ code: "CONFLICT", message: "同物流已有入庫紀錄，請先核對原預報與已入庫包裹，不可再次入庫" });
        }
        // A null/legacy warehouse is not authority for matching into a newly chosen warehouse.
        if (pkg.warehouseId == null) throw new TRPCError({ code: "BAD_REQUEST", message: "原預報尚未確認倉庫，請先確認原倉再配對入庫" });
        warehouseId = resolveExistingWarehouseSelection(pkg, warehouseRows, input.warehouseId);
        if (!authority.full && !authority.permissions.includes(`warehouse_scope:${warehouseId}`)) throw new TRPCError({ code: "FORBIDDEN", message: "沒有原包裹倉庫的作業權限" });
        // Never append/recreate a second set of intake boxes over existing measurements.
        const existingBoxes = await tx.select({ id: packageBoxes.id }).from(packageBoxes).where(eq(packageBoxes.packageId, pkg.id)).for("update");
        if (boxes.length && existingBoxes.length) throw new TRPCError({ code: "CONFLICT", message: "原預報已有分箱量測，請確認既有箱資料後使用分箱編輯，不可重複入庫建立箱" });
        if (input.billingCategory !== undefined && existingBoxes.length) throw new TRPCError({ code: "CONFLICT", message: "原預報已有分箱，請先保留原箱資料入庫，再使用計價類別專用編輯同步修改" });
        await selectTypes(pkg.billingCategory ?? PENDING_PACKAGE_PRICING);
        const patch = forecastIntakePatch(pkg, input);
        if (input.billingCategory !== undefined) patch.billingCategory = input.billingCategory;
        assertSourcePackagePatch(pkg, patch);
        await recordMallWarehouseScan(tx, source, pkg, actor.id, warehouseId, true);
        await tx.update(packages).set({ ...patch, updatedAt: new Date() }).where(eq(packages.id, pkg.id));
        id = pkg.id;
      } else {
        warehouseId = resolveNewWarehouseSelection(warehouseRows, input.warehouseId);
        if (!authority.full && (warehouseId == null || !authority.permissions.includes(`warehouse_scope:${warehouseId}`))) throw new TRPCError({ code: "FORBIDDEN", message: "沒有選擇倉庫的入庫權限" });
        const all = await tx.select({ trackingNumber: packages.trackingNumber }).from(packages);
        try { if (selectTrackingCandidate(all, input.trackingNumber)) throw conflict(); }
        catch (error) { if (error instanceof AmbiguousTrackingMatchError) throw conflict(); throw error; }
        await selectTypes(PENDING_PACKAGE_PRICING);
        const { boxes: _boxes, boxLength: _l, boxWidth: _w, boxHeight: _h, boxWeight: _weight, matchForecastedId: _match, matchForecastedUpdatedAt: _at, updateMatchedProductName: _name, ...data } = input;
        const [row] = await tx.insert(packages).values({ ...data, warehouseId, productUrl: data.productUrl && !/^https?:\/\//i.test(data.productUrl) ? `https://${data.productUrl}` : data.productUrl,
          warehouseImages: data.warehouseImages ? Array.from(new Set(data.warehouseImages)) : [] }).returning({ id: packages.id });
        id = row.id;
      }
      if (boxes.length) {
        await tx.insert(packageBoxes).values(boxes.map(box => ({ ...box, packageId: id })));
        await tx.update(packages).set({ arrivedBoxesJson: boxes }).where(eq(packages.id, id));
      }
      await tx.insert(activityLogs).values({ action: "CREATE_PACKAGE", targetId: String(id), userId: actor.id, userEmail: actor.email ?? "",
        details: JSON.stringify({ trackingNumber: input.trackingNumber, userId: input.userId, warehouseId, matchedForecast: !!fresh, boxes: boxes.length,
          billingCategory: input.billingCategory, pricingSelectionOnly: input.billingCategory !== undefined || !!input.boxes?.some(box => box.type !== undefined), updateMatchedProductName: input.updateMatchedProductName === true }) });
      return { id, isMatchedForecast: !!fresh };
    });
  } catch (error) {
    const e = error as { code?: string; cause?: { code?: string } };
    if ((e.code ?? e.cause?.code) === "23505") throw conflict();
    throw error;
  }
}
