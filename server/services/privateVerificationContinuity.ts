import {TRPCError} from '@trpc/server';
import type {PrivacyCrypto,VersionedPrivacyCrypto} from './privateVerificationKeyring';
/** Server-only capability check. Missing retained-key readers must fail closed, never relabel old evidence. */
export function requireRetainedPrivacyCrypto(crypto:PrivacyCrypto):VersionedPrivacyCrypto {
 const versioned=crypto as Partial<VersionedPrivacyCrypto>;
 if(crypto.readiness().length||['hasFingerprintVersion','matchesFingerprint','matchesBankToken','fingerprintCandidates','bankTokenCandidates','keyVersions'].some(k=>typeof versioned[k as keyof VersionedPrivacyCrypto]!=='function'))throw new TRPCError({code:'PRECONDITION_FAILED',message:'私密資料保留版本尚未確認'});
 return crypto as VersionedPrivacyCrypto;
}
export function retainedFingerprintVersion(crypto:PrivacyCrypto,stored:string):string {
 const match=typeof stored==='string'?/^(.+)_([a-f0-9]{64})$/.exec(stored):null;
 if(!match||!requireRetainedPrivacyCrypto(crypto).hasFingerprintVersion(match[1]))throw new TRPCError({code:'PRECONDITION_FAILED',message:'私密資料版本無法確認'});
 return match[1];
}
