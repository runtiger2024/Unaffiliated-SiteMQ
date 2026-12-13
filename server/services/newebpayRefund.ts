import crypto from "node:crypto";

export type NewebpayRefundAction = "CANCEL_AUTHORIZATION" | "REFUND_CAPTURE";
export interface NewebpayRefundIdentity { merchantTradeNo: string; tradeNo: string; paidMoneyCents: number }
export interface NewebpayRefundSnapshot extends NewebpayRefundIdentity {
  merchantId: string; mode: "test"|"production"; paymentType: "CREDIT"; paymentMethod: string; installment: number;
  tradeStatus: string; closeStatus: string; closeMoneyCents: number; backStatus: string;
  backBalanceMoneyCents: number; responseHash: string;
}
export interface NewebpayRefundConfig { merchantId: string; hashKey: string; hashIV: string; mode: string }
export interface NewebpayRefundTransport { post(url: string, params: Record<string,string>): Promise<{ ok: boolean; raw: string }> }
export interface NewebpayRefundMetadata {
  version: 1; actorId: number; action: NewebpayRefundAction; before: NewebpayRefundSnapshot;
  latest?: NewebpayRefundSnapshot; checkedAt?: string;
}
export const newebpayRefundHash = (v: unknown) => crypto.createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex");
function deny(m: string): never { throw Error(m); }
function integer(v: unknown) { if (!["string","number"].includes(typeof v) || !/^(0|[1-9]\d*)$/.test(String(v)) || !Number.isSafeInteger(Number(v))) return deny("NEWEBPAY_REFUND_EXACT_INTEGER_REQUIRED"); return Number(v); }
const record = (v: unknown): Record<string,unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string,unknown> : deny("NEWEBPAY_REFUND_OBJECT_REQUIRED");
function parse(raw: string, ok: boolean) {
  if (!ok || raw.length > 65536) return deny("NEWEBPAY_REFUND_RESPONSE_UNAVAILABLE");
  const body = record(JSON.parse(raw));
  return { body, result: record(typeof body.Result === "string" ? JSON.parse(body.Result) : body.Result) };
}
function validateConfig(c: NewebpayRefundConfig) {
  if (!/^[A-Za-z0-9]{1,15}$/.test(c.merchantId) || Buffer.byteLength(c.hashKey)!==32 || Buffer.byteLength(c.hashIV)!==16 || !["test","production"].includes(c.mode) || c.merchantId.startsWith("MS5")) deny("NEWEBPAY_REFUND_CONFIG_REQUIRED");
}
function validateIdentity(i: NewebpayRefundIdentity) {
  if (!/^[A-Za-z0-9_]{1,30}$/.test(i.merchantTradeNo) || !/^\d{1,20}$/.test(i.tradeNo) || !Number.isSafeInteger(i.paidMoneyCents) || i.paidMoneyCents<=0 || i.paidMoneyCents%100) deny("NEWEBPAY_REFUND_ORIGINAL_IDENTITY_REQUIRED");
}
const encoded = (p: Record<string,string>) => new URLSearchParams(p).toString();
export function newebpayRefundCheckValue(c: NewebpayRefundConfig, i: NewebpayRefundIdentity) {
  return newebpayRefundHash(`IV=${c.hashIV}&${encoded({Amt:String(i.paidMoneyCents/100),MerchantID:c.merchantId,MerchantOrderNo:i.merchantTradeNo})}&Key=${c.hashKey}`).toUpperCase();
}
export function newebpayRefundCheckCode(c: NewebpayRefundConfig, i: NewebpayRefundIdentity, amountMoneyCents=i.paidMoneyCents) {
  return newebpayRefundHash(`HashIV=${c.hashIV}&${encoded({Amt:String(amountMoneyCents/100),MerchantID:c.merchantId,MerchantOrderNo:i.merchantTradeNo,TradeNo:i.tradeNo})}&HashKey=${c.hashKey}`).toUpperCase();
}
function exactIdentity(r: Record<string,unknown>, c: NewebpayRefundConfig, i: NewebpayRefundIdentity, cents=i.paidMoneyCents) {
  if (r.MerchantID!==c.merchantId || r.MerchantOrderNo!==i.merchantTradeNo || r.TradeNo!==i.tradeNo || integer(r.Amt)*100!==cents) deny("NEWEBPAY_REFUND_RESPONSE_IDENTITY_REQUIRED");
}
function checkCode(r: Record<string,unknown>, c: NewebpayRefundConfig, i: NewebpayRefundIdentity) {
  const expected=newebpayRefundCheckCode(c,i);
  if(typeof r.CheckCode!=="string" || !/^[A-Fa-f0-9]{64}$/.test(r.CheckCode) || !crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(r.CheckCode.toUpperCase()))) deny("NEWEBPAY_REFUND_CHECKCODE_REQUIRED");
}
export function parseNewebpayRefundQuery(raw: string, ok: boolean, c: NewebpayRefundConfig, i: NewebpayRefundIdentity): NewebpayRefundSnapshot {
  validateConfig(c); validateIdentity(i);
  const {body,result:r}=parse(raw,ok); if(body.Status!=="SUCCESS") deny("NEWEBPAY_REFUND_QUERY_UNAVAILABLE");
  exactIdentity(r,c,i); checkCode(r,c,i);
  if(r.PaymentType!=="CREDIT" || typeof r.PaymentMethod!=="string" || !["CREDIT","FOREIGN","NTCB","UNIONPAY","APPLEPAY","GOOGLEPAY","SAMSUNGPAY"].includes(r.PaymentMethod) || !["1","3","6"].includes(String(r.TradeStatus)) || !["0","1","2","3"].includes(String(r.CloseStatus)) || !["0","1","2","3"].includes(String(r.BackStatus))) deny("NEWEBPAY_REFUND_CREDIT_STATE_REQUIRED");
  const close= r.CloseAmt===null || r.CloseAmt==="" ? 0 : integer(r.CloseAmt)*100;
  const balance=integer(r.BackBalance)*100;
  if(close>i.paidMoneyCents || balance>i.paidMoneyCents) deny("NEWEBPAY_REFUND_BALANCE_INVALID");
  return {...i,merchantId:c.merchantId,mode:c.mode as "test"|"production",paymentType:"CREDIT",paymentMethod:r.PaymentMethod,installment:integer(r.Inst),tradeStatus:String(r.TradeStatus),closeStatus:String(r.CloseStatus),closeMoneyCents:close,backStatus:String(r.BackStatus),backBalanceMoneyCents:balance,responseHash:newebpayRefundHash(raw)};
}
export function selectNewebpayRefundAction(s: NewebpayRefundSnapshot, amount: number, prior: number): NewebpayRefundAction {
  if (!Number.isSafeInteger(amount) || amount<=0 || amount%100 || !Number.isSafeInteger(prior) || prior<0 || amount!==s.paidMoneyCents-prior || s.tradeStatus!=="1" || s.backBalanceMoneyCents!==amount || s.backStatus!== (prior===0?"0":"3")) deny("NEWEBPAY_REFUND_EXACT_REMAINDER_REQUIRED");
  if(s.closeStatus==="0" && prior===0 && amount===s.paidMoneyCents && s.closeMoneyCents===0) return "CANCEL_AUTHORIZATION";
  if(!["2","3"].includes(s.closeStatus) || s.closeMoneyCents!==s.paidMoneyCents) deny("NEWEBPAY_REFUND_CAPTURE_NOT_READY");
  if(s.installment>0 && (prior!==0 || amount!==s.paidMoneyCents)) deny("NEWEBPAY_REFUND_INSTALLMENT_FULL_ONLY");
  return "REFUND_CAPTURE";
}
export function matchNewebpayRefundCompletion(before: NewebpayRefundSnapshot, after: NewebpayRefundSnapshot, action: NewebpayRefundAction, amount: number): boolean {
  if(["merchantId","mode","merchantTradeNo","tradeNo","paidMoneyCents","paymentType","paymentMethod","installment"].some(k=>before[k as keyof NewebpayRefundSnapshot]!==after[k as keyof NewebpayRefundSnapshot])) return false;
  if(action==="CANCEL_AUTHORIZATION") return amount===before.paidMoneyCents && before.closeStatus==="0" && before.backStatus==="0" && after.tradeStatus==="3" && after.closeStatus==="0" && after.closeMoneyCents===0 && after.backStatus==="0";
  return ["1","6"].includes(after.tradeStatus) && after.closeStatus==="3" && after.closeMoneyCents===before.closeMoneyCents && after.backStatus==="3" && before.backBalanceMoneyCents-after.backBalanceMoneyCents===amount && after.backBalanceMoneyCents===0;
}
export function validateNewebpayRefundMetadata(m: NewebpayRefundMetadata, i: NewebpayRefundIdentity): boolean {
  try {
    if(m.version!==1 || !Number.isSafeInteger(m.actorId) || m.actorId<1 || !["CANCEL_AUTHORIZATION","REFUND_CAPTURE"].includes(m.action)) return false;
    for(const s of [m.before,...(m.latest?[m.latest]:[])]) {
      if(!s || s.merchantTradeNo!==i.merchantTradeNo || s.tradeNo!==i.tradeNo || s.paidMoneyCents!==i.paidMoneyCents || !s.merchantId || !["test","production"].includes(s.mode) || s.paymentType!=="CREDIT" || !["CREDIT","FOREIGN","NTCB","UNIONPAY","APPLEPAY","GOOGLEPAY","SAMSUNGPAY"].includes(s.paymentMethod) || !["1","3","6"].includes(s.tradeStatus) || !["0","1","2","3"].includes(s.closeStatus) || !["0","1","2","3"].includes(s.backStatus) || !/^[a-f0-9]{64}$/.test(s.responseHash) || [s.installment,s.closeMoneyCents,s.backBalanceMoneyCents].some(n=>!Number.isSafeInteger(n)||n<0) || s.closeMoneyCents>s.paidMoneyCents || s.backBalanceMoneyCents>s.paidMoneyCents) return false;
    }
    return true;
  } catch { return false; }
}
export function createNewebpayRefundProvider(c: NewebpayRefundConfig, t: NewebpayRefundTransport, clock=()=>new Date()) {
  validateConfig(c);
  const base=c.mode==="production"?"https://core.newebpay.com":"https://ccore.newebpay.com";
  async function query(i: NewebpayRefundIdentity) {
    validateIdentity(i);
    const r=await t.post(`${base}/API/QueryTradeInfo`,{MerchantID:c.merchantId,Version:"1.3",RespondType:"JSON",CheckValue:newebpayRefundCheckValue(c,i),TimeStamp:String(Math.floor(clock().getTime()/1000)),MerchantOrderNo:i.merchantTradeNo,Amt:String(i.paidMoneyCents/100)});
    return parseNewebpayRefundQuery(r.raw,r.ok,c,i);
  }
  async function dispatch(i: NewebpayRefundIdentity, amount: number, m: NewebpayRefundMetadata) {
    validateIdentity(i);
    if(!validateNewebpayRefundMetadata(m,i) || m.before.merchantId!==c.merchantId || m.before.mode!==c.mode || selectNewebpayRefundAction(m.before,amount,i.paidMoneyCents-m.before.backBalanceMoneyCents)!==m.action) deny("NEWEBPAY_REFUND_RESERVED_ACTION_REQUIRED");
    const p: Record<string,string>={RespondType:"JSON",Version:m.action==="CANCEL_AUTHORIZATION"?"1.0":"1.1",Amt:String(amount/100),TradeNo:i.tradeNo,IndexType:"2",TimeStamp:String(Math.floor(clock().getTime()/1000))};
    if(m.action==="REFUND_CAPTURE") {p.MerchantOrderNo=i.merchantTradeNo;p.CloseType="2";}
    const cipher=crypto.createCipheriv("aes-256-cbc",Buffer.from(c.hashKey),Buffer.from(c.hashIV));
    const encrypted=Buffer.concat([cipher.update(encoded(p),"utf8"),cipher.final()]).toString("hex");
    let responseHash: string|null=null;
    try {
      const r=await t.post(`${base}/API/CreditCard/${m.action==="CANCEL_AUTHORIZATION"?"Cancel":"Close"}`,{MerchantID_:c.merchantId,PostData_:encrypted});
      responseHash=newebpayRefundHash(r.raw);
      const parsed=parse(r.raw,r.ok);exactIdentity(parsed.result,c,i,amount);
      if(m.action==="CANCEL_AUTHORIZATION") checkCode(parsed.result,c,i);
      // Acceptance/rejection alone never settles money. The original official query is authoritative.
    } catch { /* remote effect may have happened; never retry the dispatch */ }
    try {
      const after=await query(i);
      return {outcome:matchNewebpayRefundCompletion(m.before,after,m.action,amount)?"SUCCESS" as const:"UNKNOWN" as const,responseHash:newebpayRefundHash({responseHash,query:after.responseHash}),snapshot:after};
    } catch { return {outcome:"UNKNOWN" as const,responseHash}; }
  }
  return {query,dispatch};
}
