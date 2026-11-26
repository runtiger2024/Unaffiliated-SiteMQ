import { createPublicKey, verify } from 'node:crypto';
import { z } from 'zod';
import { identityInput, privacyId } from '../../shared/privateVerification';
import { privacyUnavailable, type PrivacyCrypto } from './privateVerificationObjects';
import type { ShipmentPrivateSourceProofProvider } from './agentRewardBusinessBridge';

const binding = z.object({caseId:privacyId,purchaseReference:privacyId,ownerId:z.number().int().positive(),paymentId:z.number().int().positive(),proofEventId:z.number().int().positive()}).strict();
const proof = binding.extend({iss:z.string().min(1),aud:z.string().min(1),iat:z.number().int(),exp:z.number().int(),jti:privacyId,termsVersion:privacyId,claimant:identityInput,purchaser:identityInput}).strict();
type OriginalBinding = z.infer<typeof binding>;
export interface TrustedIdentityEvidenceSource {
  /** Server-owned provider lookup over an authenticated channel. Never pass admin/member names, photos or JWS here. */
  loadSignedProof(input:OriginalBinding):Promise<string>;
}
export interface IdentityProviderConfiguration {
  issuer?:string; audience?:string; publicKeys?:Record<string,string>; source?:TrustedIdentityEvidenceSource;
  clock?:()=>Date; maximumAgeSeconds?:number;
}
const name=(v:string)=>v.normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase();
function decode(v:string){if(!/^[A-Za-z0-9_-]+$/.test(v))privacyUnavailable('IDENTITY_PROVIDER_JWS_INVALID');const bytes=Buffer.from(v,'base64url');if(bytes.toString('base64url')!==v)privacyUnavailable('IDENTITY_PROVIDER_JWS_INVALID');return bytes;}
/** Offline cryptographic verification only. Pinned Ed25519 public keys are not identity evidence by themselves.
 * The authenticated source is explicit and absent by default; no photo/name/verified boolean fallback. */
export function createAuthenticatedShipmentIdentityProvider(crypto:PrivacyCrypto,config:IdentityProviderConfiguration):ShipmentPrivateSourceProofProvider & {readiness():string[]} {
 const readiness=()=>[...crypto.readiness(),...(!config.issuer||!config.audience||!Object.keys(config.publicKeys??{}).length||!config.source?['TRUSTED_IDENTITY_PROVIDER_NOT_CONFIGURED']:[])];
 return {readiness,async resolve(_tx,raw){
  if(readiness().length)privacyUnavailable(readiness().join(','));
  const input=binding.parse(raw),compact=await config.source!.loadSignedProof(input);
  if(typeof compact!=='string'||compact.length>32768)privacyUnavailable('IDENTITY_PROVIDER_JWS_INVALID');
  const parts=compact.split('.');if(parts.length!==3)privacyUnavailable('IDENTITY_PROVIDER_JWS_INVALID');
  try {
   const header=z.object({alg:z.literal('EdDSA'),kid:privacyId,typ:z.literal('JWT')}).strict().parse(JSON.parse(decode(parts[0]).toString('utf8')));
   const pem=config.publicKeys![header.kid];if(!pem)privacyUnavailable('IDENTITY_PROVIDER_KEY_UNKNOWN');
   const key=createPublicKey(pem);if(key.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(`${parts[0]}.${parts[1]}`),key,decode(parts[2])))privacyUnavailable('IDENTITY_PROVIDER_SIGNATURE_INVALID');
   const facts=proof.parse(JSON.parse(decode(parts[1]).toString('utf8'))),now=Math.floor((config.clock?.()??new Date()).getTime()/1000),maxAge=config.maximumAgeSeconds??300;
   if(!Number.isSafeInteger(maxAge)||maxAge<1||maxAge>3600||facts.iss!==config.issuer||facts.aud!==config.audience||facts.iat>now||facts.exp<=now||facts.exp<=facts.iat||facts.exp-facts.iat>maxAge||now-facts.iat>maxAge)privacyUnavailable('IDENTITY_PROVIDER_PROOF_EXPIRED_OR_WRONG_AUTHORITY');
   for(const k of Object.keys(input) as (keyof OriginalBinding)[])if(facts[k]!==input[k])privacyUnavailable('IDENTITY_PROVIDER_ORIGINAL_BINDING_MISMATCH');
   const subject=crypto.fingerprint(facts.claimant.country,facts.claimant.identityNumber);
   if(subject!==crypto.fingerprint(facts.purchaser.country,facts.purchaser.identityNumber)||name(facts.claimant.fullName)!==name(facts.purchaser.fullName))privacyUnavailable('IDENTITY_PROVIDER_SUBJECT_MISMATCH');
   return {...input,verifiedSubjectKey:subject,claimant:facts.claimant,purchaser:facts.purchaser,termsVersion:facts.termsVersion,evidenceReference:facts.jti,verifiedAt:new Date(facts.iat*1000).toISOString()};
  } catch {return privacyUnavailable('IDENTITY_PROVIDER_PROOF_NOT_AUTHENTICATED');}
 }};
}
