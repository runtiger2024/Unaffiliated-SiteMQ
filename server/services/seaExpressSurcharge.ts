import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { shipmentStatusEvents, systemSettings, type Payment, type Shipment } from "../../drizzle/schema";
import type { ShipmentTx } from "./shipmentCompletion";
import type { SeaFinancialIdentity, SeaPaymentGateway } from "./seaExpressFinancialGuard";
import { checkoutCentsToDecimal, checkoutDecimalToCents } from "./checkoutTotals";
import { decimalUnits, unitsDecimal } from "../../shared/mallV397Pricing";
import { pointsHash } from "./shipmentPointsMath";
import { parseClientPaymentFeatureFlags } from "./clientFeatureFlags";

export const SEA_SURCHARGE_SLOT = "sea_canonical_surcharge_v2";
export const seaSurchargeHash = (value:unknown):string => pointsHash(value);
const fail = (message: string): never => { throw new TRPCError({ code: "PRECONDITION_FAILED", message }); };
export interface SeaSurchargeReceipt {
  version: 1; policy: "SEA_CANONICAL_PAYMENT_PLUS_FEE"; identityVersion: 2;
  shipmentId: number; userId: number; paymentId: number; revision: number; expectedRevision: number;
  confirmedRevision: number; snapshotHash: string;
  baseNetCents: string; handlingFeeCents: string; totalPaidCents: string;
  operationKey: string; requestHash: string; requestPayload: Record<string,unknown>; originalPaymentIntentKey: string;
  merchantTradeNo: string; gateway: SeaPaymentGateway; paymentMethod: Payment["paymentMethod"];
  rate: string; configHash: string; quoteRevision: number | null; quoteDigest: string | null;
  fundingReceiptHash?: string;
  merchantAlias?: {version:1;paymentId:number;shipmentId:number;userId:number;expectedRevision:number;originalMerchantTradeNo:string;providerMerchantTradeNo:string;originalAmountCents:string;originalSnapshotHash:string};
  originalIdentity: SeaFinancialIdentity;
  receiptHash: string;
}
export function seaSurchargeReceiptHash(r: Omit<SeaSurchargeReceipt, "receiptHash">): string { return seaSurchargeHash(r); }
export function seaSurchargeRequestHash(r: Pick<SeaSurchargeReceipt,"shipmentId"|"userId"|"operationKey"|"merchantTradeNo"|"gateway"|"paymentMethod"|"requestPayload">): string {
  return seaSurchargeHash({ shipmentId:r.shipmentId, userId:r.userId, operationKey:r.operationKey, merchantTradeNo:r.merchantTradeNo, gateway:r.gateway, paymentMethod:r.paymentMethod,requestPayload:r.requestPayload });
}
export function seaSurchargeIdentity(base: SeaFinancialIdentity, r: SeaSurchargeReceipt): SeaFinancialIdentity {
  return { ...base, amount: checkoutCentsToDecimal(BigInt(r.totalPaidCents)), paymentIdentityVersion: 2, surchargeReceiptHash: r.receiptHash };
}
/** Only feature_config fee fields are read, never provider credentials or a client rate.
 * Same whole-TWD half-up rule as original shipment checkout, using exact integer math. */
export async function readSeaSurchargePolicyTx(tx: ShipmentTx, gateway: SeaPaymentGateway, baseNetCents: bigint) {
  if (gateway === "transfer") return { rate: "0.000000", handlingFeeCents: "0", configHash: createHash("sha256").update("SEA_BANK_TRANSFER_ZERO_FEE_V1").digest("hex") };
  const rows = await tx.select().from(systemSettings).where(eq(systemSettings.key,"feature_config")).for("share");
  if (rows.length !== 1) return fail("SEA_SURCHARGE_SERVER_CONFIG_REQUIRED");
  let value: unknown = rows[0].value;
  if (typeof value === "string") { try { value = JSON.parse(value); } catch { return fail("SEA_SURCHARGE_SERVER_CONFIG_INVALID"); } }
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail("SEA_SURCHARGE_SERVER_CONFIG_INVALID");
  const config = value as Record<string,unknown>, flags = parseClientPaymentFeatureFlags(config);
  if (!flags[`${gateway}Enabled`]) return fail("SEA_SURCHARGE_GATEWAY_DISABLED");
  const raw = config[`${gateway}FeeRate`];
  if (typeof raw !== "string" && (typeof raw !== "number" || !Number.isFinite(raw))) return fail("SEA_SURCHARGE_SERVER_RATE_REQUIRED");
  let units: bigint;
  try { units = decimalUnits(String(raw),6,6); } catch { return fail("SEA_SURCHARGE_SERVER_RATE_INVALID"); }
  if (units < 0n || units > 1000000n) return fail("SEA_SURCHARGE_SERVER_RATE_INVALID");
  const rate = unitsDecimal(units,6), handlingFeeCents = (((baseNetCents * units + 50000000n) / 100000000n) * 100n).toString();
  checkoutCentsToDecimal(baseNetCents + BigInt(handlingFeeCents));
  return { rate, handlingFeeCents, configHash: seaSurchargeHash({gateway,rate,updatedAt:rows[0].updatedAt.toISOString()}) };
}
/** Original parent lock is already held. This immutable event is not payment proof.
 * v1 cash evidence may NOT be reinterpreted as v2 funding; the caller keeps that gate. */
