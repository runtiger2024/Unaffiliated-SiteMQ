import crypto from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { getSettingByKey } from "../db";
import { assertExternalEffectAllowed } from "../_core/staging";
import { getEcpayConfig, generateCheckMacValue, verifyCheckMacValue } from "./ecpay";
export interface CreditCloseRow { status: string; amount: number; sno: string; datetime: string }
export interface TrustedCreditSnapshot {
  merchantId: string; merchantTradeNo: string; tradeNo: string; paidMoneyCents: number;
  authorizationId: string; paymentType: "Credit_CreditCard"; stage: number; bonusPoints: number; bonusMoney: number;
  status: string; closeData: CreditCloseRow[]; responseHash: string;
}
export interface OriginalCreditIdentity { merchantTradeNo: string; tradeNo: string; paidMoneyCents: number; callback?: unknown }
export const evidenceHash = (v: unknown) => crypto.createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex");
function integer(v: unknown, signed=false): number { if(!new RegExp(signed?"^-?\\d+$":"^\\d+$").test(String(v)))throw Error("ECPAY_QUERY_EXACT_INTEGER_REQUIRED");const n=Number(v);if(!Number.isSafeInteger(n))throw Error("ECPAY_QUERY_EXACT_INTEGER_REQUIRED");return n; }
function record(v: unknown): Record<string, unknown> { if(!v||typeof v!=="object"||Array.isArray(v))throw Error("ECPAY_QUERY_OBJECT_REQUIRED");return v as Record<string, unknown>; }
export function parseCreditDetail(raw:string,httpOK:boolean,expected:{authorizationId:string;paidMoneyCents:number}) {
  if(!httpOK||raw.length>65536)throw Error("ECPAY_CREDIT_QUERY_UNAVAILABLE");
  const body=record(JSON.parse(raw)),value=record(body.RtnValue);
  if(body.RtnMsg!==""||integer(value.TradeID)!==integer(expected.authorizationId)||integer(value.amount)*100!==expected.paidMoneyCents||!Array.isArray(value.close_data))throw Error("ECPAY_CREDIT_QUERY_IDENTITY_REQUIRED");
  integer(value.clsamt,true);
  if(typeof value.status!=="string"||value.close_data.length>500)throw Error("ECPAY_CREDIT_QUERY_MALFORMED");
  const closeData=value.close_data.map(v=>{const r=record(v);if(typeof r.status!=="string"||typeof r.sno!=="string"||!r.sno||typeof r.datetime!=="string"||!r.datetime)throw Error("ECPAY_CLOSE_DATA_MALFORMED");return {status:r.status,amount:integer(r.amount,true),sno:r.sno,datetime:r.datetime};});
  if(new Set(closeData.map(r=>r.sno)).size!==closeData.length)throw Error("ECPAY_CLOSE_SERIAL_AMBIGUOUS");
  return {status:value.status,closeData};
}
export function assertActionRApplicable(s:TrustedCreditSnapshot,amountMoneyCents:number,priorRefundedMoneyCents:number,at=new Date()) {
  if(!Number.isSafeInteger(amountMoneyCents)||amountMoneyCents<=0||amountMoneyCents%100||priorRefundedMoneyCents<0||amountMoneyCents+priorRefundedMoneyCents>s.paidMoneyCents)throw Error("ECPAY_R_EXACT_REMAINING_REQUIRED");
  if(s.paymentType!=="Credit_CreditCard"||[s.stage,s.bonusPoints,s.bonusMoney].some(n=>!Number.isSafeInteger(n)||n<0))throw Error("ECPAY_CARD_SUBTYPE_UNKNOWN");
  if((s.stage>0||s.bonusPoints>0||s.bonusMoney>0)&&(amountMoneyCents!==s.paidMoneyCents||priorRefundedMoneyCents!==0))throw Error("ECPAY_INSTALLMENT_BONUS_FULL_ONLY");
  const negatives=s.closeData.filter(r=>r.amount<0);
  if(negatives.some(r=>!["要關帳","已關帳"].includes(r.status))||negatives.reduce((n,r)=>n-r.amount*100,0)!==priorRefundedMoneyCents)throw Error("ECPAY_ORIGINAL_REFUND_HISTORY_MISMATCH");
  const last=s.closeData.filter(r=>r.amount>0).at(-1);
  if(!last||!["已關帳","要關帳"].includes(s.status)||!(last.status==="已關帳"||last.status==="要關帳"&&amountMoneyCents<s.paidMoneyCents))throw Error("ECPAY_ACTION_R_NOT_APPLICABLE");
  const time=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Taipei",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(at);
  if(time>="20:15"&&time<="20:30")throw Error("ECPAY_AUTOCLOSE_WINDOW_BLOCKED");
}
/** Official QueryTrade/V2 has no application operation key. No negative record is NOT failure.
 * A unique new negative close serial, original baseline unchanged and exact amount is evidence
 * for explicit admin confirmation only; querying never changes an UNKNOWN intent. */
