import { and, asc, count, desc, eq, isNotNull, like, ne, or, sql } from "drizzle-orm";
import { shipments, users } from "../../drizzle/schema";
import { database } from "./mallCore";
export interface AdminShipmentListInput {page:number;limit:number;status?:string;search?:string;hasProof?:boolean;onlinePayment?:boolean;sort?:"created_desc"|"waiting_oldest"}
/** Correlated scalar reads latest submitted round, not REVIEW_STARTED or updatedAt. Legacy timestamp only when no submitted fact. */
export const shipmentWaitingSince = sql<Date|null>`CASE WHEN ${shipments.status} = 'AWAITING_REVIEW' AND ${shipments.paymentProof} LIKE 'https://%' THEN CASE WHEN EXISTS (SELECT 1 FROM payment_proof_events p WHERE p."shipmentId" = ${shipments.id} AND p."eventType" IN ('SUBMITTED','LEGACY_CAPTURE')) THEN (SELECT p."originalSubmittedAt" FROM payment_proof_events p WHERE p."shipmentId" = ${shipments.id} AND p."eventType" IN ('SUBMITTED','LEGACY_CAPTURE') ORDER BY p.id DESC LIMIT 1) ELSE ${shipments.paymentProofUploadedAt} END ELSE NULL END`;
export function adminShipmentPredicate(input:AdminShipmentListInput) {
 return and(input.status ? eq(shipments.status,input.status) : undefined,input.search ? or(like(shipments.shipmentNo,`%${input.search}%`),like(shipments.recipientName,`%${input.search}%`)) : undefined,input.hasProof ? and(isNotNull(shipments.paymentProof),ne(shipments.paymentProof,"WALLET_PAY"),sql`${shipments.paymentProof} NOT LIKE 'ECPAY:%'`,sql`${shipments.paymentProof} NOT LIKE 'NEWEBPAY:%'`,sql`${shipments.paymentProof} NOT LIKE 'MANUAL:%'`) : undefined,input.onlinePayment ? and(isNotNull(shipments.paymentProof),or(sql`${shipments.paymentProof} LIKE 'ECPAY:%'`,sql`${shipments.paymentProof} LIKE 'NEWEBPAY:%'`)) : undefined);
}
export async function listAdminShipments(input:AdminShipmentListInput) {
 const db=await database(),where=adminShipmentPredicate(input),asOf=new Date();
 const reliable=sql<Date|null>`CASE WHEN ${shipmentWaitingSince} <= ${asOf} THEN ${shipmentWaitingSince} ELSE NULL END`;
 const data=await db.select({shipment:shipments,userName:users.name,userEmail:users.email,userMemberNo:users.memberNo,userPhone:users.phone,waitingSince:reliable}).from(shipments).leftJoin(users,eq(users.id,shipments.userId)).where(where).orderBy(...(input.sort === "waiting_oldest" ? [sql`${reliable} ASC NULLS LAST`,asc(shipments.id)] : [desc(shipments.createdAt),desc(shipments.id)])).limit(input.limit).offset((input.page-1)*input.limit);
 const [total]=await db.select({count:count()}).from(shipments).where(where);
 return {data:data.map(({shipment,waitingSince,...owner})=>({...shipment,...owner,waitingSince,waitingAgeSeconds:waitingSince ? Math.floor((asOf.getTime()-new Date(waitingSince).getTime())/1000) : null})),total:total.count,page:input.page,limit:input.limit};
}
