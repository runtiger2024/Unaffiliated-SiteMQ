import type { resolveV402CentralDelivery } from './v402CentralDelivery';
/** Server-resolved original geography/rate. No address/customer PII, no lookup/reprice.
 * Hash revision retained separately; numeric legacy configRevision unknown stays null. */
export function originalRemoteSnapshot(remote:Awaited<ReturnType<typeof resolveV402CentralDelivery>>,cbm:number|null,fee:number|null) {
 return {areaName:remote.deliveryLocationName,resolutionStatus:remote.requiresConfirmation?'PENDING':'CONFIRMED',level:null,matchedRuleId:null,configRevision:null,configRevisionHash:remote.configRevision,estimatedCbm:cbm,ratePerCbm:remote.deliveryLocationRate,estimatedFee:fee,quoteStatus:fee===null?'pending':'confirmed',customerQuote:fee,source:remote.source};
}
