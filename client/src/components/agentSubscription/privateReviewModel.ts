import type {VerificationApplicationDTO} from '@shared/privateVerification';
/** Terminal rounds may be replaced; never overwrite a draft/submitted case. */
export function canStartPrivateRound(application:Pick<VerificationApplicationDTO,'status'>|null|undefined){return !application||application.status==='REJECTED'||application.status==='APPROVED';}
export function manualReceiptEvidence(receipt:unknown,pending:string,applicationId:string,revision:number):string|null{
 const r=receipt as {state?:unknown;result?:{state?:unknown;registryId?:unknown;applicationId?:unknown;applicationRevision?:unknown;operationKey?:unknown;externalIdentityVerified?:unknown}};
 const value=r?.result;
 if(r?.state!=='CONFIRMED'||value?.state!=='MANUALLY_RECORDED'||value.operationKey!==pending||value.applicationId!==applicationId||value.applicationRevision!==revision||value.externalIdentityVerified!==false||typeof value.registryId!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(value.registryId))return null;
 return `MANUAL_${value.registryId}`;
}
export function privateMutationDefinitelyRejected(error:unknown){const code=(error as {data?:{code?:string}})?.data?.code;return !!code&&['BAD_REQUEST','FORBIDDEN','UNAUTHORIZED','CONFLICT','PRECONDITION_FAILED','NOT_FOUND'].includes(code);}
export function allCurrentPrivateDocumentsRead(application:Pick<VerificationApplicationDTO,'documents'>,confirmed:ReadonlySet<string>){return application.documents.length===3&&new Set(application.documents.map(d=>d.slot)).size===3&&application.documents.every(d=>d.status==='UPLOADED'&&confirmed.has(d.documentId));}
