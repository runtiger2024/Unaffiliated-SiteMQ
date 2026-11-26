import type { Shipment } from '../../drizzle/schema';
import { readShipmentRewardSplit,exactRewardMoneyCents } from './agentRewardBusinessBridge';
import { assertSeaSettlementReady,calculateConfirmedSeaSettlement } from './seaExpressSettlement';
import type { ProtectionTrustedFreight } from '../../shared/transportProtectionCandidate';
import { ProtectionDraftError } from './transportProtectionDraft';
/** Backend-only helper: caller fetches original shipment with ownership/auth and frozen main
 * pricing snapshot. Never exposed as router payload, never totals minus guessed surcharges. */
function allocate(total:number,units:{unitId:string;ratedMainFreightCents:number}[]) {
  const sum=units.reduce((n,u)=>n+BigInt(u.ratedMainFreightCents),BigInt(0));
  if(sum===BigInt(0)&&total!==0)throw new ProtectionDraftError('UNKNOWN_SOURCE','零主運費不能推定低消或折扣分攤。');
  const rows=units.map(u=>({...u,amount:sum?BigInt(total)*BigInt(u.ratedMainFreightCents)/sum:BigInt(0),residue:sum?BigInt(total)*BigInt(u.ratedMainFreightCents)%sum:BigInt(0)}));
  let remaining=BigInt(total)-rows.reduce((n,u)=>n+u.amount,BigInt(0));rows.sort((a,b)=>a.residue>b.residue?-1:a.residue<b.residue?1:a.unitId.localeCompare(b.unitId));
  for(const row of rows)if(remaining>BigInt(0)){row.amount++;remaining--;}
  if(remaining!==BigInt(0))throw new ProtectionDraftError('UNKNOWN_SOURCE','主運費分攤不完整。');
  return new Map(rows.map(u=>[u.unitId,Number(u.amount)]));
}
export function protectionFreightFromConfirmedUnits(input:{shipmentId:string;ownerId:number;quoteRevision:number;sourceEventId:string;grossMainFreightCents:number;cashMainFreightCents:number;units:{unitId:string;ratedMainFreightCents:number}[]}):ProtectionTrustedFreight {
  const integer=(v:number)=>Number.isSafeInteger(v)&&v>=0;
  if(!Number.isSafeInteger(input.ownerId)||input.ownerId<1||!Number.isSafeInteger(input.quoteRevision)||input.quoteRevision<1||![input.shipmentId,input.sourceEventId,...input.units.map(u=>u.unitId)].every(v=>/^[A-Za-z0-9_-]{1,128}$/.test(v))||!integer(input.grossMainFreightCents)||!integer(input.cashMainFreightCents)||input.cashMainFreightCents>input.grossMainFreightCents||input.units.length<1||input.units.length>200||new Set(input.units.map(u=>u.unitId)).size!==input.units.length||!input.units.every(u=>integer(u.ratedMainFreightCents)))throw new ProtectionDraftError('UNKNOWN_SOURCE','原核定主運費、終包或折抵快照不完整。');
  const primary=allocate(input.grossMainFreightCents,input.units),netUnits=input.units.map(u=>({unitId:u.unitId,ratedMainFreightCents:primary.get(u.unitId)!})),points=allocate(input.grossMainFreightCents-input.cashMainFreightCents,netUnits);
  return {shipmentId:input.shipmentId,ownerId:input.ownerId,quoteRevision:input.quoteRevision,sourceEventId:input.sourceEventId,currency:'TWD',status:'CONFIRMED',units:netUnits.sort((a,b)=>a.unitId.localeCompare(b.unitId)).map(u=>({unitId:u.unitId,primaryFreightCents:u.ratedMainFreightCents,pointsDiscountCents:points.get(u.unitId)!,cashFreightCents:u.ratedMainFreightCents-points.get(u.unitId)!}))};
}
/** Sea snapshot validates original frozen packing/warehouse/measurements and replays only frozen
 * rates via existing reader. Non-sea without a confirmed FINAL-UNIT split stays UNKNOWN.
 * sourceEventId is the persisted original pricing/packing receipt ID supplied by backend getter. */
export function protectionFreightFromOriginalShipment(row:Shipment,sourceEventId:string):ProtectionTrustedFreight|null {
  const split=readShipmentRewardSplit(row);if(!split)return null;
  const sea=assertSeaSettlementReady(row);if(!sea)return null;
  const replay=calculateConfirmedSeaSettlement(sea.context,sea.packedUnits);
  return protectionFreightFromConfirmedUnits({shipmentId:`shipment_${row.id}`,ownerId:row.userId,quoteRevision:sea.packingVerification.confirmedRevision,sourceEventId,grossMainFreightCents:split.grossMainShippingMoneyCents,cashMainFreightCents:split.mainShippingMoneyCents,units:replay.breakdown.packages.map(u=>({unitId:String(u.id),ratedMainFreightCents:exactRewardMoneyCents(u.freight)}))});
}