export async function readVerifiedSeaSurchargeTx(tx: ShipmentTx, shipment: Shipment, ps: readonly Payment[], base: SeaFinancialIdentity): Promise<SeaSurchargeReceipt | null> {
  const rows = await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,shipment.id),eq(shipmentStatusEvents.dedupeKey,SEA_SURCHARGE_SLOT))).for("update");
  if (!rows.length) return null;
  if (rows.length !== 1) return fail("SEA_SURCHARGE_RECEIPT_MULTIPLICITY");
  const e=rows[0], r=e.metadata as unknown as SeaSurchargeReceipt;
  const { receiptHash, ...body } = r ?? {} as SeaSurchargeReceipt;
  if (!r || e.action!=="SEA_CANONICAL_SURCHARGE" || e.source!=="sea_financial_guard" || e.userId!==shipment.userId || e.shipmentRevision!==r.revision || e.actorUserId!==shipment.userId || r.version!==1 || r.policy!=="SEA_CANONICAL_PAYMENT_PLUS_FEE" || r.identityVersion!==2 || r.shipmentId!==shipment.id || r.userId!==shipment.userId || r.confirmedRevision!==base.confirmedRevision || r.snapshotHash!==base.snapshotHash || !Number.isSafeInteger(r.revision) || !Number.isSafeInteger(r.expectedRevision) || r.expectedRevision<base.confirmedRevision || r.revision<r.expectedRevision || r.revision>r.expectedRevision+1 || r.revision<base.confirmedRevision || r.revision>shipment.revision || !/^[A-Za-z0-9_-]{8,128}$/.test(r.operationKey) || r.requestHash!==seaSurchargeRequestHash(r) || !/^[a-f0-9]{64}$/.test(r.configHash) || receiptHash!==seaSurchargeReceiptHash(body) || seaSurchargeHash(r.originalIdentity)!==seaSurchargeHash(base)) return fail("SEA_SURCHARGE_RECEIPT_INVALID");
  try {
    if (![r.baseNetCents,r.handlingFeeCents,r.totalPaidCents].every(v=>typeof v==="string" && /^(0|[1-9]\d{0,11})$/.test(v))) return fail("SEA_SURCHARGE_RECEIPT_AMOUNT_INVALID");
    const b=BigInt(r.baseNetCents), fee=BigInt(r.handlingFeeCents), total=BigInt(r.totalPaidCents), rate=decimalUnits(r.rate,6,6);
    if (rate<0n || rate>1000000n || b!==checkoutDecimalToCents(base.amount) || total!==b+fee || checkoutDecimalToCents(String(shipment.paymentSurcharge??"0"))!==fee || (r.gateway==="transfer" ? fee!==0n || rate!==0n : fee!==((b*rate+50000000n)/100000000n)*100n)) return fail("SEA_SURCHARGE_RECEIPT_AMOUNT_INVALID");
    checkoutCentsToDecimal(total);
  } catch { return fail("SEA_SURCHARGE_RECEIPT_AMOUNT_INVALID"); }
  const p=ps[0];
  if (ps.length!==1 || !p || p.id!==r.paymentId || p.userId!==r.userId || p.relatedType!=="shipment" || p.relatedId!==r.shipmentId || p.merchantTradeNo!==r.merchantTradeNo || p.paymentMethod!==r.paymentMethod || p.paymentGateway!==r.gateway || checkoutDecimalToCents(p.amount).toString()!==r.totalPaidCents || r.originalPaymentIntentKey!==`sea_fin_payment_${p.id}` || r.fundingReceiptHash!==((shipment.breakdownJson as any)?.seaFunding?.receiptHash)) return fail("SEA_SURCHARGE_PAYMENT_IDENTITY_MISMATCH");
  if(r.merchantAlias){
    const a=r.merchantAlias, f=(shipment.breakdownJson as any)?.seaFunding;
    if(a.version!==1||a.paymentId!==p.id||a.shipmentId!==shipment.id||a.userId!==shipment.userId||a.expectedRevision!==r.expectedRevision||a.originalMerchantTradeNo!==`TRANSFER-${shipment.shipmentNo}`||a.providerMerchantTradeNo!==r.merchantTradeNo||r.merchantTradeNo!==`RPAPP${p.id.toString(36).toUpperCase()}`||r.gateway==='transfer'||a.originalAmountCents!==(f?.grossCents??r.baseNetCents)||a.originalSnapshotHash!==(f?.originalSnapshotHash??base.snapshotHash))return fail("SEA_SURCHARGE_MERCHANT_ALIAS_INVALID");
  }
  return r;
}
