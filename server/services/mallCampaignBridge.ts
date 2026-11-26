import {requireRetainedPrivacyCrypto,retainedFingerprintVersion} from './privateVerificationContinuity';
import { createHash, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { TRPCError } from '@trpc/server';
import type { CampaignConfig, CampaignState, CampaignFact } from '../../shared/inviteCampaign';
import { campaignConfigSchema } from '../../shared/inviteCampaign';
import type { MallCampaignSelection, MallCampaignPriceSnapshot } from '../../shared/mall';
import { centsToTwd, twdToCents } from '../../shared/mall';
import { settingValue, type Reader } from './mallCore';
import { campaignTransactionOnSql, type CampaignTransaction, type CampaignSqlExecutor } from './inviteCampaignStore';
import { appendCampaignFact, applyCampaignFact, reserveCampaignOrder, resolveCampaignHistoricProof } from './inviteCampaign';
import type { PrivacyCrypto, PrivateCipher } from './privateVerificationObjects';
import type { TrustedVerificationClaims } from './privateVerification';
import { identityInput } from '../../shared/privateVerification';
const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const decode=<T,>(v:unknown):T=>(typeof v==='string'?JSON.parse(v):v) as T;
function refuse(message:string):never {throw new TRPCError({code:'PRECONDITION_FAILED',message});}
/** Only the existing feature_config is read on OFF. No regclass probe, new table or migration. */
export async function mallCampaignStage(db:Reader,financial=false):Promise<boolean>{
 const f=await settingValue(db,'feature_config') as Record<string,unknown>|undefined;
 return f?.inviteCampaignEnabled===true&&f.inviteCampaignCommerceIntegrated===true&&f.inviteCampaignSchemaVersion===1&&f.inviteCampaignCoreSchemaVersion===1&&(!financial||f.inviteCampaignFinancialStageApproved===true);
}
export async function assertMallCampaignSchema(db:Reader){
 const [m]=await db.select({core:sql<string|null>`marker.core`}).from(sql`(SELECT CASE WHEN to_regclass('invite_campaign_state') IS NOT NULL AND to_regclass('private_verification_entities') IS NOT NULL AND to_regclass('mall_campaign_purchase_anchors') IS NOT NULL AND to_regclass('mall_campaign_paid_evidence') IS NOT NULL AND to_regclass('mall_campaign_credit_debits') IS NOT NULL AND to_regclass('mall_campaign_credit_returns') IS NOT NULL THEN to_regclass('mall_campaign_core_schema') END AS core) marker`);
 if(!m?.core)refuse('活動商城同交易schema未確認');
 const [v]=await db.select({version:sql<number>`version`}).from(sql`mall_campaign_core_schema`).where(sql`id=1`);
 if(v?.version!==1)refuse('活動商城同交易schema版本未知');
}
export async function readMallCampaignState(db:Reader):Promise<CampaignState|null>{
 if(!await mallCampaignStage(db))return null;
 await assertMallCampaignSchema(db);
 const [r]=await db.select({dto:sql<CampaignState>`dto`}).from(sql`invite_campaign_state`).where(sql`id=1`);
 if(!r)refuse('活動資料未知');return decode<CampaignState>(r.dto);
}
export function campaignPriceSnapshot(state:CampaignState,selection:MallCampaignSelection,skuId:number,at:Date):MallCampaignPriceSnapshot{
 const c=state.configs.find(c=>c.id===selection.campaignId);if(!c)refuse('找不到活動');campaignConfigSchema.parse(c);
 if(c.revision!==selection.expectedRevision||c.termsVersion!==selection.termsVersion)refuse('活動mapping、價格或條款已變更');
 if(c.status!=='OPEN'||!c.startsAt||!c.endsAt||at.getTime()<Date.parse(c.startsAt)||at.getTime()>=Date.parse(c.endsAt)||!c.skuIds.includes(skuId))refuse('活动未開放或SKU未映射');
 return {campaignId:c.id,revision:c.revision,termsVersion:c.termsVersion,termsDigest:digest(c.termsText),mappingDigest:digest([...c.skuIds].sort((a,b)=>a-b)),priceMoneyCents:c.priceMoneyCents,endsAt:c.endsAt};
}
export function assertCampaignSplit(lines:readonly {skuId:number;quantity:number}[],selection?:MallCampaignSelection){if(selection&&(lines.length!==1||lines[0].quantity!==1))refuse('活動須分單，每期跨SKU及配送方式限一件');}
export function creditCheckoutPrice(gross:string,cents:number|undefined,quantity:number):string{
 if(cents===undefined||cents===0)return gross;
 if(quantity!==1||!Number.isSafeInteger(cents)||cents<1||cents>=twdToCents(gross))refuse('購物金須單品一件分單、保留正數BASE銀行全額核款');
 return centsToTwd(twdToCents(gross)-cents);
}
/** Original stock/cart/warehouse/SKU/order locks MUST precede this activity lock. */
export async function mallCampaignOnOriginalTx<T>(tx:CampaignSqlExecutor&Reader,required:boolean,financial:boolean,work:(campaign:CampaignTransaction|null)=>Promise<T>):Promise<T>{
 if(!await mallCampaignStage(tx,financial)){if(required)refuse('活動商城或購物金閘門未開放');return work(null);}
 await assertMallCampaignSchema(tx);
 return campaignTransactionOnSql(tx,work) as Promise<T>;
}
export async function reserveMallCampaign(tx:CampaignSqlExecutor,c:CampaignTransaction,order:{id:number;userId:number;createdAt:Date},line:{skuId:number;quantity:number;deliveryMode:'WAREHOUSE'|'DIRECT_TW'},price:MallCampaignPriceSnapshot){
 const historicProof=await resolveCampaignHistoricProof(tx,order.userId,order.createdAt.toISOString());
 return reserveCampaignOrder(c,{orderKey:`MALL-${order.id}`,ownerId:order.userId,campaignId:price.campaignId,skuId:line.skuId,quantity:line.quantity,deliveryMode:line.deliveryMode,createdAt:order.createdAt.toISOString(),confirmedPriceMoneyCents:price.priceMoneyCents,expectedCampaignRevision:price.revision,termsVersion:price.termsVersion,historicProof,signals:{sharedWarehouse:line.deliveryMode==='WAREHOUSE',addressHash:null,ipHash:null,deviceHash:null,paymentHash:null,subjectHash:null}});
}
/** Allocation is source-specific, append-only and in the ORIGINAL checkout TX, never a second debit TX. */
export async function debitMallCampaignCredit(tx:CampaignSqlExecutor,c:CampaignTransaction,ownerId:number,orderId:number,cents:number,operationKey:string,at:Date){
 if(!c.stage.financialApproved)refuse('購物金金融閘門未開放');
 if(!Number.isSafeInteger(cents)||cents<1||!Number.isSafeInteger(ownerId)||ownerId<1||!Number.isSafeInteger(orderId)||orderId<1||!Number.isFinite(at.getTime()))refuse('購物金原交易金額或本人證據無效');
 const key=`MALL-${orderId}`;if(c.state.consumptions.some(r=>r.orderKey===key))refuse('同單已折抵購物金');
 let remaining=cents;
 const sources=c.state.ledger.filter(l=>l.ownerId===ownerId&&l.kind==='CREDIT_ISSUED'&&c.state.claims.some(v=>v.id===l.reference&&v.status==='CREDIT_ISSUED')).sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id));
 for(const source of sources){
  const used=await tx.execute(sql`SELECT coalesce(sum(d.money_cents),0)::text AS used FROM mall_campaign_credit_debits d WHERE d.source_claim_id=${source.reference} AND NOT EXISTS (SELECT 1 FROM mall_campaign_credit_returns r WHERE r.order_id=d.order_id)`);
  const available=source.moneyCents-Number(used.rows[0]?.used);if(!Number.isSafeInteger(available)||available<0)refuse('購物金來源餘額未知');
  const take=Math.min(available,remaining);if(!take)continue;
  await tx.execute(sql`INSERT INTO mall_campaign_credit_debits(order_id,owner_id,source_claim_id,money_cents,operation_key) VALUES (${orderId},${ownerId},${source.reference},${take},${operationKey})`);remaining-=take;if(!remaining)break;
 }
 if(remaining)refuse('可折抵購物金不足');
 await tx.execute(sql`INSERT INTO invite_campaign_credit_authorizations(order_key,owner_id,money_cents) VALUES (${key},${ownerId},${cents})`);
 await c.authorizeConsumption(key,ownerId,cents);
 c.state.consumptions.push({orderKey:key,ownerId,moneyCents:cents});
 c.state.ledger.push({id:randomUUID(),campaignId:'shopping-credit',ownerId,kind:'CREDIT_CONSUMED',reference:key,moneyCents:cents,at:at.toISOString()});
 c.state.receipts.push({actorId:ownerId,actorRole:'MEMBER',kind:'CONSUME',key:operationKey,hash:digest([key,ownerId,cents]),result:{orderKey:key,moneyCents:cents,withdrawable:false}});
}
export async function returnMallCampaignCredit(tx:CampaignSqlExecutor,c:CampaignTransaction,orderId:number,ownerId:number,reference:string,at:Date){
 const key=`MALL-${orderId}`,spent=c.state.consumptions.find(v=>v.orderKey===key);if(!spent)return;
 if(spent.ownerId!==ownerId)refuse('購物金原單本人不一致');
 if(!reference.trim()||!Number.isFinite(at.getTime())||!Number.isSafeInteger(spent.moneyCents)||spent.moneyCents<1)refuse('購物金返還證據或金額未知');
 if(c.state.ledger.some(l=>l.kind==='CREDIT_RETURNED'&&l.reference===key))return;
 const rows=await tx.execute(sql`SELECT source_claim_id,money_cents::text AS money_cents FROM mall_campaign_credit_debits WHERE order_id=${orderId} AND owner_id=${ownerId} ORDER BY source_claim_id FOR UPDATE`);
 if(!rows.rows.length||rows.rows.some(r=>!Number.isSafeInteger(Number(r.money_cents))||Number(r.money_cents)<1||!c.state.claims.some(claim=>claim.id===r.source_claim_id&&claim.ownerId===ownerId&&claim.kind==='CREDIT')))refuse('購物金原來源返還未知');
 const sum=rows.rows.reduce((n,r)=>n+Number(r.money_cents),0);if(!Number.isSafeInteger(sum)||sum!==spent.moneyCents)refuse('購物金原來源返還未知');
 await tx.execute(sql`INSERT INTO mall_campaign_credit_returns(order_id,owner_id,money_cents,evidence_reference,occurred_at) VALUES (${orderId},${ownerId},${sum},${reference},${at.toISOString()}::timestamptz)`);
 c.state.ledger.push({id:randomUUID(),campaignId:'shopping-credit',ownerId,kind:'CREDIT_RETURNED',reference:key,moneyCents:sum,at:at.toISOString()});
}
export async function applyMallCampaignFact(tx:CampaignSqlExecutor,c:CampaignTransaction,f:CampaignFact){await appendCampaignFact(tx,f);return applyCampaignFact(c,f);}
/** Original mall cancellation/return/refund extension, AFTER its parent order lock.
 * Read-only: no campaign lock before later child/stock locks. An outbound writer must
 * own the same parent order lock, and its fact is immutable. Never introduce return
 * restocking for campaign items; paid pre-outbound cancellation remains supported. */
