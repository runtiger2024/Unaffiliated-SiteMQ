import {describe,it,expect,vi} from 'vitest';
vi.mock('pg',()=>({Pool:class{constructor(){throw new Error('DATABASE_MUST_BE_EXPLICIT_SYNTHETIC');}}}));
import {calculateShipmentCost} from './routers/shipments';
import {DEFAULT_RATE_CONFIG,normalizeRateConfig,type MembershipFreightPricing} from './services/pricing';
import {createSeaSettlementContext,calculateConfirmedSeaSettlement,readSeaSettlementContext} from './services/seaExpressSettlement';
import type {ShipmentAdditionalService} from './services/transportProtectionService';
const benefit={membershipId:'11111111-1111-4111-8111-111111111111',configRevision:'synthetic-frozen-v1',startsAt:'2026-12-01T00:00:00.000Z',endsAt:'2027-12-01T00:00:00.000Z',discountBps:1250,referralMultiplierBps:17500,evidenceReference:'synthetic-receipt',snapshotHash:'a'.repeat(64)};
const pricing:MembershipFreightPricing={version:1,unit:'TWD_CENTS',ordinaryDiscountBps:0,benefit};
const rates=normalizeRateConfig({...DEFAULT_RATE_CONFIG,categories:{...DEFAULT_RATE_CONFIG.categories,general:{...DEFAULT_RATE_CONFIG.categories.general,weightRate:20,volumeRate:100}},constants:{...DEFAULT_RATE_CONFIG.constants,MINIMUM_CHARGE:5000}});
const boxes=[{id:1,billingCategory:'general',trackingNumber:'SYNTHETIC',productName:'合成商品',arrivedBoxesJson:[{type:'general',boxNumber:1,length:30,width:30,height:30,weight:100}]}];
const protection=():ShipmentAdditionalService=>({id:'9',name:'運輸保障',price:0,transportProtection:{kind:'TRANSPORT_PROTECTION_V1',config:{version:1,serviceItemId:9,rateBps:500,basis:'BASIC_FREIGHT',rounding:'TWD_HALF_UP',termsVersion:'1',termsText:'合成測試條款'}}});
describe('membership upstream real shipment pricing (never cashier repricing)',()=>{
 it('discounts only trusted pure main freight, preserves min/remote/overweight/services/protection bases',()=>{
  const old=calculateShipmentCost(boxes,rates,1800,1,undefined,[{id:'8',name:'合成附加',price:50},protection()]);
  const value=calculateShipmentCost(boxes,rates,1800,1,undefined,[{id:'8',name:'合成附加',price:50},protection()],pricing);
  expect(value.breakdown.subtotal).toBe(2000);expect(value.totalCost).toBe(old.totalCost!-250);expect(value.breakdown.minChargeDiff).toBe(3000);expect(value.additionalServicesCost).toBe(old.additionalServicesCost);
  expect(value.breakdown.transportProtectionService).toEqual(old.breakdown.transportProtectionService);expect(value.breakdown.transportProtectionService.feeMoneyCents).toBe(10000);
  expect(value.breakdown.businessMembershipPricing).toMatchObject({eligibleMainCents:200000,additionalDiscountCents:25000,benefit:{configRevision:'synthetic-frozen-v1'}});
  expect(value.breakdown.surcharges.filter((x:any)=>x.amount>0)).toEqual(old.breakdown.surcharges.filter((x:any)=>x.amount>0));
 });
 it('uses better ordinary benefit without stacking; disabled/null entitlement preserves legacy total',()=>{
  const ordinary=calculateShipmentCost(boxes,rates,1800,0.8,undefined,[protection()]);
  const value=calculateShipmentCost(boxes,rates,1800,0.8,undefined,[protection()],{...pricing,ordinaryDiscountBps:2000});
  expect(value.totalCost).toBe(ordinary.totalCost);expect(value.breakdown.businessMembershipPricing.additionalDiscountCents).toBe(0);
  expect(calculateShipmentCost(boxes,rates,1800,0.8,undefined,[protection()],{...pricing,ordinaryDiscountBps:2000,benefit:null}).totalCost).toBe(ordinary.totalCost);
 });
 it('upgrades only main freight difference to better paid rate, not a second percentage',()=>{
  const old=calculateShipmentCost(boxes,rates,1800,0.9);const value=calculateShipmentCost(boxes,rates,1800,0.9,undefined,[],{...pricing,ordinaryDiscountBps:1000});
  expect(value.totalCost).toBe(old.totalCost!-50);expect(value.breakdown.businessMembershipPricing.additionalDiscountCents).toBe(5000);
 });
 it('never invents eligible main freight from legacy totalCalculatedFee',()=>{
  const legacy=[{...boxes[0],arrivedBoxesJson:[],totalCalculatedFee:2000}];
  const old=calculateShipmentCost(legacy,rates,0,1),value=calculateShipmentCost(legacy,rates,0,1,undefined,[],pricing);expect(value.totalCost).toBe(old.totalCost);expect(value.breakdown.businessMembershipPricing).toBeUndefined();
 });
 it('new sea draft freezes entitlement; final packed pricing replays same snapshot after plan changes/expiry',()=>{
  const r=normalizeRateConfig({...DEFAULT_RATE_CONFIG,categories:{...DEFAULT_RATE_CONFIG.categories,express:{name:'海快',description:'合成',pricingMode:'sea_express',weightRate:52,volumeRate:52}},seaExpress:{...DEFAULT_RATE_CONFIG.seaExpress,minimumCharge:1000}});
  const packages=[{...boxes[0],billingCategory:'express',arrivedBoxesJson:[{type:'express',boxNumber:1,length:30,width:30,height:30,weight:8}]}];
  const c=createSeaSettlementContext(packages as any,r,1800,1,undefined,[protection()])!;const units=[{id:'A',packingUnit:'final_packed_unit' as const,measurementStatus:'measured' as const,length:30,width:30,height:30,weight:8,sources:[{packageId:1,sourceBoxNumber:1}]}];
  const old=calculateConfirmedSeaSettlement(c,units);c.membershipPricing=structuredClone(pricing);const result=calculateConfirmedSeaSettlement(c,units);
  const expected=Math.round(old.breakdown.subtotal*100*1250/10000)/100;expect(result.totalCost).toBe(old.totalCost-expected);
  expect(result.breakdown.transportProtectionService).toEqual(old.breakdown.transportProtectionService);expect(result.breakdown.minChargeDiff).toBe(old.breakdown.minChargeDiff);expect(result.breakdown.remoteFee).toBe(old.breakdown.remoteFee);expect(result.breakdown.totalDeliveryFee).toBe(old.breakdown.totalDeliveryFee);
  const read=readSeaSettlementContext(JSON.parse(JSON.stringify(result.breakdown)))!;expect(calculateConfirmedSeaSettlement(read,units)).toEqual(result);
  expect(result.breakdown.businessMembershipPricing?.benefit.configRevision).toBe('synthetic-frozen-v1');
 });
});
