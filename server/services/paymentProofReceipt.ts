import { and, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { shipments, mallPayments, mallOrders, bankTransfers } from "../../drizzle/schema";
import { database } from "./mallCore";
import { readProofHistory } from "./paymentProofHistory";
import { proofKeySchema, type ProofScope } from "../../shared/paymentProof";
export async function paymentProofReceipt(actorId:number,scope:ProofScope,key:string,admin=false) {
  proofKeySchema.parse(key);const db=await database();
  if(scope.kind === "SHIPMENT") {const [row]=await db.select({id:shipments.id}).from(shipments).where(and(eq(shipments.id,scope.id),admin ? undefined : eq(shipments.userId,actorId)));if(!row)throw new TRPCError({code:"NOT_FOUND"});}
  else if(scope.kind === "MALL_PAYMENT") {const [row]=await db.select({id:mallPayments.id}).from(mallPayments).innerJoin(mallOrders,and(eq(mallOrders.id,mallPayments.orderId),eq(mallOrders.userId,mallPayments.userId))).where(and(eq(mallPayments.id,scope.id),admin ? undefined : eq(mallPayments.userId,actorId)));if(!row)throw new TRPCError({code:"NOT_FOUND"});}
  else {const [row]=await db.select({id:bankTransfers.id}).from(bankTransfers).where(and(eq(bankTransfers.id,scope.id),admin ? undefined : eq(bankTransfers.userId,actorId)));if(!row)throw new TRPCError({code:"NOT_FOUND"});}
  const events=await readProofHistory(db,scope);const event=events.find(e => e.operationKey === key && e.actorUserId === actorId);
  return event ? {state:"confirmed" as const,proofEventId:event.id,eventType:event.eventType,confirmedAt:event.createdAt.toISOString()} : {state:"unconfirmed" as const};
}
