import type { Shipment } from "../../drizzle/schema";
import { shipmentCustomerGuidance } from "../../shared/shipmentCustomerGuidance";
import { assertSeaSettlementReady } from "./seaExpressSettlement";
import { customerFeeSummary, savedMoney } from "../../shared/customerFeeSummary";
import { shipmentFeeDocument } from "../../shared/customerFeeDocument";
const privateJSONKeys=new Set(["note","reason","metadata","source","actorUserId","actor","adminNote","warehouseRemark","feeAdjustNote","returnReason","snapshotHash","rateVersion","pricingVersion","warehouseSnapshot","packingVerification","frozenRules","rulesSnapshot","context","originalSources","sourceManifest","sourceFingerprint","sourceOrderId","sourceOrderItemId","createRequestHash","requestHash","operationKey"]);
function safeBusinessJSON(value:unknown):unknown {
  if(Array.isArray(value)) return value.map(safeBusinessJSON);
  if(value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([k]) => !privateJSONKeys.has(k)).map(([k,v]) => [k,safeBusinessJSON(v)]));
  return value;
}
export function publicShipmentRow<T extends Shipment>(shipment:T) {
  const {adminNote,feeAdjustNote,returnReason,note,breakdownJson,sourceOrderId,sourceOrderItemId,appRequestKey,completionRequestKey,completedBy,completedByRole,...safe}=shipment;
  let packingRequired=false,verified:ReturnType<typeof assertSeaSettlementReady>=null;try{verified=assertSeaSettlementReady(shipment);}catch{packingRequired=true;}
  // The frozen writers/payment basis store totalCost EXCLUDING paymentSurcharge.
  // Do not reprice: add the two saved amounts once, preserving unknown/null.
  const savedTotal = savedMoney(shipment.totalCost), handling = shipment.paymentSurcharge === undefined ? 0 : savedMoney(shipment.paymentSurcharge);
  const payable = savedTotal === null || handling === null ? null : Math.round((savedTotal + handling) * 100) / 100;
  const breakdown = typeof breakdownJson === "object" && breakdownJson !== null && !Array.isArray(breakdownJson) ? breakdownJson as Record<string, unknown> : null;
  const handlingLabels = new Set(["已收取手續費", "線上支付手續費", "金流手續費", "手續費"]);
  const feeBreakdown = breakdown && Array.isArray(breakdown.surcharges) ? {...breakdown,surcharges:breakdown.surcharges.filter(item => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return true;
    const row = item as Record<string, unknown>;
    return !(handling !== null && handlingLabels.has(String(row.name)) && savedMoney(row.amount) === handling);
  })} : breakdownJson;
  return {...safe,note:null,adminNote:null,feeAdjustNote:null,returnReason:null,sourceOrderId:null,sourceOrderItemId:null,appRequestKey:null,completionRequestKey:null,completedBy:null,completedByRole:null,breakdownJson:safeBusinessJSON(breakdownJson) as typeof breakdownJson,
    customerFeeSummary:customerFeeSummary({phase:packingRequired ? "packing_required" : verified ? "confirmed" : "recorded",breakdown:feeBreakdown,total:payable,paymentSurcharge:shipment.paymentSurcharge,pointsDiscount:shipment.pointsDiscount}),
    customerFeeDocument:shipmentFeeDocument(shipment.shipmentNo,verified?.packingVerification.measuredAt),
    customerGuidance:shipmentCustomerGuidance({status:shipment.status,packingRequired,proofSubmitted:shipment.status === "AWAITING_REVIEW" && typeof shipment.paymentProof === "string" && shipment.paymentProof.startsWith("https://"),trackingNumber:shipment.trackingNumberTW,completedAt:shipment.completedAt})};
}
