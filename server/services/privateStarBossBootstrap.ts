import {z} from 'zod';
import type {ApprovedCompleteStageBootstrap} from './completeStageBootstrap';
import {readPrivacyKeyringEnvironment} from './privateVerificationObjects';
import {privateVerificationPolicySchema,type PrivateVerificationPolicy} from '../../shared/privateVerificationConsent';
import {privateVerificationPolicyTools} from './privateVerificationConsent';
import type {PrivateCloudinaryServerConfiguration} from './privateCloudinaryFactory';
const reference=z.string().regex(/^[A-Za-z0-9_-]{8,160}$/).refine(v=>!/(?:synthetic|fake|test|candidate)/i.test(v));
export const STAR_BOSS_PRIVATE_ENV_ALLOWLIST=Object.freeze(['PRIVATE_VERIFICATION_AES_KEY_BASE64','PRIVATE_VERIFICATION_AES_KEY_VERSION','PRIVATE_VERIFICATION_HMAC_KEY_BASE64','PRIVATE_VERIFICATION_HMAC_KEY_VERSION','PRIVATE_VERIFICATION_AES_KEYRING_JSON','PRIVATE_VERIFICATION_HMAC_KEYRING_JSON','PRIVATE_VERIFICATION_CIPHER_FORMAT','CLOUDINARY_CLOUD_NAME','CLOUDINARY_API_KEY','CLOUDINARY_API_SECRET'] as const);
export const starBossPrivateDeploymentReceiptSchema=z.object({source:z.literal('FORMAL_SERVER_OWNED_DEPLOYMENT_RECEIPT'),approvalReference:reference,sourceSha256:z.string().regex(/^[a-f0-9]{64}$/),approvedAt:z.string().datetime(),revoked:z.literal(false),identityMode:z.literal('MANUAL_REGISTRY'),cloudName:z.string().regex(/^[a-z0-9][a-z0-9_-]{0,62}$/),privacySchemaVersion:z.literal(1),annualBindingSchemaVersion:z.literal(1),cryptoKeyVersion:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/),cryptoFingerprintVersion:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/),documentPolicy:privateVerificationPolicySchema}).strict();
export type StarBossPrivateDeploymentReceipt=z.infer<typeof starBossPrivateDeploymentReceiptSchema>;
export interface StarBossPrivateBootstrapDependencies {
 /** Server-authenticated persisted receipt reader. Must verify approval authority/revocation and exact release SHA.
  * Do not expose this helper to RPC or create reader from client/config JSON. */
 receipts:{read(reference:string):Promise<StarBossPrivateDeploymentReceipt|null>};
 cloudinaryEvidenceReader:NonNullable<PrivateCloudinaryServerConfiguration['evidenceReader']>;
 clock?:()=>Date;
}
/** Finite startup-only helper. Does not read env, DB, keys or network itself; parent supplies allowed sources.
 * Missing authority returns real fail-closed reasons. Returned configured candidate is NOT provider ready. */
export async function loadStarBossPrivateBootstrap(input:{approvalReference:string;expectedSourceSha256:string;expectedCloudName:string;environment:Record<string,string|undefined>},dependencies:StarBossPrivateBootstrapDependencies):Promise<{state:'CONFIGURED_CANDIDATE';blockers:string[];bootstrap:ApprovedCompleteStageBootstrap}|{state:'UNAVAILABLE';blockers:string[];bootstrap:null}>{
 const fail=(...blockers:string[])=>({state:'UNAVAILABLE' as const,blockers,bootstrap:null});
 if(!reference.safeParse(input.approvalReference).success||!/^[a-f0-9]{64}$/.test(input.expectedSourceSha256))return fail('PRIVATE_DEPLOYMENT_RECEIPT_REFERENCE_INVALID');
 let receipt:StarBossPrivateDeploymentReceipt;try{const raw=await dependencies.receipts.read(input.approvalReference);const parsed=starBossPrivateDeploymentReceiptSchema.safeParse(raw);if(!parsed.success)return fail('PRIVATE_DEPLOYMENT_RECEIPT_MISSING_OR_UNTRUSTED');receipt=parsed.data;}catch{return fail('PRIVATE_DEPLOYMENT_RECEIPT_READER_UNAVAILABLE');}
 const now=(dependencies.clock?.()??new Date()).toISOString();
 if(receipt.approvalReference!==input.approvalReference||receipt.sourceSha256!==input.expectedSourceSha256||receipt.cloudName!==input.expectedCloudName||Date.parse(receipt.approvedAt)>Date.parse(now))return fail('PRIVATE_DEPLOYMENT_RECEIPT_BINDING_MISMATCH');
 const env:Record<string,string|undefined>={};for(const key of STAR_BOSS_PRIVATE_ENV_ALLOWLIST)if(input.environment[key]!==undefined)env[key]=input.environment[key];Object.freeze(env);
 let crypto:ReturnType<typeof readPrivacyKeyringEnvironment>;try{crypto=readPrivacyKeyringEnvironment(env);}catch{return fail('PRIVATE_CRYPTO_KEYRING_INVALID');}
 const blockers=crypto.readiness();if(blockers.length)return fail(...blockers);
 if(crypto.keyVersion!==receipt.cryptoKeyVersion||crypto.fingerprintVersion!==receipt.cryptoFingerprintVersion)return fail('PRIVATE_CRYPTO_RECEIPT_VERSION_MISMATCH');
 try{privateVerificationPolicyTools(receipt.documentPolicy as PrivateVerificationPolicy).assertApproved(now);}catch{return fail('PRIVATE_DOCUMENT_POLICY_NOT_APPROVED');}
 if(!dependencies.cloudinaryEvidenceReader||typeof dependencies.cloudinaryEvidenceReader.read!=='function')return fail('PRIVATE_CLOUDINARY_FORMAL_EVIDENCE_READER_MISSING');
 return {state:'CONFIGURED_CANDIDATE',blockers:['PRIVATE_PROVIDER_LIVE_VERIFICATION_REQUIRED','PRIVATE_DATABASE_SCHEMA_CATALOG_VERIFICATION_REQUIRED'],bootstrap:{approvalReference:receipt.approvalReference,privacyEnvironment:env,identity:{mode:'MANUAL_REGISTRY'},configuration:{privacy:{crypto,policy:receipt.documentPolicy,annualIdentity:{expectedCloudName:receipt.cloudName}},cloudinary:{expectedCloudName:receipt.cloudName,evidenceReader:dependencies.cloudinaryEvidenceReader}}}};
}
