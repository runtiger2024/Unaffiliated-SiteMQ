import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";
import { users } from "../../drizzle/schema";
import { withSeaExpressFinancialTransaction, readSeaExpressInvoiceCheckoutProjectionTx, type SeaFinancialContext } from "./seaExpressFinancialGuard";
import { warehouseDigest, type StoredWarehouseQuote } from "./warehouseOperations";
import { checkoutDecimalToCents } from "./checkoutTotals";
import { calculateConfirmedSeaSettlement } from "./seaExpressSettlement";

export interface SeaInvoiceProjectionRequest { shipmentId: number; expectedRevision?: number; expectedQuoteRevision?: number; expectedQuoteDigest?: string }
const conflict = (message: string): never => { throw new TRPCError({ code: "CONFLICT", message }); };
const obj = (v: unknown): Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
/** Narrow warehouse read adapter. Uses the existing parent shipment lock and same
 * transaction; no nested warehouse transaction, receipts, notifications or IO. */
export async function readCurrentSeaInvoiceQuoteTx(c: SeaFinancialContext) {
  const saved = obj(obj(c.shipment.breakdownJson).warehouseQuote);
  const present = (await c.tx.execute(sql`SELECT to_regclass('public.warehouse_operations') AS relation`)).rows[0] as { relation: string | null };
  if (!present?.relation) { if (Object.keys(saved).length) return conflict("SEA_CURRENT_QUOTE_REQUIRED"); return null; }
  const rows = (await c.tx.execute(sql`SELECT owner_id, dto FROM public.warehouse_operations WHERE kind='QUOTE' AND shipment_id=${c.shipment.id} ORDER BY (dto->'dto'->>'quoteRevision')::integer DESC LIMIT 2 FOR SHARE`)).rows;
  if (!Object.keys(saved).length) { if (rows.length) return conflict("SEA_QUOTE_SNAPSHOT_REQUIRED"); return null; }
  if (!rows.length) return conflict("SEA_CURRENT_QUOTE_REQUIRED");
  const row = rows[0] as { owner_id: number; dto: StoredWarehouseQuote };
  const q = row.dto?.dto;
  if (!q || row.owner_id !== c.shipment.userId || q.shipmentId !== c.shipment.id || q.state !== "ACCEPTED" || saved.state !== "ACCEPTED" || saved.acceptedBy !== c.shipment.userId || q.quoteRevision !== saved.quoteRevision || q.digest !== saved.digest || !/^[a-f0-9]{64}$/.test(q.digest) || q.shipmentRevision + 1 !== c.identity.confirmedRevision || !q.acceptedAt || !Number.isFinite(Date.parse(q.acceptedAt)) || typeof saved.acceptedAt !== "string" || !Number.isFinite(Date.parse(saved.acceptedAt))) return conflict("SEA_CURRENT_QUOTE_MISMATCH");
  if (rows[1] && (rows[1] as typeof row).dto?.dto?.quoteRevision === q.quoteRevision) return conflict("SEA_QUOTE_MULTIPLICITY_CONFLICT");
  const digest = warehouseDigest({ ...q, state: "AWAITING_ACCEPTANCE", acceptedAt: null, digest: undefined, settlement: row.dto.settlement });
  const gross = checkoutDecimalToCents(String(c.settlement.finalTotal));
  const replay = calculateConfirmedSeaSettlement(c.settlement.context, c.settlement.packedUnits);
  if (digest !== q.digest || !Number.isSafeInteger(q.totalMoneyCents) || BigInt(q.totalMoneyCents) !== gross || checkoutDecimalToCents(String(row.dto.settlement.totalCost)) !== gross || warehouseDigest(row.dto.settlement.breakdown) !== warehouseDigest(replay.breakdown)) return conflict("SEA_QUOTE_AMOUNT_OR_SNAPSHOT_MISMATCH");
  return { quoteRevision: q.quoteRevision, digest: q.digest, confirmedRevision: c.identity.confirmedRevision };
}
/** Caller is always the server-resolved MEMBER. Admin/provider roles cannot be
 * selected in a request. This route cannot reserve, dispatch or debit anything. */
export async function readSeaExpressInvoiceAppProjection(input: SeaInvoiceProjectionRequest, userId: number) {
  if (!Number.isSafeInteger(userId) || userId < 1) throw new TRPCError({ code: "UNAUTHORIZED" });
  const result = await withSeaExpressFinancialTransaction({ relatedType: "shipment", relatedId: input.shipmentId }, { role: "MEMBER", id: userId }, async c => {
    const [user] = await c.tx.select({ id: users.id, isActive: users.isActive }).from(users).where(eq(users.id, userId)).for("share");
    if (!user?.isActive) throw new TRPCError({ code: "UNAUTHORIZED", message: "SEA_MEMBER_INACTIVE" });
    if (input.expectedRevision !== undefined && input.expectedRevision !== c.shipment.revision) return conflict("SEA_SHIPMENT_REVISION_STALE");
    const quote = await readCurrentSeaInvoiceQuoteTx(c);
    if (input.expectedQuoteRevision !== undefined && input.expectedQuoteRevision !== quote?.quoteRevision || input.expectedQuoteDigest !== undefined && input.expectedQuoteDigest !== quote?.digest) return conflict("SEA_QUOTE_REVISION_STALE");
    const projection = await readSeaExpressInvoiceCheckoutProjectionTx(c);
    return { ...projection, quote, amountPolicy: "ACTUAL_PAID_AFTER_OFFSETS" as const, pointsUnit: "HISTORICAL_SNAPSHOT" as const,
      provider: { fractionalCapability: "UNCONFIRMED" as const, dispatchAllowed: false as const, reason: BigInt(projection.totals.invoiceAmountCents) % 100n ? "SEA_INVOICE_FRACTIONAL_PRECISION_REQUIRED" : "READ_ONLY_PROJECTION" } };
  });
  if (!result.handled) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "SEA_MEASURED_SNAPSHOT_REQUIRED" });
  return result.value;
}
