import {describe,it,expect,vi,beforeEach} from "vitest";
import crypto from "node:crypto";
const forbidden=vi.hoisted(()=>({fail:()=>{throw Error("UNMOCKED_DB_FORBIDDEN");}}));
vi.mock("./db",()=>({getPaymentById:forbidden.fail,withTransaction:forbidden.fail,getDb:forbidden.fail}));
vi.mock("pg",()=>({Pool:forbidden.fail}));
import {createNewebpayRefundProvider,newebpayRefundCheckCode,newebpayRefundCheckValue,parseNewebpayRefundQuery,selectNewebpayRefundAction,matchNewebpayRefundCompletion,type NewebpayRefundSnapshot} from "./services/newebpayRefund";
import {createNewebpayRefundAdminService} from "./services/newebpayRefundAdmin";
import {createPaymentRefundService,readPaymentRefundJournal,type PaymentRefundDependencies,type RefundContext} from "./services/paymentRefund";
import {makeShipmentRewardSplit} from "./services/agentRewardBusinessBridge";
import type {Payment,Shipment} from "../drizzle/schema";
const config={merchantId:"MS12345678",hashKey:"k".repeat(32),hashIV:"v".repeat(16),mode:"test"};
const identity={merchantTradeNo:"SYNTH_ORDER_01",tradeNo:"26121312345678901",paidMoneyCents:206000};
function raw(over:Record<string,unknown>={}) {return JSON.stringify({Status:"SUCCESS",Result:{MerchantID:config.merchantId,MerchantOrderNo:identity.merchantTradeNo,TradeNo:identity.tradeNo,Amt:2060,PaymentType:"CREDIT",PaymentMethod:"CREDIT",TradeStatus:"1",CloseStatus:"3",CloseAmt:"2060",BackStatus:"0",BackBalance:"2060",Inst:"0",CheckCode:newebpayRefundCheckCode(config,identity),Card6No:"SHOULD_NOT_PERSIST",...over}});}
const before=()=>parseNewebpayRefundQuery(raw(),true,config,identity);
const after=()=>parseNewebpayRefundQuery(raw({TradeStatus:"6",BackStatus:"3",BackBalance:"0"}),true,config,identity);
describe("NewebPay original refund official contract with fake external transport",()=>{
 it("request and response checksum prefixes are distinct official sorted forms",()=>{
  const sha=(s:string)=>crypto.createHash("sha256").update(s).digest("hex").toUpperCase();
  expect(newebpayRefundCheckValue(config,identity)).toBe(sha(`IV=${config.hashIV}&Amt=2060&MerchantID=MS12345678&MerchantOrderNo=SYNTH_ORDER_01&Key=${config.hashKey}`));
  expect(newebpayRefundCheckCode(config,identity)).toBe(sha(`HashIV=${config.hashIV}&Amt=2060&MerchantID=MS12345678&MerchantOrderNo=SYNTH_ORDER_01&TradeNo=26121312345678901&HashKey=${config.hashKey}`));
 });
 it.each(["MerchantID","MerchantOrderNo","TradeNo","Amt","CheckCode","PaymentType"])("rejects mismatched %s",key=>{expect(()=>parseNewebpayRefundQuery(raw({[key]:key==="Amt"?2059:"FOREIGN"}),true,config,identity)).toThrow();});
 it("discards all card and buyer fields",()=>{expect(JSON.stringify(before())).not.toContain("SHOULD_NOT_PERSIST");expect(before()).not.toHaveProperty("Card6No");});
 it("selects full uncaptured cancellation and processing/completed capture refunds",()=>{
  expect(selectNewebpayRefundAction(before(),206000,0)).toBe("REFUND_CAPTURE");
  expect(selectNewebpayRefundAction({...before(),closeStatus:"2"},206000,0)).toBe("REFUND_CAPTURE");
  expect(selectNewebpayRefundAction({...before(),closeStatus:"0",closeMoneyCents:0},206000,0)).toBe("CANCEL_AUTHORIZATION");
 });
 it.each(["1","4"])("capture status %s cannot silently trigger another mutation",closeStatus=>expect(()=>selectNewebpayRefundAction({...before(),closeStatus},206000,0)).toThrow());
 it("blocks partial/full remainder mismatch and pending refund history",()=>{expect(()=>selectNewebpayRefundAction(before(),10000,0)).toThrow();expect(()=>selectNewebpayRefundAction({...before(),backStatus:"1"},206000,0)).toThrow();});
 it("refund acceptance or processing is not financial success",()=>{expect(matchNewebpayRefundCompletion(before(),{...after(),backStatus:"1"},"REFUND_CAPTURE",206000)).toBe(false);expect(matchNewebpayRefundCompletion(before(),after(),"REFUND_CAPTURE",206000)).toBe(true);});
 it("environment switch or foreign completion cannot reconcile original refund",()=>{expect(matchNewebpayRefundCompletion(before(),{...after(),mode:"production"},"REFUND_CAPTURE",206000)).toBe(false);expect(matchNewebpayRefundCompletion(before(),{...after(),tradeNo:"999"},"REFUND_CAPTURE",206000)).toBe(false);});
 it("merchant mode changes before dispatch are refused without transport",async()=>{let calls=0;const p=createNewebpayRefundProvider({...config,mode:"production"},{async post(){calls++;throw Error("FORBIDDEN");}});await expect(p.dispatch(identity,206000,{version:1,actorId:9,action:"REFUND_CAPTURE",before:before()})).rejects.toThrow("RESERVED_ACTION");expect(calls).toBe(0);});
 it("AES Close request contains both identities CloseType2 and no Cancel",async()=>{
  const calls:{url:string;p:Record<string,string>}[]=[];
  const provider=createNewebpayRefundProvider(config,{async post(url,p){calls.push({url,p});return {ok:true,raw:url.endsWith("QueryTradeInfo")?raw({TradeStatus:"6",BackStatus:"3",BackBalance:"0"}):JSON.stringify({Status:"SUCCESS",Result:{MerchantID:config.merchantId,MerchantOrderNo:identity.merchantTradeNo,TradeNo:identity.tradeNo,Amt:2060}})};}});
  const result=await provider.dispatch(identity,206000,{version:1,actorId:9,action:"REFUND_CAPTURE",before:before()});
  expect(result.outcome).toBe("SUCCESS");expect(calls).toHaveLength(2);expect(calls[0].url).toBe("https://ccore.newebpay.com/API/CreditCard/Close");
  const d=crypto.createDecipheriv("aes-256-cbc",Buffer.from(config.hashKey),Buffer.from(config.hashIV));const plaintext=Buffer.concat([d.update(Buffer.from(calls[0].p.PostData_,"hex")),d.final()]).toString();const p=new URLSearchParams(plaintext);
  expect(p.get("CloseType")).toBe("2");expect(p.has("Cancel")).toBe(false);expect(p.get("TradeNo")).toBe(identity.tradeNo);expect(p.get("MerchantOrderNo")).toBe(identity.merchantTradeNo);expect(p.get("Amt")).toBe("2060");
 });
 it("mutation timeout still queries once and never repeats the mutation",async()=>{
  const calls:string[]=[];const provider=createNewebpayRefundProvider(config,{async post(url){calls.push(url);if(url.endsWith("Close"))throw Error("timeout");return {ok:true,raw:raw({BackStatus:"1",BackBalance:"0"})};}});
  expect((await provider.dispatch(identity,206000,{version:1,actorId:9,action:"REFUND_CAPTURE",before:before()})).outcome).toBe("UNKNOWN");expect(calls.filter(u=>u.endsWith("Close"))).toHaveLength(1);
 });
 it("Cancel v1.0 uses full original amount and query confirms TradeStatus3",async()=>{
  const calls:{url:string;p:Record<string,string>}[]=[];const b={...before(),closeStatus:"0",closeMoneyCents:0};
  const provider=createNewebpayRefundProvider(config,{async post(url,p){calls.push({url,p});return {ok:true,raw:url.endsWith("Cancel")?JSON.stringify({Status:"TRA20001",Result:{MerchantID:config.merchantId,MerchantOrderNo:identity.merchantTradeNo,TradeNo:identity.tradeNo,Amt:2060,CheckCode:newebpayRefundCheckCode(config,identity)}}):raw({TradeStatus:"3",CloseStatus:"0",CloseAmt:null})};}});
  expect((await provider.dispatch(identity,206000,{version:1,actorId:9,action:"CANCEL_AUTHORIZATION",before:b})).outcome).toBe("SUCCESS");expect(calls[0].url.endsWith("/Cancel")).toBe(true);
 });
});
let c:RefundContext,dep:PaymentRefundDependencies,calls:number,queries:number,ledger:number[],admin:boolean,available:boolean,active:boolean,failReverse:boolean;
const at=new Date("2026-12-01T00:00:00Z");
function setup(){
 c={payment:{id:1,userId:11,relatedType:"shipment",relatedId:2,merchantTradeNo:identity.merchantTradeNo,newebpayTradeNo:identity.tradeNo,amount:"2060.00",status:"paid",paymentDate:at,paymentMethod:"credit_card",paymentGateway:"newebpay",refundAmount:null,ecpayResponse:{original:"PRESERVE"}} as Payment,shipment:{id:2,userId:11,shipmentNo:"SYNTH_SH",revision:3,status:"CANCELLED",totalCost:2060,pointsUsed:"0",pointsDiscount:"0",invoiceNumber:"SYNTH_VOIDED",invoiceStatus:"voided",completedAt:null,deliveredAt:null,paymentSurcharge:"0",breakdownJson:{agentRewardFinancialSplit:makeShipmentRewardSplit({mainBeforeDiscount:2000,excludedBeforeDiscount:60,additionalServicesCost:0,discountRate:1,totalCost:2060})}} as Shipment,rewardsOn:true,cancelledOriginalRefundReady:true};
 calls=0;queries=0;ledger=[];admin=true;available=false;active=false;failReverse=false;let tail=Promise.resolve();
 dep={async transaction(_p,_u,work){const old=tail;let release=()=>{};tail=new Promise<void>(r=>release=r);await old;const saved=structuredClone(c),ls=[...ledger];active=true;try{return await work(c);}catch(e){c=saved;ledger=ls;throw e;}finally{active=false;release();}},async save(ctx,j,i,total){expect(active).toBe(true);ctx.payment.ecpayResponse={...ctx.payment.ecpayResponse,piggyRefundV1:structuredClone(j)};if(total!==undefined){ctx.payment.refundAmount=(total/100).toFixed(2);ctx.payment.status=total===i.paidMoneyCents?"refunded":"paid";}},async reverse(_c,_i,n){if(failReverse)throw Error("ledgerfail");ledger.push(n);},async dispatch(){throw Error("ECPAY_NOT_ALLOWED");}};
}
function service(){return createNewebpayRefundAdminService({refund:dep,async route(){return {paymentId:1,ownerId:11};},async authorize(){if(!admin)throw Error("無退款權限");},async query(){expect(active).toBe(false);queries++;return available&&calls>0?after():before();},async dispatch(){expect(active).toBe(false);calls++;return {outcome:available?"SUCCESS":"UNKNOWN",responseHash:"a".repeat(64),snapshot:available?after():before()};}});}
const input=()=>({shipmentId:2,paymentId:1,expectedRevision:3,expectedRefundedAmount:"0.00",amount:"2060.00",operationKey:"synthetic_newebpay_refund_01",confirmed:true as const});
beforeEach(setup);
describe("staff-only full original refund durable causal state machine",()=>{
 it("status quote is read-only, shows exact money and no trade/card data",async()=>{const v=await service().read(2,9);expect(v).toMatchObject({canRefund:true,paidAmount:"2060.00",remainingAmount:"2060.00",state:"NOT_REQUESTED"});expect(calls).toBe(0);expect(readPaymentRefundJournal(c.payment).intents).toHaveLength(0);expect(JSON.stringify(v)).not.toContain(identity.tradeNo);});
 it("active full admin authority required for read dispatch and check",async()=>{admin=false;for(const run of [()=>service().read(2,9),()=>service().refund(input(),9),()=>service().check({shipmentId:2,paymentId:1},9)])await expect(run()).rejects.toThrow("無退款權限");expect(calls).toBe(0);expect(queries).toBe(0);});
 it.each(["amount","revision","refunded","cancelled","confirmed"])("rejects stale/invalid %s before dispatch",async kind=>{const i=input();if(kind==="amount")i.amount="2060.01";if(kind==="revision")i.expectedRevision=2;if(kind==="refunded")i.expectedRefundedAmount="1.00";if(kind==="cancelled")c.cancelledOriginalRefundReady=false;if(kind==="confirmed")(i as any).confirmed=false;await expect(service().refund(i,9)).rejects.toThrow();expect(calls).toBe(0);});
 it("UNKNOWN dispatch once; same/new keys cannot duplicate; query completion reverses once",async()=>{const s=service();expect((await s.refund(input(),9)).state).toBe("UNKNOWN");expect(calls).toBe(1);await s.refund(input(),9);await expect(s.refund({...input(),operationKey:"synthetic_newebpay_refund_02"},9)).rejects.toThrow();expect(calls).toBe(1);expect(ledger).toEqual([]);available=true;expect((await s.check({shipmentId:2,paymentId:1,operationKey:input().operationKey},9)).state).toBe("REFUNDED");await s.check({shipmentId:2,paymentId:1},9);expect(calls).toBe(1);expect(ledger).toEqual([200000]);expect(c.payment.ecpayResponse.original).toBe("PRESERVE");expect(c.payment.refundAmount).toBe("2060.00");});
 it("same key payload/admin alteration rejects",async()=>{const s=service();await s.refund(input(),9);await expect(s.refund({...input(),amount:"2000.00"},9)).rejects.toThrow();await expect(s.refund(input(),10)).rejects.toThrow();expect(calls).toBe(1);});
 it("query unavailable or no observed change keeps UNKNOWN and never dispatches",async()=>{const s=service();await s.refund(input(),9);await s.check({shipmentId:2,paymentId:1},9);expect(calls).toBe(1);expect(c.payment.refundAmount).toBeNull();expect(ledger).toEqual([]);});
 it("absent client operation receipt remains blockedUNKNOWN and cannot claimFAILED",async()=>{const v=await service().check({shipmentId:2,paymentId:1,operationKey:input().operationKey},9);expect(v).toMatchObject({state:"UNKNOWN",canRefund:false,operationKey:input().operationKey});expect(calls).toBe(0);});
 it("local ledger rollback after remote success keeps reservation UNKNOWN",async()=>{available=true;failReverse=true;const v=await service().refund(input(),9);expect(v.state).toBe("UNKNOWN");expect(calls).toBe(1);expect(c.payment.refundAmount).toBeNull();expect(ledger).toEqual([]);});
 it("default member service cannot expose NewebPay",async()=>{await expect(createPaymentRefundService(dep).refund({paymentId:1,amount:2060,operationKey:input().operationKey},11)).rejects.toThrow("ECPAY_CREDIT");expect(calls).toBe(0);});
 it("concurrent different keys reserve at most one dispatch",async()=>{const s=service();await Promise.allSettled([s.refund(input(),9),s.refund({...input(),operationKey:"synthetic_newebpay_refund_02"},9)]);expect(calls).toBe(1);expect(readPaymentRefundJournal(c.payment).intents).toHaveLength(1);});
});
