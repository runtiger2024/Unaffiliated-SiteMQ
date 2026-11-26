import {z} from 'zod';
import {privacyId} from '../../shared/privateVerification';
import {privacyUnavailable} from './privateVerificationObjects';
import type {TrustedIdentityEvidenceSource} from './privateVerificationIdentityProvider';
export interface PrivateIdentityHttpConfiguration {endpoint:string;bearerToken:string;timeoutMs?:number;}
/** Server-only deployment-owned endpoint and token. This is our source contract, NOT a guessed vendor API.
 * No redirects, cookies, arbitrary caller URL, automatic retries or constructor I/O. */
export function createPrivateIdentityHttpSource(config:PrivateIdentityHttpConfiguration,request:typeof fetch=globalThis.fetch):TrustedIdentityEvidenceSource {
 const url=new URL(config.endpoint);if(url.protocol!=='https:'||url.username||url.password||url.hash||url.search||config.bearerToken.length<32||/[\r\n\s]/.test(config.bearerToken))privacyUnavailable('可信身分HTTPS來源配置不完整');
 const timeout=config.timeoutMs??10000;if(!Number.isSafeInteger(timeout)||timeout<100||timeout>15000)privacyUnavailable('來源timeout配置無效');
 const input=z.object({caseId:privacyId,purchaseReference:privacyId,ownerId:z.number().int().positive(),paymentId:z.number().int().positive(),proofEventId:z.number().int().positive()}).strict();
 return {async loadSignedProof(raw){const body=input.parse(raw);let r:Response;try{r=await request(url,{method:'POST',headers:{authorization:`Bearer ${config.bearerToken}`,'content-type':'application/json',accept:'application/jose'},body:JSON.stringify(body),redirect:'error',credentials:'omit',signal:AbortSignal.timeout(timeout)});}catch{return privacyUnavailable('可信身分來源結果未知；請查原案，不自動重送');}
 if(!r.ok||r.headers.get('content-type')?.split(';')[0].trim()!=='application/jose')privacyUnavailable('可信身分來源拒絕或格式錯誤');
 const reader=r.body?.getReader();if(!reader)privacyUnavailable('可信身分來源缺proof');let size=0;const chunks:Uint8Array[]=[];for(;;){const {done,value}=await reader!.read();if(done)break;size+=value.length;if(size>32768){await reader!.cancel();privacyUnavailable('可信proof超限');}chunks.push(value);}return Buffer.concat(chunks).toString('utf8');}};
}
