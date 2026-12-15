import { createHash, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { createMembershipLifecycleOperations } from './businessMembershipLifecycle';
import { membershipNotice, membershipAcknowledgementText, membershipConfigSchema, emptyMembershipConfig, stableMembershipJson, applyMembershipSchema, saveMembershipSchema, proofMembershipSchema, approveMembershipSchema, type MembershipConfig, type MembershipCatalog, type MembershipApplication, type MembershipMine, type MembershipReceipt, type BankInstructions } from '../../shared/businessMembership';
export type MembershipActor = { id: number; admin?: boolean };
type Tx = Pick<NodePgDatabase<any>, 'execute'>;
const fail = (message: string, code: 'CONFLICT'|'FORBIDDEN'|'PRECONDITION_FAILED'|'BAD_REQUEST'|'NOT_FOUND' = 'PRECONDITION_FAILED'): never => { throw new TRPCError({ code, message }); };
const hash = (v: unknown) => createHash('sha256').update(stableMembershipJson(v)).digest('hex');
const rows = async (tx: Tx, q: ReturnType<typeof sql>) => (await tx.execute(q)).rows as Record<string, any>[];
const bankSchema = z.object({ bankName: z.string().trim().min(1), account: z.string().trim().min(1), holder: z.string().trim().min(1), branch: z.string().optional() });
const parsed = (v: unknown): any => typeof v === 'string' ? JSON.parse(v) : v;
function cents(v: unknown): number {
  const m = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(String(v)); if (!m) return fail('MEMBERSHIP_EXACT_CENTS_REQUIRED');
  const n = BigInt(m[1])*100n + BigInt((m[2]??'').padEnd(2,'0')||'0');
  if (n>BigInt(Number.MAX_SAFE_INTEGER)) return fail('MEMBERSHIP_AMOUNT_OVERFLOW'); return Number(n);
}
export interface MembershipDependencies {
  getDatabase: () => Promise<NodePgDatabase<any> | null>;
  uploadProof: (key: string, bytes: Buffer, mime: string) => Promise<{url: string}>;
  ownerEmail?: string;
  now?: () => Date;
}
/** Module locks never write original payments, wallets, member levels or points. */
export function createBusinessMembershipService(deps: MembershipDependencies) {
  const now = () => (deps.now?.() ?? new Date()).toISOString();
  async function auth(tx: Tx, actor: MembershipActor) {
    const r = (await rows(tx,sql`SELECT id,role,email,"isActive" FROM users WHERE id=${actor.id} FOR SHARE`))[0];
    if (!r || r.isActive !== true || actor.admin && r.role !== 'admin' && !(deps.ownerEmail && r.email === deps.ownerEmail)) fail('MEMBERSHIP_PERSISTENT_AUTH_REQUIRED','FORBIDDEN');
  }
  async function transaction<T>(actor: MembershipActor | null, work: (tx: Tx) => Promise<T>): Promise<T> {
    const db = await deps.getDatabase(); if (!db) throw new TRPCError({code:'SERVICE_UNAVAILABLE',message:'MEMBERSHIP_DATABASE_UNAVAILABLE'});
    return db.transaction(async tx => { await tx.execute(sql`SELECT pg_advisory_xact_lock(141224,3)`); if(actor) await auth(tx,actor); return work(tx); });
  }
  async function catalog(tx: Tx): Promise<MembershipCatalog> {
    const r = (await rows(tx,sql`SELECT version,dto FROM business_membership_config WHERE id=1 FOR SHARE`))[0];
    if(!r) fail('MEMBERSHIP_SCHEMA_NOT_INITIALIZED');
    const config = membershipConfigSchema.parse(parsed(r.dto));
    const b = (await rows(tx,sql`SELECT value FROM system_settings WHERE "settingKey"='bank_info' FOR SHARE`))[0];
    let bank: BankInstructions|null=null; try { const result=bankSchema.safeParse(parsed(b?.value)); if(result.success)bank=result.data; } catch {}
    return { version:Number(r.version),config,bank,notice:{...membershipNotice},acknowledgementText:membershipAcknowledgementText };
  }
  async function applications(tx: Tx, ownerId: number) {
    return (await rows(tx,sql`SELECT dto FROM business_membership_applications WHERE owner_id=${ownerId} ORDER BY created_at DESC,id DESC FOR UPDATE`)).map(r=>parsed(r.dto) as MembershipApplication);
  }
  async function application(tx: Tx,id:string,actor:MembershipActor) {
    const r=(await rows(tx,sql`SELECT dto FROM business_membership_applications WHERE id=${id}::uuid FOR UPDATE`))[0];
    if(!r) return fail('MEMBERSHIP_APPLICATION_NOT_FOUND','NOT_FOUND'); const a=parsed(r.dto) as MembershipApplication;
    if(!actor.admin && a.accountId!==actor.id)fail('MEMBERSHIP_OWNER_REQUIRED','FORBIDDEN');return a;
  }
  async function saveApplication(tx:Tx,a:MembershipApplication,expectedVersion?:number) {
    if(expectedVersion===undefined) await tx.execute(sql`INSERT INTO business_membership_applications(id,owner_id,version,status,dto) VALUES(${a.id}::uuid,${a.accountId},${a.version},${a.status},${JSON.stringify(a)}::jsonb)`);
    else { const changed=await rows(tx,sql`UPDATE business_membership_applications SET version=${a.version},status=${a.status},dto=${JSON.stringify(a)}::jsonb WHERE id=${a.id}::uuid AND version=${expectedVersion} RETURNING id`); if(changed.length!==1)fail('MEMBERSHIP_VERSION_CONFLICT','CONFLICT'); }
  }
  async function previous(tx:Tx,actor:MembershipActor,kind:MembershipReceipt['kind'],key:string,input:unknown) {
    const r=(await rows(tx,sql`SELECT request_hash,dto FROM business_membership_receipts WHERE actor_id=${actor.id} AND kind=${kind} AND operation_key=${key}`))[0];
    if(!r)return null;if(r.request_hash!==hash(input))fail('MEMBERSHIP_IDEMPOTENCY_CONFLICT','CONFLICT');return parsed(r.dto) as MembershipReceipt;
  }
  async function receipt(tx:Tx,actor:MembershipActor,kind:MembershipReceipt['kind'],key:string,input:unknown,result?:MembershipReceipt['result'],state:'CONFIRMED'|'UNKNOWN'='CONFIRMED') {
    const dto:MembershipReceipt={state,kind,operationKey:key,canRetry:false,...(result?{result}:{})};
    await tx.execute(sql`INSERT INTO business_membership_receipts(actor_id,kind,operation_key,request_hash,dto) VALUES(${actor.id},${kind},${key},${hash(input)},${JSON.stringify(dto)}::jsonb)`);return dto;
  }
  async function spending(tx:Tx,ownerId:number,config:MembershipConfig,at:string):Promise<MembershipApplication['spending']|null> {
    if(config.spendingBasis==='SINGLE_BASIC_FREIGHT_V2')return {amountCents:0,fromAt:at,throughAt:at,evidenceReference:'SINGLE_BASIC_FREIGHT_V2:NO_PREPURCHASE_SPENDING_REQUIREMENT'};
    if(config.spendingLookbackDays===null || config.spendingBasis!=='DELIVERED_SHIPMENT_PAID_TOTAL_V1')return null;
    const fromAt=new Date(Date.parse(at)-config.spendingLookbackDays*86400000).toISOString();
    // Explicit versioned basis selected by admin: delivered, completed original shipment,
    // actual paid total less refunds, capped at original total. No pending/points/topups.
    const r=await rows(tx,sql`SELECT s.id,s."totalCost"::numeric AS total,
      COALESCE((SELECT SUM(p.amount-COALESCE(p."refundAmount",0)) FROM payments p WHERE p."userId"=s."userId" AND p."relatedType"='shipment' AND p."relatedId"=s.id AND p.status='paid' AND p."paymentDate" IS NOT NULL AND p."paymentDate"<=${at}::timestamptz AND COALESCE(p."refundAmount",0)>=0 AND COALESCE(p."refundAmount",0)<=p.amount),0) AS paid
      FROM shipments s WHERE s."userId"=${ownerId} AND s."completedAt" IS NOT NULL AND s."deliveredAt">=${fromAt}::timestamptz AND s."deliveredAt"<=${at}::timestamptz AND s."totalCost">=0 FOR SHARE OF s`);
    let amount=0n;for(const v of r)amount+=BigInt(Math.min(cents(v.total),cents(v.paid)));
    if(amount>BigInt(Number.MAX_SAFE_INTEGER))fail('MEMBERSHIP_AMOUNT_OVERFLOW');
    return {amountCents:Number(amount),fromAt,throughAt:at,evidenceReference:'DELIVERED_SHIPMENT_PAID_TOTAL_V1:'+hash(r.map(v=>({id:v.id,total:String(v.total),paid:String(v.paid)})))};
  }
  const isActive=(a:MembershipApplication,at:string)=>a.status==='APPROVED' && !!a.startsAt && !!a.endsAt && a.startsAt<=at && at<a.endsAt && !!a.review;
  return {
    ...createMembershipLifecycleOperations(transaction,deps.now),
    publicConfig:()=>transaction(null,catalog),
    adminConfig:(actor:MembershipActor)=>transaction({...actor,admin:true},catalog),
    saveConfig:(actor:MembershipActor,raw:z.input<typeof saveMembershipSchema>)=>{const input=saveMembershipSchema.parse(raw);return transaction({...actor,admin:true},async tx=>{
      const old=await previous(tx,actor,'CONFIG',input.operationKey,input);if(old)return old;
      const current=await catalog(tx);if(current.version!==input.expectedVersion)fail('MEMBERSHIP_CONFIG_CAS_CONFLICT','CONFLICT');
      if(input.config.revision===null && current.version>0)fail('MEMBERSHIP_REVISION_REQUIRED');
      const effectiveAt=input.config.effectiveAt===undefined?current.config.effectiveAt:input.config.effectiveAt;
      if(current.config.effectiveAt&&(!effectiveAt||Date.parse(effectiveAt)!==Date.parse(current.config.effectiveAt)))fail('MEMBERSHIP_EFFECTIVE_AT_IMMUTABLE');
      if(input.config.enabled&&!effectiveAt)fail('MEMBERSHIP_EFFECTIVE_AT_REQUIRED');
      if(!current.config.effectiveAt&&effectiveAt&&Date.parse(effectiveAt)<Date.parse(now()))fail('MEMBERSHIP_NO_RETROACTIVE_EFFECT');
      const config:MembershipConfig={...input.config,...(effectiveAt===undefined?{}:{effectiveAt:current.config.effectiveAt??(effectiveAt?new Date(effectiveAt).toISOString():null)})};
      if(input.config.revision){const existed=await rows(tx,sql`SELECT revision FROM business_membership_versions WHERE revision=${input.config.revision}`);if(existed.length)fail('MEMBERSHIP_REVISION_IMMUTABLE','CONFLICT');}
      const version=current.version+1;
      const changed=await rows(tx,sql`UPDATE business_membership_config SET version=${version},dto=${JSON.stringify(config)}::jsonb WHERE id=1 AND version=${current.version} RETURNING version`);if(changed.length!==1)fail('MEMBERSHIP_CONFIG_CAS_CONFLICT','CONFLICT');
      if(input.config.revision)await tx.execute(sql`INSERT INTO business_membership_versions(revision,version,dto,actor_id) VALUES(${input.config.revision},${version},${JSON.stringify(config)}::jsonb,${actor.id})`);
      return receipt(tx,actor,'CONFIG',input.operationKey,input,{version,config});
    });},
    mine:(actor:MembershipActor)=>transaction(actor,async tx=>{const c=await catalog(tx),at=now(),all=await applications(tx,actor.id);const active=all.find(a=>isActive(a,at));return {accountId:actor.id,application:active??all[0]??null,active:!!active,spending:await spending(tx,actor.id,c.config,at),serverNow:at} satisfies MembershipMine;}),
    apply:(actor:MembershipActor,raw:z.input<typeof applyMembershipSchema>)=>{const input=applyMembershipSchema.parse(raw);return transaction(actor,async tx=>{
      const old=await previous(tx,actor,'APPLY',input.operationKey,input);if(old)return old;
      const c=await catalog(tx);if(!c.config.enabled || c.config.revision!==input.configRevision)fail('MEMBERSHIP_PLAN_NOT_AVAILABLE');
      if(input.noticeVersion!==c.notice.version)fail('MEMBERSHIP_NOTICE_CHANGED_READ_AGAIN');
      if(c.config.annualFeeCents!>0 && !c.bank)fail('MEMBERSHIP_BANK_NOT_CONFIGURED');
      const at=now();if(c.config.effectiveAt&&Date.parse(at)<Date.parse(c.config.effectiveAt))fail('MEMBERSHIP_PLAN_NOT_EFFECTIVE');
      const all=await applications(tx,actor.id);if(all.some(a=>['AWAITING_PROOF','SUBMITTED'].includes(a.status)||a.status==='APPROVED'&&!!a.endsAt&&at<a.endsAt))fail('MEMBERSHIP_EXISTING_APPLICATION','CONFLICT');
      const spend=await spending(tx,actor.id,c.config,at);if(!spend||c.config.spendingBasis!=='SINGLE_BASIC_FREIGHT_V2'&&spend.amountCents<c.config.spendingThresholdCents!)fail('MEMBERSHIP_SPENDING_NOT_ELIGIBLE');
      // Config revision is immutable; termsText stays in the existing application snapshot.
      // Client only supplies acknowledgement and versions, never trusted text or timestamps.
      const a:MembershipApplication={id:randomUUID(),accountId:actor.id,version:1,status:'AWAITING_PROOF',snapshot:c.config,
        consent:{acceptedTerms:true,acknowledgedNotice:true,acceptedAt:at,configRevision:c.config.revision!,configVersion:c.version,
          termsVersion:c.config.revision!,noticeVersion:c.notice.version,noticeText:c.notice.text,acknowledgementText:c.acknowledgementText},
        createdAt:at,startsAt:null,endsAt:null,bank:c.bank,spending:spend!,proof:null,review:null};
      await saveApplication(tx,a);return receipt(tx,actor,'APPLY',input.operationKey,input,{application:a});
    });},
    async submitProof(actor:MembershipActor,raw:z.input<typeof proofMembershipSchema>) {
      const input=proofMembershipSchema.parse(raw),bytes=Buffer.from(input.imageBase64,'base64');
      const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255,png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
      if(bytes.length<16||bytes.length>5*1024*1024||bytes.toString('base64')!==input.imageBase64||!(input.mime==='image/jpeg'?jpeg:png))fail('MEMBERSHIP_IMAGE_INVALID','BAD_REQUEST');
      const imageHash=createHash('sha256').update(bytes).digest('hex');
      const fingerprint={...input,imageBase64:undefined,imageHash};
      const reservation=await transaction(actor,async tx=>{
        const old=await previous(tx,actor,'PROOF',input.operationKey,fingerprint);if(old)return {old};
        const a=await application(tx,input.applicationId,actor);if(a.version!==input.expectedVersion||a.status!=='AWAITING_PROOF'||a.proof)fail('MEMBERSHIP_PROOF_CAS_CONFLICT','CONFLICT');
        if(a.snapshot.annualFeeCents!==input.amountCents||Date.parse(input.transferredAt)>Date.parse(now())||Date.parse(input.transferredAt)<Date.parse(a.createdAt))fail('MEMBERSHIP_PROOF_AMOUNT_OR_DATE_INVALID');
        const used=await rows(tx,sql`SELECT image_hash FROM business_membership_proofs WHERE image_hash=${imageHash}`);if(used.length)fail('MEMBERSHIP_PROOF_ALREADY_USED','CONFLICT');
        a.version++;a.proof={state:'DISPATCHING',operationKey:input.operationKey,amountCents:input.amountCents,accountLast5:input.accountLast5,transferredAt:input.transferredAt,imageHash,url:null};await saveApplication(tx,a,input.expectedVersion);
        await tx.execute(sql`INSERT INTO business_membership_proofs(image_hash,application_id,operation_key) VALUES(${imageHash},${a.id}::uuid,${input.operationKey})`);
        await receipt(tx,actor,'PROOF',input.operationKey,fingerprint,undefined,'UNKNOWN');return {application:a};
      });
      if(reservation.old)return reservation.old;
      let url:string|null=null;try { const saved=await deps.uploadProof(`business-membership/${actor.id}/${input.applicationId}/${imageHash}`,bytes,input.mime);if(!/^https:\/\//.test(saved.url))throw new Error('URL');url=saved.url;}catch{/* Persistent reservation and UNKNOWN receipt MUST survive provider ambiguity. */}
      return transaction(actor,async tx=>{
        const a=await application(tx,input.applicationId,actor);if(a.proof?.operationKey!==input.operationKey||a.proof.state!=='DISPATCHING'||a.status!=='AWAITING_PROOF')fail('MEMBERSHIP_PROOF_RESERVATION_CHANGED','CONFLICT');
        const version=a.version;a.version++;a.proof={...a.proof!,state:url?'READY':'UNKNOWN',url};if(url)a.status='SUBMITTED';await saveApplication(tx,a,version);
        const dto:MembershipReceipt={state:url?'CONFIRMED':'UNKNOWN',kind:'PROOF',operationKey:input.operationKey,canRetry:false,result:{application:a}};
        await tx.execute(sql`UPDATE business_membership_receipts SET dto=${JSON.stringify(dto)}::jsonb WHERE actor_id=${actor.id} AND kind='PROOF' AND operation_key=${input.operationKey}`);return dto;
      });
    },
    review:(actor:MembershipActor,raw:z.input<typeof approveMembershipSchema>)=>{const input=approveMembershipSchema.parse(raw);return transaction({...actor,admin:true},async tx=>{
      const old=await previous(tx,actor,'REVIEW',input.operationKey,input);if(old)return old;
      const a=await application(tx,input.applicationId,{...actor,admin:true});if(a.version!==input.expectedVersion||!['AWAITING_PROOF','SUBMITTED'].includes(a.status))fail('MEMBERSHIP_REVIEW_CAS_CONFLICT','CONFLICT');
      if(a.proof?.state==='DISPATCHING')fail('MEMBERSHIP_PROOF_STILL_DISPATCHING','CONFLICT');
      if(input.decision==='APPROVE'){
        if(a.snapshot.annualFeeCents!==input.confirmedAmountCents || input.confirmedAmountCents>0&&(a.status!=='SUBMITTED'||a.proof?.state!=='READY'||a.proof.amountCents!==input.confirmedAmountCents))fail('MEMBERSHIP_VERIFIED_PROOF_REQUIRED');
        if((await applications(tx,a.accountId)).some(v=>v.id!==a.id&&v.status==='APPROVED'&&!!v.endsAt&&now()<v.endsAt))fail('MEMBERSHIP_PERIOD_OVERLAP','CONFLICT');
        const bankHash=hash(input.bankReference.normalize('NFKC').toUpperCase().replace(/\s+/g,''));
        if((await rows(tx,sql`SELECT application_id FROM business_membership_bank_claims WHERE bank_reference_hash=${bankHash}`)).length)fail('MEMBERSHIP_BANK_RECEIPT_ALREADY_USED','CONFLICT');
        await tx.execute(sql`INSERT INTO business_membership_bank_claims(bank_reference_hash,application_id,amount_cents,admin_id) VALUES(${bankHash},${a.id}::uuid,${input.confirmedAmountCents},${actor.id})`);
        a.startsAt=now();a.endsAt=new Date(Date.parse(a.startsAt)+a.snapshot.validityDays!*86400000).toISOString();a.status='APPROVED';
      }else a.status='REJECTED';
      a.review={adminId:actor.id,at:now(),bankReference:input.bankReference,confirmedAmountCents:input.confirmedAmountCents,note:input.note};a.version++;await saveApplication(tx,a,input.expectedVersion);
      return receipt(tx,actor,'REVIEW',input.operationKey,input,{application:a});
    });},
    adminApplications:(actor:MembershipActor)=>transaction({...actor,admin:true},async tx=>(await rows(tx,sql`SELECT dto FROM business_membership_applications ORDER BY created_at DESC,id DESC LIMIT 100`)).map(r=>parsed(r.dto) as MembershipApplication)),
    receipt:(actor:MembershipActor,kind:MembershipReceipt['kind'],key:string)=>transaction(kind==='CONFIG'||kind==='REVIEW'?{...actor,admin:true}:actor,async tx=>{
      const r=(await rows(tx,sql`SELECT dto FROM business_membership_receipts WHERE actor_id=${actor.id} AND kind=${kind} AND operation_key=${key}`))[0];return r?parsed(r.dto) as MembershipReceipt:{state:'UNKNOWN',kind,operationKey:key,canRetry:false} satisfies MembershipReceipt;
    }),
  };
}
export type BusinessMembershipService = ReturnType<typeof createBusinessMembershipService>;
