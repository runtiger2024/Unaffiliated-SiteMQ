import {createPublicKey} from 'node:crypto';
import {createCompleteStageRuntime,type CompleteStageRuntimeConfiguration} from './completeStageRuntime';
import {createPrivateIdentityHttpSource,type PrivateIdentityHttpConfiguration} from './privateIdentityHttpSource';
import {privacyUnavailable} from './privateVerificationObjects';
/** Only this central explicit allowlist may cross from deployment configuration to private runtime.
 * This module never reads process.env/.env and never opens any network/database connection. */
export const COMPLETE_STAGE_PRIVATE_ENV_ALLOWLIST=Object.freeze([
 'PRIVATE_VERIFICATION_AES_KEY_BASE64','PRIVATE_VERIFICATION_AES_KEY_VERSION','PRIVATE_VERIFICATION_HMAC_KEY_BASE64','PRIVATE_VERIFICATION_HMAC_KEY_VERSION',
 'PRIVATE_VERIFICATION_AES_KEYRING_JSON','PRIVATE_VERIFICATION_HMAC_KEYRING_JSON','PRIVATE_VERIFICATION_CIPHER_FORMAT',
 'PRIVATE_VERIFICATION_S3_EXPECTED_BUCKET_OWNER','PRIVATE_VERIFICATION_S3_SSE','PRIVATE_VERIFICATION_S3_KMS_KEY_ARN','PRIVATE_VERIFICATION_S3_POLICY_SHA256','PRIVATE_VERIFICATION_S3_LIFECYCLE_SHA256',
 'PRIVATE_VERIFICATION_S3_BUCKET','PRIVATE_VERIFICATION_S3_REGION','PRIVATE_VERIFICATION_S3_ACCESS_KEY_ID','PRIVATE_VERIFICATION_S3_SECRET_ACCESS_KEY','PRIVATE_VERIFICATION_S3_SESSION_TOKEN','PRIVATE_VERIFICATION_LIFECYCLE_APPROVED','PRIVATE_VERIFICATION_ACCESS_POLICY_APPROVED',
 // Credential mapping only. Same-account confirmation and formal proof NEVER come from ENV.
 'CLOUDINARY_CLOUD_NAME','CLOUDINARY_API_KEY','CLOUDINARY_API_SECRET',
] as const);
export interface ApprovedCompleteStageBootstrap {approvalReference:string;configuration:Omit<CompleteStageRuntimeConfiguration,'env'|'identityProvider'|'manualIdentity'>;privacyEnvironment?:Record<string,string|undefined>;identity:{mode:'MANUAL_REGISTRY'}|{mode:'SIGNED_HTTPS';issuer:string;audience:string;publicKeys:Record<string,string>;http:PrivateIdentityHttpConfiguration;maximumAgeSeconds?:number};}
export function allowlistedPrivateEnvironment(raw:Record<string,string|undefined>){const result:Record<string,string|undefined>={};for(const k of COMPLETE_STAGE_PRIVATE_ENV_ALLOWLIST)if(raw[k]!==undefined)result[k]=raw[k];return Object.freeze(result);}
/** Defaults OFF. Already approved inputs yield the exact same composed runtime used by every API/cleanup.
 * Returning configured runtime is NOT provider verification, schedule registration, or feature flag approval. */
export function createCompleteStageBootstrap(input?:ApprovedCompleteStageBootstrap,request:typeof fetch=globalThis.fetch){
 if(!input)return createCompleteStageRuntime();
 if(!/^[A-Za-z0-9_-]{8,160}$/.test(input.approvalReference)||!input.identity)privacyUnavailable('受控bootstrap缺批准紀錄與可信source');
 const configuration:CompleteStageRuntimeConfiguration={...input.configuration,env:input.privacyEnvironment?allowlistedPrivateEnvironment(input.privacyEnvironment):undefined};
 if(input.identity.mode==='MANUAL_REGISTRY')configuration.manualIdentity={enabled:true};
 else if(input.identity.mode==='SIGNED_HTTPS'){
 const source=input.identity;if(!source.issuer||!source.audience||!Object.keys(source.publicKeys).length)privacyUnavailable('signed source缺固定issuer／audience／publickey');
 for(const [id,pem] of Object.entries(source.publicKeys)){if(!/^[A-Za-z0-9_-]{1,160}$/.test(id)||createPublicKey(pem).asymmetricKeyType!=='ed25519')privacyUnavailable('來源公鑰須為固定Ed25519');}
 configuration.identityProvider={issuer:source.issuer,audience:source.audience,publicKeys:{...source.publicKeys},source:createPrivateIdentityHttpSource(source.http,request),maximumAgeSeconds:source.maximumAgeSeconds};
 }else privacyUnavailable('未知身分來源配置');
 const runtime=createCompleteStageRuntime(configuration),blockers=[...runtime.privateRuntime.crypto.readiness(),...(runtime.objects.configurationReadiness?.()??runtime.objects.readiness())];if(blockers.length)privacyUnavailable(`受控bootstrap配置不完整：${blockers.join(',')}`);
 return runtime;
}
