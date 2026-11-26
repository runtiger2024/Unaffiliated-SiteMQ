import {sha256} from './privateVerificationObjects';
import type {PrivateCloudinaryFormalEvidence} from './privateCloudinaryFactory';
/** A finite authorized setup receipt: lawful NO-PII anchor retained, exact deleted probe removed.
 * Historical PUT/delete facts never get new timestamps and are not inferred from booleans in ENV. */
export interface PrivateCloudinaryReadonlySetup {
 source:'FORMAL_SERVER_OWNED_VERIFICATION';approvalReference:string;cloudName:string;credentialSha256:string;
 setupVerifiedAt:string;anchor:{publicId:string;assetId:string;version:number;payloadSha256:string;byteLength:number;noPii:true;backupDisabledAtPut:true;authenticatedRawPut:true};
 deletedProbe:{publicId:string;deletedAt:string;fixedSyntheticDeleteAbsent:true};
 anonymousOriginalUrl:string;anonymousDerivedUrl:string;
}
/** Implementations must make fresh bounded provider reads. No cached proof/old observation is allowed.
 * Scoped policy method is REQUIRED: GET config cloud_name plus exact anchor versions=true,
 * parent must report POLICY_READ_UNAVAILABLE, not fabricate policy=true. No PUT/DELETE methods. */
export interface PrivateCloudinaryReadonlyTransport {
 readScopedStoragePolicy(binding:{cloudName:string;credentialSha256:string;anchorPublicId:string}):Promise<{cloudName:string;credentialSha256:string;anchorPublicId:string;resourceType:'raw';deliveryType:'authenticated';restorableBackupVersions:0}>;
 readAnchor(publicId:string):Promise<{publicId:string;assetId:string;version:number;resourceType:'raw';deliveryType:'authenticated';backup:false;bytes:Uint8Array}>;
 readAnonymous(url:string):Promise<{status:number;redirected:false;bodyBytes:0}>;
 readDeletedProbe(publicId:string):Promise<{publicId:string;structuredProviderHttpCode:404}>;
}
const ref=(v:string)=>/^[A-Za-z0-9_-]{8,160}$/.test(v)&&!/(?:synthetic|fake|test|candidate)/i.test(v);
const hash=(v:string)=>/^[a-f0-9]{64}$/.test(v);
/** Parent-owned transport closure must confine credentials/account and provider URL on EVERY call.
 * This reader makes fresh reads on demand, never implicit setup writes or timestamp refresh of old proof. */
export function createPrivateCloudinaryReadonlyEvidenceReader(setup:PrivateCloudinaryReadonlySetup,transport:PrivateCloudinaryReadonlyTransport,clock=()=>new Date()){
 const fixed=JSON.parse(JSON.stringify(setup)) as PrivateCloudinaryReadonlySetup;
 const validUrl=(value:string)=>{try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='res.cloudinary.com'&&!u.port&&!u.username&&!u.password&&u.pathname.startsWith(`/${fixed.cloudName}/`)&&!u.search&&!u.hash&&u.pathname.endsWith(`/${fixed.anchor.publicId}`);}catch{return false;}};
 return {async read(binding:{cloudName:string;credentialSha256:string}):Promise<PrivateCloudinaryFormalEvidence|null>{
  const started=clock().getTime(),a=fixed.anchor,d=fixed.deletedProbe;
  if(fixed.source!=='FORMAL_SERVER_OWNED_VERIFICATION'||!ref(fixed.approvalReference)||binding.cloudName!==fixed.cloudName||binding.credentialSha256!==fixed.credentialSha256||!hash(binding.credentialSha256)||!hash(a.payloadSha256)||!Number.isSafeInteger(a.byteLength)||a.byteLength<1||a.byteLength>8192||!Number.isSafeInteger(a.version)||a.version<1||!a.assetId||a.publicId===d.publicId||!/^private-verification\/verifier\/[A-Za-z0-9_-]+$/.test(a.publicId)||!/^private-verification\/verifier\/[A-Za-z0-9_-]+$/.test(d.publicId)||a.noPii!==true||a.backupDisabledAtPut!==true||a.authenticatedRawPut!==true||d.fixedSyntheticDeleteAbsent!==true||!Number.isFinite(Date.parse(fixed.setupVerifiedAt))||Date.parse(fixed.setupVerifiedAt)>started||!Number.isFinite(Date.parse(d.deletedAt))||Date.parse(d.deletedAt)>started||Date.parse(d.deletedAt)<Date.parse(fixed.setupVerifiedAt)||!validUrl(fixed.anonymousOriginalUrl)||!validUrl(fixed.anonymousDerivedUrl))return null;
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
   const observed=await Promise.race([Promise.all([transport.readScopedStoragePolicy({...binding,anchorPublicId:a.publicId}),transport.readAnchor(a.publicId),transport.readAnonymous(fixed.anonymousOriginalUrl),transport.readAnonymous(fixed.anonymousDerivedUrl),transport.readDeletedProbe(d.publicId)]),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('READ_ONLY_VERIFIER_TIMEOUT')),15000);})]);
   const [policy,anchor,original,derived,deleted]=observed,completed=clock().getTime();
   if(completed<started||completed-started>15000||policy.cloudName!==binding.cloudName||policy.credentialSha256!==binding.credentialSha256||policy.anchorPublicId!==a.publicId||policy.resourceType!=='raw'||policy.deliveryType!=='authenticated'||policy.restorableBackupVersions!==0||anchor.publicId!==a.publicId||anchor.assetId!==a.assetId||anchor.version!==a.version||anchor.resourceType!=='raw'||anchor.deliveryType!=='authenticated'||anchor.backup!==false||!(anchor.bytes instanceof Uint8Array)||anchor.bytes.byteLength!==a.byteLength||sha256(anchor.bytes)!==a.payloadSha256||[original,derived].some(r=>![401,403,404].includes(r.status)||r.redirected!==false||r.bodyBytes!==0)||deleted.publicId!==d.publicId||deleted.structuredProviderHttpCode!==404)return null;
   const verifiedAt=new Date(started).toISOString(),expiresAt=new Date(started+300000).toISOString();
   const evidenceSha256=sha256(JSON.stringify({setupApproval:fixed.approvalReference,setupVerifiedAt:fixed.setupVerifiedAt,deletedAt:d.deletedAt,verifiedAt,policy,anchor:{publicId:anchor.publicId,assetId:anchor.assetId,version:anchor.version,payloadSha256:sha256(anchor.bytes)},original,derived,deleted}));
   return {source:'FORMAL_SERVER_OWNED_VERIFICATION',approvalReference:fixed.approvalReference,proof:{...binding,evidenceSha256,verifiedAt,expiresAt,checks:{authenticatedRawPut:true,backendDownloadHash:true,anonymousOriginalDenied:true,anonymousDerivedDenied:true,fixedSyntheticDeleteAbsent:true,backupDisabledForSyntheticUpload:true}}};
  }catch{return null;}finally{if(timer)clearTimeout(timer);}
 }};
}
