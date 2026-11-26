import { createHash } from 'node:crypto';
import { TRPCError } from '@trpc/server';
import { readPrivacyKeyringEnvironment } from './privateVerificationKeyring';
import { createPrivateS3Adapter, privateS3ConfigFromEnvironment } from './privateS3Adapter';
export { createPrivateS3Adapter } from './privateS3Adapter';
export type { PrivateS3Config } from './privateS3Adapter';
export { createPrivacyCrypto, readPrivacyKeyringEnvironment } from './privateVerificationKeyring';
export type { PrivacyCrypto, PrivateCipher, PrivacyCryptoConfig, VersionedPrivacyCrypto } from './privateVerificationKeyring';
export function privacyUnavailable(message='私密儲存或驗證設定未完成'): never { throw new TRPCError({code:'PRECONDITION_FAILED',message}); }
export const sha256 = (data: string|Uint8Array) => createHash('sha256').update(data).digest('hex');
export interface PrivateObjectAdapter {
  providerName:string;
  readiness():string[];
  /** Configuration alone is not verified network policy. Legacy injected adapters may omit this. */
  configurationReadiness?():string[];
  assertPrivate():Promise<void>;
  put(key:string,payload:Uint8Array,metadata:Record<string,string>):Promise<void>;
  get(key:string,metadata:Record<string,string>):Promise<Buffer>;
  delete(key:string):Promise<void>;
  /** Reconcile the SAME private object. Missing IAM/policy, 403, transport and metadata mismatch are UNKNOWN. */
  inspect?(key:string,metadata:Record<string,string>):Promise<{state:'PRESENT'|'ABSENT'|'UNKNOWN'}>;
}
/** Called only by the configured server factory, never module import. Test callers use config mocks. */
export function readPrivacyEnvironment(env:Record<string,string|undefined>) {
  return {crypto:readPrivacyKeyringEnvironment(env),objects:createPrivateS3Adapter(privateS3ConfigFromEnvironment(env))};
}
