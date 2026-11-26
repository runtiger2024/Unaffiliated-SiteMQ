import {syntheticPrivateS3Fixture} from './privateS3SyntheticFixture';
import {describe,it,expect,vi} from 'vitest';
import {PgDialect} from 'drizzle-orm/pg-core';
import {createPrivateS3Adapter} from './services/privateVerificationObjects';
import {assertCurrentPrivateSourceForApproval} from './services/privateSourceRoundGuard';
import {createPrivateMallSourceClaims} from './services/privateMallSourceClaims';
import {createPrivacyCrypto} from './services/privateVerificationObjects';
const {config,replies}=syntheticPrivateS3Fixture('synthetic-private-bucket');
const metadata={sha256:'a'.repeat(64),'package-id':'1','warehouse-id':'2'},key='private-verification/warehouse/2/1/synthetic';
function s3(status:number,change=false,throwHead=false){const calls:any[]=[],request=vi.fn(async(url:any,init:any)=>{calls.push({url:String(url),...init});if(init.method==='HEAD'){if(throwHead)throw Error('synthetic timeout');return new Response(null,{status,headers:{etag:'"synthetic-etag"','x-amz-server-side-encryption':'AES256','x-amz-meta-sha256':change?'b'.repeat(64):metadata.sha256,'x-amz-meta-package-id':'1','x-amz-meta-warehouse-id':'2'}});}const query=Array.from(new URL(String(url)).searchParams.keys())[0];const body=replies[query];return new Response(body);});return{adapter:createPrivateS3Adapter(config,request as any),request,calls};}
describe('13 IAM-scoped original private object HEAD reconciliation (all mocked HTTPS)',()=>{
 it('HEAD 404 only is ABSENT; signed same fixed object key; no DELETE',async()=>{const h=s3(404);expect(await h.adapter.inspect!(key,metadata)).toEqual({state:'ABSENT'});const head=h.calls.find(c=>c.method==='HEAD');expect(head.url).toBe(`https://${config.bucket}.s3.${config.region}.amazonaws.com/${key}`);expect(head.headers.authorization).toContain('AWS4-HMAC-SHA256');expect(head.redirect).toBe('error');expect(h.calls.some(c=>c.method==='DELETE')).toBe(false);});
 it.each([403,500,400])('HTTP %i is UNKNOWN not false absence',async status=>{const h=s3(status);expect(await h.adapter.inspect!(key,metadata)).toEqual({state:'UNKNOWN'});});
 it('HEAD 200 metadata match is PRESENT',async()=>{expect(await s3(200).adapter.inspect!(key,metadata)).toEqual({state:'PRESENT'});});
 it('metadata swapped and network timeout are UNKNOWN',async()=>{expect(await s3(200,true).adapter.inspect!(key,metadata)).toEqual({state:'UNKNOWN'});expect(await s3(200,false,true).adapter.inspect!(key,metadata)).toEqual({state:'UNKNOWN'});});
});
// Render the real guard's SQL, but never connect to a database. The first application
// routing read is not source evidence and must not accidentally receive fabricated read rows.
function sourceGuardHarness(options:{annual?:boolean;stringDto?:boolean;sourceCount?:number;readCount?:number}={}){
 const queries:ReturnType<PgDialect['sqlToQuery']>[]=[],dto={purchaseReference:options.annual?'AGENT_SUBSCRIPTION_10':'MALL-100',ownerId:1,round:2};
 const execute=vi.fn(async(q:any)=>{
  const query=new PgDialect().sqlToQuery(q);queries.push(query);
  if(query.sql.startsWith('SELECT dto FROM private_verification_entities'))return {rows:[{dto:options.stringDto?JSON.stringify(dto):dto}]};
  if(query.sql.includes('private_identity_source_bindings')||query.sql.includes('private_annual_identity_bindings'))return {rows:Array.from({length:options.sourceCount??1},()=>({evidence_reference:'manual1'}))};
  if(query.sql.includes('private_verification_audit'))return {rows:['front','back','bank'].slice(0,options.readCount??3).map(target_id=>({target_id}))};
  throw Error('Unexpected synthetic guard query');
 });
 return {queries,execute,tx:{execute} as any};
}
function expectCurrentReviewerReads(query:ReturnType<PgDialect['sqlToQuery']>){
 expect(query.params).toEqual(['case1',4,9]);
 expect(query.sql).toContain('SELECT DISTINCT a.target_id');
 expect(query.sql).toContain("v.kind='APPLICATION' AND v.id=");
 expect(query.sql).toContain('v.revision=');expect(query.sql).toContain('a.actor_id=');expect(query.sql).toContain('a.owner_id=v.owner_id');
 expect(query.sql).toContain("jsonb_array_length(v.dto->'documentIds')=3");
 expect(query.sql).toContain("a.action='READ_DOCUMENT_CONFIRMED'");
 expect(query.sql).toContain("a.target_id IN (SELECT jsonb_array_elements_text(v.dto->'documentIds'))");
}
describe('13 review current source / executor ownership',()=>{
 it('no executor or empty current revision source truthfully rejects',async()=>{await expect(assertCurrentPrivateSourceForApproval({} as any,'case1',4,9)).rejects.toThrow('同TX');await expect(assertCurrentPrivateSourceForApproval({execute:async()=>({rows:[]})} as any,'case1',4,9)).rejects.toThrow('本輪');});
 it('guard routes application then locks exact current revision and THIS reviewer successful three reads',async()=>{
  const h=sourceGuardHarness();await assertCurrentPrivateSourceForApproval(h.tx,'case1',4,9);
  expect(h.execute).toHaveBeenCalledTimes(3);
  expect(h.queries[0].params).toEqual(['case1']);expect(h.queries[0].sql).toBe("SELECT dto FROM private_verification_entities WHERE kind='APPLICATION' AND id=$1");
  expect(h.queries[1].params).toEqual(['case1',4]);
  expect(h.queries[1].sql).toBe('SELECT evidence_reference FROM private_identity_source_bindings WHERE application_id=$1 AND application_revision=$2 FOR SHARE');
  expectCurrentReviewerReads(h.queries[2]);
 });
 it('annual source parent bridge pins current application/revision/owner/round and independent manual registry in same TX',async()=>{
  const h=sourceGuardHarness({annual:true,stringDto:true});await assertCurrentPrivateSourceForApproval(h.tx,'case1',4,9);
  expect(h.execute).toHaveBeenCalledTimes(3);expect(h.queries[0].params).toEqual(['case1']);
  const source=h.queries[1];expect(source.params).toEqual(['case1',4,1,2]);
  expect(source.sql).toContain('FROM private_annual_identity_bindings b JOIN private_identity_manual_registry m');
  expect(source.sql).toContain('m.application_id=b.application_id AND m.application_revision=b.application_revision');
  expect(source.sql).toContain('JOIN private_annual_identity_facts f ON f.evidence_reference=b.evidence_reference AND f.registry_id=m.id');
  expect(source.sql).toContain('b.application_id=$1 AND b.application_revision=$2 AND b.owner_id=$3');
  expect(source.sql).toContain('m.owner_id=b.owner_id AND m.round=$4 AND m.actor_id<>b.owner_id');
  expect(source.sql).toContain("f.external_identity_verified=false AND b.source_kind='COMPANY_MANUAL_ANNUAL' FOR SHARE OF b,m,f");
  expect(source.sql).not.toContain('private_identity_source_bindings');expectCurrentReviewerReads(h.queries[2]);
 });
 it.each([false,true])('missing or ambiguous current source rejects before reads, annual=%s',async annual=>{
  for(const sourceCount of [0,2]){
   const h=sourceGuardHarness({annual,sourceCount});
   await expect(assertCurrentPrivateSourceForApproval(h.tx,'case1',4,9)).rejects.toMatchObject({code:'PRECONDITION_FAILED',message:expect.stringContaining('本輪')});
   expect(h.execute).toHaveBeenCalledTimes(2);expect(h.queries.some(q=>q.sql.includes('private_verification_audit'))).toBe(false);
  }
 });
 it.each([false,true])('source alone, issued tokens or fewer than THIS reviewer three current successful reads cannot approve, annual=%s',async annual=>{
  for(const readCount of [0,1,2]){
   const h=sourceGuardHarness({annual,readCount});
   await expect(assertCurrentPrivateSourceForApproval(h.tx,'case1',4,9)).rejects.toMatchObject({code:'PRECONDITION_FAILED',message:expect.stringContaining('先成功讀取本輪三張')});
   expect(h.execute).toHaveBeenCalledTimes(3);expectCurrentReviewerReads(h.queries[2]);
  }
 });
 it('unknown reviewer cannot use valid source or issue a read query',async()=>{
  for(const actorId of [0,-1,1.5,NaN]){
   const h=sourceGuardHarness();await expect(assertCurrentPrivateSourceForApproval(h.tx,'case1',4,actorId)).rejects.toMatchObject({code:'PRECONDITION_FAILED',message:'核准人員身份未知'});
   expect(h.execute).toHaveBeenCalledTimes(2);expect(h.queries.some(q=>q.sql.includes('private_verification_audit'))).toBe(false);
  }
 });
 it('claims resolver uses original passed TX, never a second DB lookup',async()=>{const crypto=createPrivacyCrypto({encryptionKey:Buffer.alloc(32,1),fingerprintKey:Buffer.alloc(32,2),keyVersion:'aes1',fingerprintVersion:'hmac1'}),id={country:'TW',identityNumber:'A123456789',fullName:'合成姓名'},input={ownerId:1,claimReference:'claim1',purchaseReference:'MALL-100'},cipher=crypto.encrypt(Buffer.from(JSON.stringify({claimant:id,purchaser:id})),'claims:1:claim1:MALL-100');const database=vi.fn(async()=>null),execute=vi.fn(async()=>({rows:[{terms_version:'terms1',evidence_reference:'source1',encrypted_payload:cipher,key_version:'hmac1',subject_key:crypto.fingerprint('TW',id.identityNumber)}]}));const r=await createPrivateMallSourceClaims(database,crypto).resolve(input,{execute} as any);expect(r.evidenceReference).toBe('source1');expect(execute).toHaveBeenCalledTimes(1);expect(database).not.toHaveBeenCalled();});
});
