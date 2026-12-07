import { normalizePackageStatus, normalizePackageStatusWrite } from "../../shared/packageStatus";
import { TRPCError } from "@trpc/server";
import { asc, eq, inArray, and, sql } from "drizzle-orm";
import { packageClaimSubmissionReceipts, mallOrders, mallOrderItems, mallFulfillmentGroups, packages, type Package, type InsertPackage, type MallOrder, type MallOrderItem, type MallFulfillmentGroup } from "../../drizzle/schema";
import { withTransaction, type getDb } from "../db";
import { packageSupplementRules } from "../../shared/packageSupplement";

type SourceTx = Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select" | "update" | "delete">;
type SourcePackage = Pick<Package, "id" | "sourceOrderId" | "sourceOrderItemId">;
export function hasPackageSource(pkg: Partial<SourcePackage>): boolean {
  return pkg.sourceOrderId != null || pkg.sourceOrderItemId != null;
}
const invalidSource = () => new TRPCError({ code: "CONFLICT", message: "包裹與採購訂單資料不一致或已無法作業，請聯絡客服確認" });
export interface PackageSourceContext {
  discovered: Map<number, SourcePackage>;
  orders: Map<number, MallOrder>;
  items: Map<number, MallOrderItem>;
  groups: Map<number, MallFulfillmentGroup>;
}
/** Discover without a child lock; serialize on the mall order, then group/item, BEFORE warehouse/package locks (same order as mall fulfillment/refund). */
export async function lockPackageSourceParents(tx: Pick<SourceTx, "select">, discovered: readonly SourcePackage[]): Promise<PackageSourceContext> {
  const context: PackageSourceContext = { discovered: new Map(discovered.map(p => [p.id, p])), orders: new Map(), items: new Map(), groups: new Map() };
  const source = discovered.filter(hasPackageSource);
  if (!source.length) return context; // Historical non-mall parcels require no mall rows.
  if (source.some(p => !Number.isSafeInteger(p.sourceOrderId) || !Number.isSafeInteger(p.sourceOrderItemId) || p.sourceOrderId! <= 0 || p.sourceOrderItemId! <= 0)) throw invalidSource();
  const orderIds = Array.from(new Set(source.map(p => p.sourceOrderId!))).sort((a, b) => a - b);
  for (const id of orderIds) {
    const [order] = await tx.select().from(mallOrders).where(eq(mallOrders.id, id)).for("update");
    if (!order) throw invalidSource();
    context.orders.set(id, order);
  }
  const itemIds = Array.from(new Set(source.map(p => p.sourceOrderItemId!))).sort((a, b) => a - b);
  const found = await tx.select().from(mallOrderItems).where(inArray(mallOrderItems.id, itemIds));
  if (found.length !== itemIds.length || found.some(i => !context.orders.has(i.orderId))) throw invalidSource();
  for (const id of Array.from(new Set(found.map(i => i.groupId))).sort((a, b) => a - b)) {
    const [group] = await tx.select().from(mallFulfillmentGroups).where(eq(mallFulfillmentGroups.id, id)).for("update");
    if (!group || !context.orders.has(group.orderId)) throw invalidSource();
    context.groups.set(id, group);
  }
  const locked = await tx.select().from(mallOrderItems).where(inArray(mallOrderItems.id, itemIds)).orderBy(asc(mallOrderItems.id)).for("update");
  if (locked.length !== itemIds.length) throw invalidSource();
  for (const item of locked) context.items.set(item.id, item);
  return context;
}
/** Never trust source IDs alone: validate both directions, owner, delivery/warehouse, current order/item eligibility and immutable purchase snapshot. */
export function assertLockedPackageSource(context: PackageSourceContext, pkg: Package): void {
  const discovery = context.discovered.get(pkg.id);
  if (!discovery || (discovery.sourceOrderId ?? null) !== (pkg.sourceOrderId ?? null) || (discovery.sourceOrderItemId ?? null) !== (pkg.sourceOrderItemId ?? null)) throw invalidSource();
  if (!hasPackageSource(pkg)) return;
  const order = context.orders.get(pkg.sourceOrderId!);
  const item = context.items.get(pkg.sourceOrderItemId!);
  const group = item && context.groups.get(item.groupId);
  if (!order || !item || !group || !["OPEN", "COMPLETED"].includes(order.status) || order.paymentStatus !== "APPROVED" ||
      order.userId === null || order.userId !== pkg.userId || item.orderId !== order.id || group.orderId !== order.id ||
      item.packageId !== pkg.id || item.deliveryMode !== "WAREHOUSE" || group.deliveryMode !== "WAREHOUSE" || !["PARTIALLY_FULFILLED", "FULFILLED", "COMPLETED"].includes(group.status) ||
      pkg.warehouseId == null || item.warehouseId !== pkg.warehouseId || group.warehouseId !== pkg.warehouseId ||
      item.snapshot?.warehouse?.id !== pkg.warehouseId || group.warehouseSnapshot?.id !== pkg.warehouseId ||
      !item.fulfilledAt || item.receivedBackAt || item.restockedAt || item.reservationReleasedAt ||
      item.trackingNumber !== pkg.trackingNumber || item.quantity !== pkg.quantity ||
      item.snapshot?.productName !== pkg.productName || item.snapshot?.skuCode !== pkg.modelNumber ||
      [item.snapshot?.color, item.snapshot?.size, item.snapshot?.style].filter(Boolean).join("／") !== (pkg.spec ?? "")) throw invalidSource();
  if (item.progressStatus !== null && item.progressStatus !== undefined) {
    if (!["CHINA_IN_TRANSIT", "WAREHOUSE_ARRIVED"].includes(item.progressStatus) || !item.orderedAt || !item.makingAt || !item.chinaInTransitAt ||
        item.makingAt < item.orderedAt || item.chinaInTransitAt < item.makingAt ||
        item.progressStatus === "WAREHOUSE_ARRIVED" && (!item.warehouseArrivedAt || item.warehouseArrivedAt < item.chinaInTransitAt) ||
        item.directTwInTransitAt || item.deliveredTwAt) throw invalidSource();
    if (pkg.status !== "PENDING" && (!item.warehouseScannedAt || item.progressStatus !== "WAREHOUSE_ARRIVED" || !item.warehouseArrivedAt || item.warehouseScannedAt < item.warehouseArrivedAt)) throw invalidSource();
    if (!["PENDING", "RECEIVED", "IN_SHIPMENT", "SHIPPED", "DELIVERED"].includes(normalizePackageStatus(pkg.status))) throw invalidSource();
  }
}
export function assertSourcePackagePatch(pkg: Package, data: Partial<InsertPackage>, member = false): void {
  if (!hasPackageSource(pkg)) return;
  const supplied = Object.entries(data).filter(([, value]) => value !== undefined);
  if (member && supplied.some(([key]) => key !== "productUrl" && key !== "productImages")) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "採購包裹僅可補交商品照片與商品連結；商品與物流資料請聯絡客服" });
  }
  const immutable = new Set(["sourceOrderId", "sourceOrderItemId", "userId", "warehouseId", "trackingNumber", "productName", "quantity", "modelNumber", "spec", "note"]);
  if (!member && supplied.some(([key, value]) => immutable.has(key) && value !== pkg[key as keyof Package])) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "採購包裹不可更改歸戶、倉庫或訂單商品與物流資料，請由採購訂單流程處理" });
  }
}
/** Recheck under the package lock; stale ordinary forms must never overwrite active claims. */
export function assertOrdinaryAdminPackagePatch(pkg: Package, data: Partial<InsertPackage>): void {
  const active = ["UNCLAIMED", "PENDING_INFO", "PENDING_REVIEW"];
  if (active.includes(pkg.status) || ["pending_info", "pending_review", "rejected"].includes(pkg.claimReviewStatus ?? "") || data.status !== undefined && active.includes(data.status)) {
    throw new TRPCError({ code: "PRECONDITION_REQUIRED", message: "包裹已進入補件或認領審核流程，請重新讀取並使用單筆專用作業" });
  }
}
export async function lockForUpdate(tx: SourceTx, id: number, userId?: number): Promise<Package> {
  const found = await tx.select().from(packages).where(eq(packages.id, id)).limit(1);
  if (!found.length || userId !== undefined && found[0].userId !== userId) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
  const context = await lockPackageSourceParents(tx, found);
  const [pkg] = await tx.select().from(packages).where(eq(packages.id, id)).for("update");
  if (!pkg || userId !== undefined && pkg.userId !== userId) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
  assertLockedPackageSource(context, pkg);
  return pkg;
}
export async function updateMemberPackageSourceSafe(id: number, userId: number, data: Partial<InsertPackage>, operation?: {key:string;hash:string;expectedUpdatedAt:string}): Promise<{replayed:boolean}> {
  return withTransaction(async (rawTx) => {
    const tx:SourceTx=rawTx;
    const receipts=await import('./operationReceipts');
    if(operation){const previous=await receipts.lockOperationReceipt(rawTx,userId,'package_update',operation.key,operation.hash);if(previous){if(previous.length!==1||previous[0]!==id)throw invalidSource();return {replayed:true};}}
    const pkg = await lockForUpdate(tx, id, userId);
    if(operation && pkg.updatedAt.toISOString()!==new Date(operation.expectedUpdatedAt).toISOString())throw new TRPCError({code:'CONFLICT',message:'包裹資料已更新，請重新讀取後再送出'});
    if (pkg.userId !== userId) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
    if (pkg.shipmentId != null) throw new TRPCError({ code: "BAD_REQUEST", message: "已加入集運單的包裹無法修改" });
    const rules = packageSupplementRules(pkg);
    if (!rules.canEdit) throw new TRPCError({ code: "BAD_REQUEST", message: "此包裹目前無法由會員修改" });
    assertSourcePackagePatch(pkg, data, true);
    if (Object.entries(data).some(([key, value]) => value !== undefined && !rules.allowedFields.includes(key))) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "此包裹僅可補交商品照片與商品連結；實測、貨態與計費不變更" });
    }
    if (pkg.status === "PENDING" && data.productImages !== undefined && !data.productImages?.length) throw new TRPCError({ code: "BAD_REQUEST", message: "至少需要 1 張商品照片" });
    if (pkg.status !== "PENDING" || hasPackageSource(pkg)) {
      const retainedImages = data.productImages ?? pkg.productImages;
      const retainedUrl = data.productUrl ?? pkg.productUrl;
      if (rules.photosRequired && !retainedImages?.length) throw new TRPCError({ code: "BAD_REQUEST", message: "已入庫包裹補交時至少需要保留 1 張商品照片" });
      if (rules.photoOrLinkRequired && !retainedImages?.length && !retainedUrl?.trim()) throw new TRPCError({ code: "BAD_REQUEST", message: "請至少保留 1 張商品照片或商品連結" });
    }
    if (pkg.claimInfoRevision >= 2147483647) throw new TRPCError({ code: 'CONFLICT', message: '包裹資料已更新，請聯絡客服確認' });
    const [updated] = await rawTx.update(packages).set({ ...data, claimInfoRevision: sql`${packages.claimInfoRevision}+1`,
      updatedAt: sql`GREATEST(clock_timestamp() AT TIME ZONE 'UTC', ${packages.updatedAt}+interval '1 millisecond')`,
    }).where(and(eq(packages.id, id), eq(packages.userId, userId), eq(packages.claimInfoRevision, pkg.claimInfoRevision))).returning({ id: packages.id });
    if (!updated) throw new TRPCError({ code: 'CONFLICT', message: '包裹資料已更新，請重新讀取後再送出' });
    if(operation)await receipts.saveOperationReceipt(rawTx,userId,'package_update',operation.key,operation.hash,[id]);
    return {replayed:false};
  });
}
/** Non-receive admin edits retain legacy behavior, but mall parcels get transaction-time validation as well. */
export async function updateAdminPackageSourceSafe(id: number, data: Partial<InsertPackage>): Promise<void> {
  data = normalizePackageStatusWrite(data);
  await withTransaction(async (tx: SourceTx) => {
    const pkg = await lockForUpdate(tx, id);
    assertSourcePackagePatch(pkg, data);
    assertOrdinaryAdminPackagePatch(pkg, data);
    if (hasPackageSource(pkg) && data.status !== undefined && data.status !== pkg.status) throw new TRPCError({ code: "BAD_REQUEST", message: "商城來源包裹狀態須由實際掃碼或集運履約流程更新" });
    await tx.update(packages).set({ ...data, updatedAt: new Date() }).where(eq(packages.id, id));
  });
}
export async function updateMemberClaimInfoSourceSafe(id:number,userId:number,data:Partial<InsertPackage>,operation:{requestId:string;hash:string;expectedRevision:number}) {
 return withTransaction(async rawTx=>{
  const pkg=await lockForUpdate(rawTx,id,userId);
  const [receipt]=await rawTx.select().from(packageClaimSubmissionReceipts).where(and(eq(packageClaimSubmissionReceipts.packageId,id),eq(packageClaimSubmissionReceipts.userId,userId),eq(packageClaimSubmissionReceipts.requestId,operation.requestId)));
  if(receipt){if(receipt.payloadHash!==operation.hash)throw new TRPCError({code:'CONFLICT',message:'同一送審內容已不同，請查看原結果'});return {success:true,replayed:true,revision:receipt.resultRevision,submittedAt:receipt.submittedAt};}
  if(pkg.status!=='PENDING_INFO')throw new TRPCError({code:'BAD_REQUEST',message:'此包裹無需補充資訊'});
  if(hasPackageSource(pkg))throw new TRPCError({code:'BAD_REQUEST',message:'採購包裹商品資料請聯絡客服確認'});
  if(pkg.claimInfoRevision!==operation.expectedRevision||pkg.claimInfoRevision>=2147483647)throw new TRPCError({code:'CONFLICT',message:'補件資料已更新，請重新讀取後再送出'});
  const at=new Date(),revision=pkg.claimInfoRevision+1;
  await rawTx.update(packages).set({...normalizePackageStatusWrite(data),claimInfoRevision:revision,claimInfoSubmittedAt:at,claimPublicRejectReason:null,updatedAt:at}).where(eq(packages.id,id));
  await rawTx.insert(packageClaimSubmissionReceipts).values({packageId:id,userId,requestId:operation.requestId,payloadHash:operation.hash,resultRevision:revision,submittedAt:at});
  return {success:true,replayed:false,revision,submittedAt:at};
 });
}
export async function deletePackageSourceSafe(id: number, memberId?: number): Promise<void> {
  await withTransaction(async (tx: SourceTx) => {
    const [pkg] = await tx.select().from(packages).where(eq(packages.id, id)).for("update");
    if (!pkg || memberId !== undefined && pkg.userId !== memberId) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
    if (hasPackageSource(pkg)) throw new TRPCError({ code: "BAD_REQUEST", message: "採購包裹不可刪除，請由採購訂單流程處理" });
    if (pkg.shipmentId) throw new TRPCError({ code: "BAD_REQUEST", message: "已加入集運單的包裹無法刪除" });
    if (memberId !== undefined && pkg.status !== "PENDING") throw new TRPCError({ code: "FORBIDDEN", message: "僅待入庫狀態的包裹可由客戶刪除，其他狀態請聯繫管理員處理" });
    await tx.delete(packages).where(eq(packages.id, id));
  });
}
