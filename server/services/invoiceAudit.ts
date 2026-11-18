import { and, asc, eq, inArray } from "drizzle-orm";
import { activityLogs } from "../../drizzle/schema";
import { invoiceAuditDetailsSchema } from "../../shared/invoiceReview";
import type { z } from "zod";
import type { Reader, Tx } from "./mallCore";
export const invoiceAuditActions=["INVOICE_REVIEW_HANDOFF","INVOICE_REVIEW_CONFIRMED","INVOICE_ATTEMPT_STARTED","INVOICE_ATTEMPT_FINISHED"];
export async function readInvoiceAudit(tx:Reader, invoiceId:number) {
  const rows=await tx.select({id:activityLogs.id,action:activityLogs.action,details:activityLogs.details,userId:activityLogs.userId,createdAt:activityLogs.createdAt}).from(activityLogs).where(and(eq(activityLogs.targetId,String(invoiceId)),inArray(activityLogs.action,invoiceAuditActions))).orderBy(asc(activityLogs.createdAt),asc(activityLogs.id));
  return rows.flatMap(row=>{let value:unknown;try{value=JSON.parse(row.details ?? "");}catch{return [];}const parsed=invoiceAuditDetailsSchema.safeParse(value);if(!parsed.success || parsed.data.invoiceId !== invoiceId || row.action !== (parsed.data.action === "HANDOFF" ? "INVOICE_REVIEW_HANDOFF" : parsed.data.action === "CONFIRMED" ? "INVOICE_REVIEW_CONFIRMED" : parsed.data.result === "STARTED" ? "INVOICE_ATTEMPT_STARTED" : "INVOICE_ATTEMPT_FINISHED"))return [];return [{id:row.id,action:row.action,createdAt:row.createdAt,actorId:row.userId,details:parsed.data}];});
}
export async function appendInvoiceAudit(tx:Tx,actorId:number,details:z.infer<typeof invoiceAuditDetailsSchema>) {
  const d=invoiceAuditDetailsSchema.parse(details);
  const action=d.action === "HANDOFF" ? "INVOICE_REVIEW_HANDOFF" : d.action === "CONFIRMED" ? "INVOICE_REVIEW_CONFIRMED" : d.result === "STARTED" ? "INVOICE_ATTEMPT_STARTED" : "INVOICE_ATTEMPT_FINISHED";
  const [row]=await tx.insert(activityLogs).values({userId:actorId,userEmail:"",action,targetId:String(d.invoiceId),details:JSON.stringify(d)}).returning({id:activityLogs.id});
  if(!row)throw new Error("發票核對記錄未保存");return row.id;
}