export async function assertMallCampaignReturnPolicy(tx:CampaignSqlExecutor&Reader,orderId:number){
 if(!await mallCampaignStage(tx))return;
 await assertMallCampaignSchema(tx);
 const rows=await tx.execute(sql`SELECT event_id FROM invite_campaign_facts WHERE order_key=${`MALL-${orderId}`} AND kind='OUTBOUND' LIMIT 1`);
 if(rows.rows.length)refuse('活動商品已海外出庫，不提供退貨或出庫前取消；請保留出庫歷史並走业务異常覆核');
}
/** Real manual full BASE approval already owns order/payment/proof locks. EXTRA never enters this fact. */
export async function captureMallCampaignPaid(tx:CampaignSqlExecutor&Reader,input:{orderId:number;ownerId:number;paymentId:number;proofEventId:number;paidMoneyCents:number;occurredAt:Date;bankEvidenceReference?:string}){
 return mallCampaignOnOriginalTx(tx,false,false,async c=>{
  if(!c?.state.orders.some(o=>o.orderKey===`MALL-${input.orderId}`))return;
  if(!input.bankEvidenceReference?.trim())refuse('活動全額BASE核款須可靠銀行人工核對reference');
  await tx.execute(sql`INSERT INTO mall_campaign_paid_evidence(order_id,owner_id,payment_id,proof_event_id,bank_reference,money_cents,occurred_at) VALUES (${input.orderId},${input.ownerId},${input.paymentId},${input.proofEventId},${input.bankEvidenceReference},${input.paidMoneyCents},${input.occurredAt.toISOString()}::timestamptz)`);
  await applyMallCampaignFact(tx,c,{orderKey:`MALL-${input.orderId}`,eventId:`MALL_PAID_${input.proofEventId}`,kind:'PAID',paidMoneyCents:input.paidMoneyCents,occurredAt:input.occurredAt.toISOString(),evidenceReference:input.bankEvidenceReference});
  await appendMallPurchaseAnchor(tx,input.orderId,input.ownerId,`MALL_PAID_${input.proofEventId}`);
 });
}
export async function captureMallCampaignClosure(tx:CampaignSqlExecutor&Reader,input:{orderId:number;ownerId:number|null;eventKey:string;reason:string;at:Date;refund?:boolean}){
 return mallCampaignOnOriginalTx(tx,false,false,async c=>{if(!c)return;const o=c.state.orders.find(v=>v.orderKey===`MALL-${input.orderId}`);
 if(o)await applyMallCampaignFact(tx,c,{orderKey:o.orderKey,eventId:`MALL_CLOSE_${input.orderId}_${input.eventKey}`,kind:o.outboundEventId?'ANOMALY':'CANCELLED',occurredAt:input.at.toISOString(),evidenceReference:input.eventKey,reason:input.reason});
 if(input.ownerId!==null)await returnMallCampaignCredit(tx,c,input.orderId,input.ownerId,input.eventKey,input.at);
 });
}
/** Owner/payment anchor is real. Identity is ONLY an existing approved private review, never memberSnapshot.name. */
export async function appendMallPurchaseAnchor(tx:CampaignSqlExecutor,orderId:number,ownerId:number,eventId:string){
 await tx.execute(sql`INSERT INTO mall_campaign_purchase_anchors(order_id,owner_id,event_id,identity_review_id,identity_revision,subject_key,key_version) SELECT ${orderId},${ownerId},${eventId},v.id,v.revision,v.dto->'identity'->>'verifiedSubjectKey',v.dto->>'fingerprintVersion' FROM (SELECT 1) anchor LEFT JOIN LATERAL (SELECT id,revision,dto FROM private_verification_entities WHERE kind='APPLICATION' AND owner_id=${ownerId} AND dto->>'status'='APPROVED' AND dto->'identity'->>'status'='APPROVED' AND dto->>'fingerprintVersion' IS NOT NULL AND dto->>'fingerprintVersion'<>'UNKNOWN' AND dto->'identity'->>'verifiedSubjectKey' IS NOT NULL ORDER BY revision DESC,id LIMIT 1) v ON true ON CONFLICT(event_id) DO NOTHING`);
}
/** Explicit key-injected authoritative purchase adapter. UNKNOWN key cannot be bypassed by a name/image/payload. */
export function createMallTrustedPurchaseClaims(db:()=>Promise<(CampaignSqlExecutor&Reader)|null>,crypto:PrivacyCrypto):TrustedVerificationClaims{return {async resolve(input){
 if(crypto.readiness().length||crypto.keyVersion==='UNKNOWN'||crypto.fingerprintVersion==='UNKNOWN')refuse('購買人可信key未知');const tx=await db();if(!tx||!await mallCampaignStage(tx))refuse('購買人stage未配置');await assertMallCampaignSchema(tx);
 if(!/^MALL-[1-9]\d*$/.test(input.purchaseReference))refuse('購買reference不是原商城訂單');const orderId=Number(input.purchaseReference.slice(5));
 const result=await tx.execute(sql`SELECT v.dto,a.subject_key,a.key_version,o.dto AS campaign_dto FROM mall_campaign_purchase_anchors a JOIN private_verification_entities v ON v.id=a.identity_review_id AND v.owner_id=a.owner_id AND v.revision=a.identity_revision JOIN mall_orders m ON m.id=a.order_id AND m."userId"=a.owner_id JOIN invite_campaign_orders o ON o.order_key=${input.purchaseReference} WHERE a.order_id=${orderId} AND a.owner_id=${input.ownerId} AND m."paymentStatus"='APPROVED' AND m.status NOT IN ('CANCELLED','RETURNED') AND v.dto->>'status'='APPROVED' AND o.dto->>'paymentEventId' IS NOT NULL AND o.dto->>'outboundEventId' IS NOT NULL AND o.dto->>'canceledAt' IS NULL AND o.dto->>'anomalyReason' IS NULL ORDER BY a.event_id DESC LIMIT 1`);
 if(result.rows.length!==1)refuse('缺原單付款、海外出庫、本人核實購買anchor');const v=decode<Record<string,unknown>>(result.rows[0].dto),o=decode<{configSnapshot:CampaignConfig}>(result.rows[0].campaign_dto);
 const privateData=JSON.parse(crypto.decrypt(v.privatePayload as PrivateCipher,`application:${v.ownerId}:${v.id}:${v.round}`).toString());const purchaser=identityInput.parse(privateData.identity);
 if(retainedFingerprintVersion(crypto,String(result.rows[0].subject_key))!==result.rows[0].key_version||!requireRetainedPrivacyCrypto(crypto).matchesFingerprint(String(result.rows[0].subject_key),purchaser.country,purchaser.identityNumber)||!requireRetainedPrivacyCrypto(crypto).matchesFingerprint((v.identity as {verifiedSubjectKey:string}).verifiedSubjectKey,purchaser.country,purchaser.identityNumber))refuse('購買身份key或核實證據不匹配');
 return {...input,termsVersion:o.configSnapshot.termsVersion,evidenceReference:`MALL_ANCHOR_${orderId}`,claimant:purchaser,purchaser};
}};}
