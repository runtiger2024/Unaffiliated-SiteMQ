import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, exists, gte, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import { mallOrders as orders, mallOrderItems as items, mallPayments, shipments, packages, payments, invoices, mallSkuCosts, users } from "../../drizzle/schema";
import { getUserPermissions } from "../db";
import { ENV } from "../_core/env";
import { database, type Database } from "./mallCore";
import { assertSeaSettlementReady } from "./seaExpressSettlement";
import { estimateMallCost } from "../../shared/mallV397Costs";
import { reconciliationQuerySchema, reconciliationCSV, type ReconciliationQuery, type ReconciliationEntity } from "../../shared/adminReconciliation";
export interface ReconciliationActor { id:number; full:boolean; permissions:string[] }
const denied=():never => {throw new TRPCError({code:"FORBIDDEN",message:"無此資料讀取權限"});};
export async function reconciliationActor(id:number):Promise<ReconciliationActor> {
  const db=await database(); const [u]=await db.select().from(users).where(eq(users.id,id));
  if(!u?.isActive) denied();
  const permissions=await getUserPermissions(id);
  return {id,permissions,full:u.role === "admin" || !!(u.email && ENV.adminEmail && u.email === ENV.adminEmail) || permissions.includes("super_admin")};
}
export function authorizeReconciliation(actor:ReconciliationActor,q:ReturnType<typeof reconciliationQuerySchema.parse>, costs=false) {
  const has=(p:string) => actor.full || actor.permissions.includes(p);
  if(!has("mall_orders") || q.scope === "SHIPMENT" && !has("shipments")) denied();
  if(q.scope === "SHIPMENT" && (q.paymentId || q.merchantTradeNo || q.paymentStatus) && !actor.full) denied(); // admin.payments has no generic payments grant mapping
  if(q.invoiceStatus && !has("invoices")) denied();
  if(costs && !actor.permissions.some(p => ["mall_costs","super_admin"].includes(p))) denied();
}
const literalLike=(column:SQL|any,value:string) => sql`${column} ILIKE ${`%${value.replace(/[\\%_]/g,"\\$&")}%`} ESCAPE '\\'`;
/** This exact predicate is reused for count, page and export; correlated EXISTS prevents fanout. */
export function reconciliationPredicate(db:Database,q:ReturnType<typeof reconciliationQuerySchema.parse>):SQL|undefined {
  // Runtime validation also protects internal callers from invalid enum casts.
  q = reconciliationQuerySchema.parse(q);
  const root=q.scope === "MALL" ? orders : shipments;
  const parent=q.scope === "MALL" ? eq(mallPayments.orderId,orders.id) : and(eq(payments.relatedType,"shipment"),eq(payments.relatedId,shipments.id));
  const pay=q.scope === "MALL" ? mallPayments : payments;
  const conditions:Array<SQL|undefined>=[q.orderNo ? literalLike(q.scope === "MALL" ? orders.orderNo : shipments.shipmentNo,q.orderNo) : undefined];
  if(q.startDate) conditions.push(gte(root.createdAt,new Date(`${q.startDate}T00:00:00+08:00`)));
  if(q.endDate) { const d=new Date(`${q.endDate}T00:00:00+08:00`); d.setUTCDate(d.getUTCDate()+1); conditions.push(lt(root.createdAt,d)); }
  if(q.paymentId || q.merchantTradeNo || q.paymentStatus) conditions.push(exists(db.select({id:pay.id}).from(pay).where(and(parent,q.paymentId ? eq(pay.id,q.paymentId) : undefined,q.paymentStatus ? eq(pay.status,q.paymentStatus as any) : undefined,q.merchantTradeNo ? eq(payments.merchantTradeNo,q.merchantTradeNo) : undefined))));
  if(q.scope === "MALL") {
    if(q.productName || q.skuCode || q.trackingNumber) conditions.push(exists(db.select({id:items.id}).from(items).where(and(eq(items.orderId,orders.id),q.productName ? literalLike(sql`${items.snapshot}->>'productName'`,q.productName) : undefined,q.skuCode ? literalLike(sql`${items.snapshot}->>'skuCode'`,q.skuCode) : undefined,q.trackingNumber ? or(literalLike(items.trackingNumber,q.trackingNumber),exists(db.select({id:packages.id}).from(packages).where(and(eq(packages.id,items.packageId),eq(packages.sourceOrderId,orders.id),eq(packages.sourceOrderItemId,items.id),eq(packages.userId,orders.userId),eq(packages.warehouseId,items.warehouseId),literalLike(packages.trackingNumber,q.trackingNumber))))) : undefined))));
    if(q.invoiceStatus) conditions.push(eq(orders.invoiceStatus,q.invoiceStatus as any));
  } else {
    if(q.productName || q.skuCode || q.trackingNumber) conditions.push(or(q.trackingNumber && !q.productName && !q.skuCode ? literalLike(shipments.trackingNumberTW,q.trackingNumber) : undefined,exists(db.select({id:packages.id}).from(packages).where(and(eq(packages.shipmentId,shipments.id),eq(packages.userId,shipments.userId),eq(packages.warehouseId,shipments.warehouseId),q.trackingNumber ? literalLike(packages.trackingNumber,q.trackingNumber) : undefined,q.productName ? literalLike(packages.productName,q.productName) : undefined,q.skuCode ? exists(db.select({id:items.id}).from(items).where(and(eq(items.id,packages.sourceOrderItemId),eq(items.orderId,packages.sourceOrderId),eq(items.packageId,packages.id),eq(items.warehouseId,packages.warehouseId),literalLike(sql`${items.snapshot}->>'skuCode'`,q.skuCode)))) : undefined)))));
    if(q.invoiceStatus) conditions.push(q.invoiceStatus === "NONE" ? sql`NOT EXISTS (SELECT 1 FROM invoices i WHERE i."shipmentId" = ${shipments.id})` : exists(db.select({id:invoices.id}).from(invoices).where(and(eq(invoices.shipmentId,shipments.id),eq(invoices.status,q.invoiceStatus as any)))));
  }
  return and(...conditions);
}
const instant=(v:Date|null) => v && Number.isFinite(v.getTime()) ? v.toISOString() : null;
const amount=(v:unknown):string|null => typeof v === "string" && /^(0|[1-9]\d*)(\.\d{1,2})?$/.test(v) ? v : typeof v === "number" && Number.isFinite(v) && v >= 0 && /^(0|[1-9]\d*)(\.\d{1,2})?$/.test(String(v)) ? String(v) : null;
async function hydrate(db:Database,q:ReturnType<typeof reconciliationQuerySchema.parse>,rows:any[],actor:ReconciliationActor):Promise<ReconciliationEntity[]> {
  if(q.scope === "SHIPMENT") return rows.map(s => { let checked=true;try {assertSeaSettlementReady(s);}catch{checked=false;} return {entityType:"SHIPMENT",entityId:s.id,number:s.shipmentNo,createdAt:instant(s.createdAt),payableAmount:checked ? amount(s.totalCost) : null,amountStatus:!checked ? "PENDING_CHECK" : amount(s.totalCost) === null ? "UNKNOWN" : "KNOWN",paymentStatus:null,invoiceStatus:actor.full || actor.permissions.includes("invoices") ? s.invoiceStatus : null}; });
  const ids=rows.map(r => r.id);
  const links=ids.length && (actor.full || actor.permissions.includes("shipments")) ? await db.select({orderId:items.orderId,number:shipments.shipmentNo}).from(items).innerJoin(orders,eq(orders.id,items.orderId)).innerJoin(packages,and(eq(packages.id,items.packageId),eq(packages.sourceOrderId,items.orderId),eq(packages.sourceOrderItemId,items.id),eq(packages.userId,orders.userId),eq(packages.warehouseId,items.warehouseId))).innerJoin(shipments,and(eq(shipments.id,packages.shipmentId),eq(shipments.userId,orders.userId),eq(shipments.warehouseId,packages.warehouseId))).where(inArray(items.orderId,ids)) : [];
  return rows.map(o => ({entityType:"MALL",entityId:o.id,number:o.orderNo,createdAt:instant(o.createdAt),payableAmount:amount(o.amount),amountStatus:amount(o.amount) === null ? "UNKNOWN" : "KNOWN",paymentStatus:o.paymentStatus,invoiceStatus:actor.full || actor.permissions.includes("invoices") ? o.invoiceStatus : null,relatedShipmentNumbers:Array.from(new Set(links.filter(l => l.orderId === o.id).map(l => l.number).filter((n):n is string => !!n))),allocatedShippingAmount:null}));
}
export async function reconciliationList(actorId:number,input:ReconciliationQuery,exporting=false,includeCosts=false) {
  const q=reconciliationQuerySchema.parse(input),actor=await reconciliationActor(actorId);authorizeReconciliation(actor,q,includeCosts);
  if(includeCosts && q.scope !== "MALL") throw new TRPCError({code:"BAD_REQUEST",message:"物流實支成本未知，不能以商城成本替代"});
  const db=await database(),predicate=reconciliationPredicate(db,q),root=q.scope === "MALL" ? orders : shipments;
  return db.transaction(async tx => {
    const reader=tx as unknown as Database;
    const [total]=await reader.select({count:count()}).from(root).where(predicate);
    if(exporting && total.count > 5000) throw new TRPCError({code:"BAD_REQUEST",message:"匯出超過5000筆，請縮小範圍"});
    const rows=await reader.select().from(root).where(predicate).orderBy(desc(root.createdAt),desc(root.id)).limit(exporting ? 5001 : q.limit).offset(exporting ? 0 : (q.page-1)*q.limit);
    if(exporting && rows.length > 5000) throw new TRPCError({code:"BAD_REQUEST",message:"匯出超過5000筆，請縮小範圍"});
    const result=await hydrate(reader,q,rows,actor);
    if(!exporting) return {items:result,total:total.count,page:q.page,limit:q.limit,hasMore:q.page*q.limit<total.count};
    const costs=includeCosts ? await readCosts(reader,rows.map(r => r.id)) : [];
    const csv=reconciliationCSV([["業務","識別","單號","成立時間","本單應付","金額可靠性","商品款狀態","發票狀態","關聯集運號","分攤物流費",...(includeCosts ? ["目前SKU參考成本（非成交實支）"] : [])],...result.map(r => [r.entityType,r.entityId,r.number,r.createdAt,r.payableAmount,r.amountStatus,r.paymentStatus,r.invoiceStatus,r.relatedShipmentNumbers?.join(" / "),null,...(includeCosts ? [JSON.stringify(costs.filter(c => c.orderId === r.entityId))] : [])])]);
    return {base64:Buffer.from(csv,"utf8").toString("base64"),filename:`對帳_${q.scope}.csv`,count:result.length};
  },{isolationLevel:"repeatable read",accessMode:"read only"});
}
async function readCosts(db:Database,orderIds:number[]) {
  if(!orderIds.length) return [];
  const rows=await db.select({orderId:items.orderId,itemId:items.id,skuId:items.skuId,quantity:items.quantity,cost:mallSkuCosts}).from(items).leftJoin(mallSkuCosts,eq(mallSkuCosts.skuId,items.skuId)).where(inArray(items.orderId,orderIds));
  return rows.map(r => {const c=r.cost;const amounts={productCostCny:c?.productCostCny ?? null,chinaFreightCny:c?.chinaFreightCny ?? null,reinforcementCny:c?.reinforcementCny ?? null,taiwanFreightTwd:c?.taiwanFreightTwd ?? null,exchangeRate:c?.exchangeRate ?? null};return {orderId:r.orderId,itemId:r.itemId,skuId:r.skuId,...amounts,quantity:r.quantity,rateSource:c?.rateSource ?? null,rateAsOf:instant(c?.rateAsOf ?? null),updatedAt:instant(c?.updatedAt ?? null),estimate:estimateMallCost(amounts,r.quantity),basis:"CURRENT_SKU_REFERENCE_NOT_ACTUAL" as const,actualPaymentCost:null,actualLabourCost:null,actualProcurementCost:null,actualCarrierCost:null};});
}
export async function reconciliationCosts(actorId:number,orderId:number) {const actor=await reconciliationActor(actorId);authorizeReconciliation(actor,reconciliationQuerySchema.parse({scope:"MALL"}),true);const db=await database();const [o]=await db.select({id:orders.id}).from(orders).where(eq(orders.id,orderId));if(!o) throw new TRPCError({code:"NOT_FOUND"});return readCosts(db,[orderId]);}
export async function reconciliationDetail(actorId:number,scope:"MALL"|"SHIPMENT",id:number) {
  const actor=await reconciliationActor(actorId),q=reconciliationQuerySchema.parse({scope});authorizeReconciliation(actor,q);
  const db=await database(),root=scope === "MALL" ? orders : shipments;const [row]=await db.select().from(root).where(eq(root.id,id));if(!row)throw new TRPCError({code:"NOT_FOUND"});
  const [entity]=await hydrate(db,q,[row],actor);
  const itemRows=scope === "MALL" ? await db.select({id:items.id,quantity:items.quantity,unitPrice:items.unitPrice,lineTotal:items.lineTotal,snapshot:items.snapshot}).from(items).where(eq(items.orderId,id)) : [];
  const paymentRows=scope === "MALL" ? await db.select({id:mallPayments.id,purpose:mallPayments.purpose,groupId:mallPayments.groupId,quoteId:mallPayments.quoteId,amount:mallPayments.amount,status:mallPayments.status,reviewedAt:mallPayments.reviewedAt}).from(mallPayments).where(eq(mallPayments.orderId,id)) : actor.full ? await db.select({id:payments.id,merchantTradeNo:payments.merchantTradeNo,amount:payments.amount,status:payments.status,paymentDate:payments.paymentDate}).from(payments).where(and(eq(payments.relatedType,"shipment"),eq(payments.relatedId,id))) : [];
  return {...entity,items:itemRows.map(i => ({id:i.id,quantity:i.quantity,unitPrice:i.unitPrice,lineTotal:i.lineTotal,productName:i.snapshot?.productName ?? null,skuCode:i.snapshot?.skuCode ?? null})),payments:paymentRows,actualPaymentCost:null,actualLabourCost:null,allocatedShippingAmount:null};
}