export function matchOriginalRefundObservation(before:TrustedCreditSnapshot,after:TrustedCreditSnapshot,amountMoneyCents:number):boolean {
  if(["merchantId","merchantTradeNo","tradeNo","authorizationId","paidMoneyCents","paymentType","stage","bonusPoints","bonusMoney"].some(k=>before[k as keyof TrustedCreditSnapshot]!==after[k as keyof TrustedCreditSnapshot]))return false;
  if(before.closeData.some(b=>!after.closeData.some(a=>isDeepStrictEqual(a,b))))return false;
  const added=after.closeData.filter(a=>!before.closeData.some(b=>b.sno===a.sno));
  return added.length===1&&added[0].amount*100===-amountMoneyCents&&["要關帳","已關帳"].includes(added[0].status);
}
export interface CreditQueryTransport { post(url:string,params:Record<string,string>):Promise<{ok:boolean;raw:string}> }
export function createTrustedCreditQuery(config:{merchantId:string;hashKey:string;hashIv:string;baseUrl:string;creditCheckCode:string},transport:CreditQueryTransport) {
  return async (identity:OriginalCreditIdentity):Promise<TrustedCreditSnapshot>=>{
    if(!identity.merchantTradeNo||!identity.tradeNo||identity.paidMoneyCents%100)throw Error("ECPAY_ORIGINAL_TRADE_REQUIRED");
    const orderParams:Record<string,string>={MerchantID:config.merchantId,MerchantTradeNo:identity.merchantTradeNo,TimeStamp:String(Math.floor(Date.now()/1000))};
    orderParams.CheckMacValue=generateCheckMacValue(orderParams,config.hashKey,config.hashIv);
    const order=await transport.post(`${config.baseUrl}/Cashier/QueryTradeInfo/V5`,orderParams);
    if(!order.ok||order.raw.length>65536)throw Error("ECPAY_ORDER_QUERY_UNAVAILABLE");
    const entries=new URLSearchParams(order.raw);if(Array.from(new Set(entries.keys())).some(k=>entries.getAll(k).length!==1))throw Error("ECPAY_QUERY_DUPLICATE_FIELDS");
    const body=Object.fromEntries(entries);
    if(!verifyCheckMacValue(body,config.hashKey,config.hashIv)||body.MerchantID!==config.merchantId||body.MerchantTradeNo!==identity.merchantTradeNo||body.TradeNo!==identity.tradeNo||integer(body.TradeAmt)*100!==identity.paidMoneyCents||body.TradeStatus!=="1"||body.PaymentType!=="Credit_CreditCard"||body.SimulatePaid==="1")throw Error("ECPAY_ORDER_QUERY_IDENTITY_MAC_REQUIRED");
    let extra=body;
    if(["gwsr","stage","red_dan","red_de_amt"].some(k=>body[k]===undefined)) {
      // Only the stored original provider callback, independently reverified by MAC, may fill
      // missing extra fields. No caller DTO contains provider data.
      const cb={...record(identity.callback)};delete cb.piggyRefundV1;
      if(!Object.values(cb).every(v=>typeof v==="string"))throw Error("ECPAY_SIGNED_EXTRA_INFO_REQUIRED");
      extra=cb as Record<string,string>;
      if(!verifyCheckMacValue(extra,config.hashKey,config.hashIv)||extra.MerchantID!==config.merchantId||extra.MerchantTradeNo!==identity.merchantTradeNo||extra.TradeNo!==identity.tradeNo||integer(extra.TradeAmt)*100!==identity.paidMoneyCents||extra.RtnCode!=="1"||extra.PaymentType!=="Credit_CreditCard"||extra.SimulatePaid==="1")throw Error("ECPAY_SIGNED_EXTRA_INFO_REQUIRED");
    }
    const authorizationId=String(integer(extra.gwsr));if(integer(authorizationId)<1)throw Error("ECPAY_AUTHORIZATION_REQUIRED");
    const params:Record<string,string>={MerchantID:config.merchantId,CreditRefundId:authorizationId,CreditAmount:String(identity.paidMoneyCents/100),CreditCheckCode:String(integer(config.creditCheckCode))};
    params.CheckMacValue=generateCheckMacValue(params,config.hashKey,config.hashIv);
    const detail=await transport.post(`${config.baseUrl}/CreditDetail/QueryTrade/V2`,params),parsed=parseCreditDetail(detail.raw,detail.ok,{authorizationId,paidMoneyCents:identity.paidMoneyCents});
    return {merchantId:config.merchantId,merchantTradeNo:identity.merchantTradeNo,tradeNo:identity.tradeNo,paidMoneyCents:identity.paidMoneyCents,authorizationId,paymentType:"Credit_CreditCard",stage:integer(extra.stage),bonusPoints:integer(extra.red_dan),bonusMoney:integer(extra.red_de_amt),...parsed,responseHash:evidenceHash({order:order.raw,detail:detail.raw})};
  };
}
export async function queryOriginalCredit(identity:OriginalCreditIdentity):Promise<TrustedCreditSnapshot> {
  assertExternalEffectAllowed("綠界原信用卡退款查證");
  const config=await getEcpayConfig();if(config.isTestMode)throw Error("ECPAY_CREDIT_DETAIL_HAS_NO_STAGE_AUTHORIZATION");
  const code=await getSettingByKey("ecpay_credit_check_code");if(!code?.value)throw Error("ECPAY_MERCHANT_CREDIT_CHECK_CODE_REQUIRED");
  return createTrustedCreditQuery({...config,creditCheckCode:code.value},{async post(url,params){const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(params).toString(),signal:AbortSignal.timeout(15000)});return {ok:r.ok,raw:await r.text()};}})(identity);
}
