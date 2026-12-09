import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { packageBoxes, packages, users, type Package } from "../../drizzle/schema";
import { escapeLiteralLike } from "../../shared/packageSupplement";

/** Free-form address, not a shelf registry. Reject controls before trimming. */
export const warehouseShelfLocationSchema = z.string()
  .refine(value => !new RegExp("[\\p{Cc}\\p{Cf}\\u2028\\u2029]", "u").test(value), "貨架位置不可含控制字元")
  .transform(value => value.trim())
  .pipe(z.string().min(1, "貨架位置不可為空")
    .refine(value => Array.from(value).length <= 80, "貨架位置最多 80 個字元"));
export const warehouseTrackingSchema = z.string().trim().min(1, "物流單號不可為空").max(128);
export const warehouseMemberKeywordSchema = z.string().trim().min(1, "請輸入會員編號或姓名").max(100);
export const warehouseIntakeBoxSchema = z.object({
  boxNo: z.number().int().positive(),
  weight: z.number().positive().optional(),
  length: z.number().positive().optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  type: z.string().trim().min(1).max(32).optional(),
}).superRefine((box, ctx) => {
  const dimensions = [box.length, box.width, box.height].filter(value => value !== undefined).length;
  if (dimensions !== 0 && dimensions !== 3) ctx.addIssue({ code: "custom", message: "每箱長、寬、高須一起填寫；尚未量測請全部留空" });
});
export const warehouseIntakeBoxesSchema = z.array(warehouseIntakeBoxSchema).min(1).max(200).superRefine((boxes, ctx) => {
  if (new Set(boxes.map(box => box.boxNo)).size !== boxes.length) ctx.addIssue({ code: "custom", message: "同一物流單的箱號不可重複" });
});
export type WarehouseIntakeBox = z.infer<typeof warehouseIntakeBoxSchema>;

/** Never select an arbitrary member's package when a partial barcode is ambiguous. */
export function singleTrackingCandidate<T>(rows: readonly T[]): T | null {
  if (rows.length > 1) throw new TRPCError({ code: "CONFLICT", message: "物流單號符合多筆包裹，請掃描或輸入完整單號，不可自動挑選第一件" });
  return rows[0] ?? null;
}
export function literalTrackingWhere(trackingNo: string) {
  return sql`${packages.trackingNumber} ILIKE ${`%${escapeLiteralLike(warehouseTrackingSchema.parse(trackingNo))}%`} ESCAPE '\\'`;
}
export function warehouseMemberWhere(keyword: string) {
  const pattern = `%${escapeLiteralLike(warehouseMemberKeywordSchema.parse(keyword))}%`;
  return sql`(${users.name} ILIKE ${pattern} ESCAPE '\\' OR ${users.email} ILIKE ${pattern} ESCAPE '\\' OR ${users.memberNo} ILIKE ${pattern} ESCAPE '\\')`;
}
export function assertClaimedIntakePackage(pkg: Pick<Package, "userId" | "status" | "claimReviewStatus">): void {
  if (pkg.userId <= 0 || ["UNCLAIMED", "PENDING_INFO", "PENDING_REVIEW"].includes(pkg.status) || ["pending_info", "pending_review", "rejected"].includes(pkg.claimReviewStatus ?? "")) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "此包裹尚未完成會員認領與資料審核，請使用待會員認領工作池，不可直接改成已入庫" });
  }
  if (pkg.status === "LOST") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "失蹤包裹須先經例外案件核對，不可直接重新入庫" });
}
/** Called only while the parent package row is locked, inside its receive/create transaction. */
export async function replaceWarehouseIntakeBoxes(tx: any, packageId: number, raw: WarehouseIntakeBox[], pendingReview = false): Promise<void> {
  const boxes = warehouseIntakeBoxesSchema.parse(raw);
  const rows = boxes.map(box => ({
    packageId,
    boxNumber: box.boxNo,
    length: box.length ?? null,
    width: box.width ?? null,
    height: box.height ?? null,
    weight: box.weight ?? null,
    cbm: box.length !== undefined && box.width !== undefined && box.height !== undefined
      ? Number(((box.length * box.width * box.height) / 1_000_000).toFixed(6)) : null,
    type: pendingReview ? "pending_review" : box.type ?? "general",
  }));
  await tx.delete(packageBoxes).where(eq(packageBoxes.packageId, packageId));
  await tx.insert(packageBoxes).values(rows);
  const arrivedBoxesJson = rows.map(({ packageId: _packageId, ...box }) => box);
  await tx.update(packages).set({ arrivedBoxesJson }).where(eq(packages.id, packageId));
}

/** Persistent permissions are read in the same transaction, not taken from request claims. */
export async function assertWarehouseIntakeActor(tx: any, actorId: number, needsFullAdmin: boolean, warehouseId?: number | null): Promise<void> {
  const { persistentActor } = await import("./adminPermissionMatrix");
  const actor = await persistentActor(tx, actorId);
  if (needsFullAdmin ? !actor.full : !actor.full && !actor.permissions.some(permission => ["warehouse_scan", "packages"].includes(permission))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "入庫或更正權限已變更，請重新登入並確認職務" });
  }
  if (!actor.full && warehouseId != null && !actor.permissions.includes(`warehouse_scope:${warehouseId}`)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "您目前沒有此倉的入庫權限，請重新確認職務" });
  }
}
