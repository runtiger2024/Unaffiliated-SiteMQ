import type { Invoice } from "../drizzle/schema";
export function publicInvoice(invoice:Invoice) {
  const message=invoice.status === "issued" && invoice.invoiceNumber ? "電子發票已開立" : invoice.status === "voided" ? "電子發票已作廢" : invoice.status === "allowance" ? "電子發票已有折讓紀錄" : invoice.status === "error" ? "發票結果待財務核對" : "發票處理中";
  const taxId=invoice.buyerIdentifier && !/^0+$/.test(invoice.buyerIdentifier) ? invoice.buyerIdentifier : null;
  return {id:invoice.id,orderNo:invoice.orderId,invoiceNumber:invoice.invoiceNumber,status:invoice.status,totalAmount:invoice.totalAmount,salesAmount:invoice.salesAmount,taxAmount:invoice.taxAmount,buyerIdentifier:taxId,buyerName:invoice.buyerName,invoiceDate:invoice.invoiceDate,updatedAt:invoice.updatedAt,customerMessage:message,customerNextAction:invoice.status === "error" ? "CONTACT_SUPPORT" as const : "NONE" as const,amount:invoice.totalAmount,taxId,invoiceTitle:invoice.buyerName,issuedAt:invoice.invoiceDate};
}

import { z } from "zod";
import { proofKeySchema } from "./paymentProof";
export const invoiceReviewInputSchema = z.object({ invoiceId:z.number().int().positive() }).strict();
export const invoiceRecordReviewSchema = z.object({ invoiceId:z.number().int().positive(), operationKey:proofKeySchema, expectedUpdatedAt:z.string().datetime(), reviewDigest:z.string().regex(/^[a-f0-9]{64}$/), expectedReviewRevision:z.number().int().nonnegative(), expectedOrderRevision:z.number().int().positive().nullable(), expectedIntentRevision:z.number().int().positive().nullable(), decision:z.enum(["CONFIRMED","HANDOFF"]), acknowledged:z.literal(true), reason:z.string().trim().min(1).max(500) }).strict();
export type InvoiceRecordReviewInput = z.infer<typeof invoiceRecordReviewSchema>;
export const invoiceAuditDetailsSchema = z.object({ version:z.literal(402), operationKey:proofKeySchema, invoiceId:z.number().int().positive(), business:z.enum(["MALL","SHIPMENT","LEGACY"]), originalKey:z.string().min(1).max(64), action:z.enum(["HANDOFF","CONFIRMED","ISSUE","LOOKUP"]), result:z.enum(["RECORDED","STARTED","ISSUED","VOIDED","UNKNOWN","REJECTED"]), requestHash:z.string().regex(/^[a-f0-9]{64}$/), reviewRevision:z.number().int().nonnegative().optional(), reason:z.string().max(500).optional() }).strict();
export function invoiceFaceItems(value:unknown) {
  if(!Array.isArray(value))return [];
  return value.map(v=>{const r=v && typeof v === "object" ? v as Record<string,unknown> : {};return {description:typeof r.description === "string" ? r.description : null,quantity:typeof r.quantity === "number" && Number.isFinite(r.quantity) ? r.quantity : null,unitPrice:typeof r.unitPrice === "string" || typeof r.unitPrice === "number" ? r.unitPrice : null,amount:typeof r.amount === "string" || typeof r.amount === "number" ? r.amount : null};});
}
export function adminInvoice(invoice:Invoice) {return {...publicInvoice(invoice),buyerEmail:invoice.buyerEmail,items:invoiceFaceItems(invoice.items)};}
