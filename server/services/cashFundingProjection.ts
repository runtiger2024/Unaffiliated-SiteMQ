import { and, eq } from "drizzle-orm";
import { payments, shipments, type Shipment } from "../../drizzle/schema";
import type { ShipmentTx } from "./shipmentCompletion";
import { readShipmentCashFundingTx } from "./cashWalletFunding";
import { decimalToCashCents } from "./cashWalletMath";
import type { CashWalletDb } from "./cashWallet";
export async function readCashFundingProjectionTx(tx:ShipmentTx,s:Shipment) {
 const ps=await tx.select().from(payments).where(and(eq(payments.relatedType,"shipment"),eq(payments.relatedId,s.id)));
 const f=await readShipmentCashFundingTx(tx,s,ps);
 if(f.kind==="NONE") {
  let feeCents:string|null=null;
  try { if(s.totalCost!==null)feeCents=decimalToCashCents(s.totalCost).toString(); } catch { /* Legacy unknown is displayed as unknown, never as zero. */ }
  return {kind:"NONE" as const,shipmentId:s.id,userId:s.userId,revision:s.revision,paymentId:ps.length===1?ps[0].id:null,feeCents,cashCents:"0",transferCents:feeCents,operationId:null,releaseOperationId:null,paymentState:null,paidAt:null};
 }
 return {...f,revision:s.revision,paymentState:ps[0]?.status??null};
}
/** Repeatable read ties parent, ledger and canonical payment together; no new writes. */
export async function readCashFundingProjection(db:CashWalletDb,id:number,userId:number) {
 return db.transaction(async(tx:ShipmentTx)=>{
  const [s]=await tx.select().from(shipments).where(and(eq(shipments.id,id),eq(shipments.userId,userId)));
  if(!s)throw new Error("CASH_SHIPMENT_NOT_FOUND");
  return readCashFundingProjectionTx(tx,s);
 },{isolationLevel:"repeatable read",accessMode:"read only"});
}
