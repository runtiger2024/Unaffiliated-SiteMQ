import {assertCurrentPrivateSourceForApproval} from '../services/privateSourceRoundGuard';
import { TRPCError } from '@trpc/server';
import { protectedProcedure,router } from '../_core/trpc';
import * as D from '../../shared/privateVerification';
import {createConsentedVerificationInput,submitConsentedVerificationInput} from '../../shared/privateVerificationConsent';
import { createPrivateVerificationService,type PrivateVerificationService,type PrivateVerificationDependencies } from '../services/privateVerification';
import { createPostgresPrivateVerificationStore } from '../services/privateVerificationStore';
import { createPostgresTrustedVerificationClaims } from '../services/privateVerificationClaims';
import { createPrivacyCrypto,createPrivateS3Adapter,readPrivacyEnvironment,readPrivacyKeyringEnvironment } from '../services/privateVerificationObjects';
import { cleanupScheduleInput,createPrivateVerificationCleanupOperations,createPostgresCleanupControlStore,type PrivateCleanupOperations,type CleanupSchedulerConfiguration } from '../services/privateVerificationCleanup';
import {createPrivateSourceProofJunction} from '../services/privateSourceProofJunction';
import {createAuthenticatedShipmentIdentityProvider,type IdentityProviderConfiguration} from '../services/privateVerificationIdentityProvider';
import {createPrivateManualIdentityRegistry,lockPrivatePurchaseBinding,type PrivateManualIdentityConfiguration,type PrivateSourceTx} from '../services/privateManualIdentity';
import {createPrivateIdentitySourceRouter} from './privateIdentitySource';
import {createPrivateMallSourceClaims} from '../services/privateMallSourceClaims';
import {createPostgresWarehousePhotoCleanup} from '../services/warehousePhotoCleanup';
const actor=(user:{id:number;role:string},admin=false):D.PrivacyActor=>{if(admin&&user.role!=='admin')throw new TRPCError({code:'FORBIDDEN',message:'沒有私密審核管理權限'});return {id:user.id,role:user.role==='admin'?'ADMIN':'MEMBER'};};
export function createPrivateVerificationRouter(service:PrivateVerificationService,cleanup?:PrivateCleanupOperations,sourceProof?:(actorId:number,input:{applicationId:string})=>Promise<unknown>){return router({
  adminCaptureSourceProof:protectedProcedure.input(D.privacyApplicationInput).mutation(({ctx,input})=>{actor(ctx.user,true);if(!sourceProof)throw new TRPCError({code:"PRECONDITION_FAILED",message:"可信source未接線"});return sourceProof(ctx.user.id,input);}),
  getDocumentPolicy:protectedProcedure.query(()=>service.getDocumentPolicy()),
  adminRetentionBacklog:protectedProcedure.input(D.privacyListInput.optional()).query(({ctx,input})=>service.adminRetentionBacklog(actor(ctx.user,true),input)),
  getMyStatus:protectedProcedure.query(({ctx})=>service.getMyStatus(actor(ctx.user))),
  createApplication:protectedProcedure.input(createConsentedVerificationInput).mutation(({ctx,input})=>service.createApplication(actor(ctx.user),input)),
  issueUploadToken:protectedProcedure.input(D.uploadTokenInput).mutation(({ctx,input})=>service.issueUploadToken(actor(ctx.user),input)),
  uploadDocument:protectedProcedure.input(D.privateUploadInput).mutation(({ctx,input})=>service.uploadDocument(actor(ctx.user),input)),
  submitApplication:protectedProcedure.input(submitConsentedVerificationInput).mutation(({ctx,input})=>service.submitApplication(actor(ctx.user),input)),
  issueDocumentReadAccess:protectedProcedure.input(D.documentReadInput).mutation(({ctx,input})=>service.issueDocumentReadAccess(actor(ctx.user),input)),
  readDocument:protectedProcedure.input(D.privacyReadTokenInput).mutation(({ctx,input})=>service.readDocument(actor(ctx.user),input)),
  getOperationReceipt:protectedProcedure.input(D.privacyReceiptInput).query(({ctx,input})=>service.getOperationReceipt(actor(ctx.user),input)),
  adminListApplications:protectedProcedure.input(D.privacyListInput.optional()).query(({ctx,input})=>service.adminListApplications(actor(ctx.user,true),input)),
  adminGetApplication:protectedProcedure.input(D.privacyApplicationInput).query(({ctx,input})=>service.adminGetApplication(actor(ctx.user,true),input)),
  adminReviewApplication:protectedProcedure.input(D.reviewVerificationInput).mutation(({ctx,input})=>service.adminReviewApplication(actor(ctx.user,true),input)),
  adminRecordTaxReview:protectedProcedure.input(D.taxReviewInput).mutation(({ctx,input})=>service.adminRecordTaxReview(actor(ctx.user,true),input)),
  adminRecordBankArtifact:protectedProcedure.input(D.bankArtifactInput).mutation(({ctx,input})=>service.adminRecordBankArtifact(actor(ctx.user,true),input)),
  adminCleanupStatus:protectedProcedure.query(({ctx})=>{const a=actor(ctx.user,true);if(!cleanup)throw new TRPCError({code:'PRECONDITION_FAILED',message:'cleanup control not wired'});return cleanup.adminStatus(a);}),
  adminConfigureCleanup:protectedProcedure.input(cleanupScheduleInput).mutation(({ctx,input})=>{const a=actor(ctx.user,true);if(!cleanup)throw new TRPCError({code:'PRECONDITION_FAILED',message:'cleanup control not wired'});return cleanup.adminConfigure(a,input);}),
});}
export interface PrivateRuntimeOptions {cleanup?:CleanupSchedulerConfiguration;identityProvider?:IdentityProviderConfiguration;manualIdentity?:PrivateManualIdentityConfiguration;}
export function createDefaultPrivateVerificationRuntime(dependencies:Partial<PrivateVerificationDependencies>={},options:PrivateRuntimeOptions={}) {
  const database=async()=>{const {getDb}=await import('../db');return getDb();};
  const objects=dependencies.objects??createPrivateS3Adapter({}),crypto=dependencies.crypto??createPrivacyCrypto({});
  const shipmentClaims=createPostgresTrustedVerificationClaims(database,crypto),mallClaims=createPrivateMallSourceClaims(database,crypto);
  const claims=dependencies.claims??{assertCurrentSource:assertCurrentPrivateSourceForApproval,beforeReview:async(tx:import('../services/privateVerification').PrivacyTransaction,id:string)=>{if(!tx.execute)throw new TRPCError({code:'PRECONDITION_FAILED',message:'原核實parent同TX接點未提供'});await lockPrivatePurchaseBinding({execute:tx.execute},id);},resolve:(input:Parameters<typeof shipmentClaims.resolve>[0],tx?:import('../services/privateVerification').PrivacyTransaction)=>input.purchaseReference.startsWith('MALL-')?mallClaims.resolve(input,tx):shipmentClaims.resolve(input,tx)};
  const transaction=async<T,>(work:(tx:PrivateSourceTx)=>Promise<T>)=>{const {withTransaction}=await import('../db');return withTransaction(work);};
  const manualIdentity=createPrivateManualIdentityRegistry(crypto,transaction,options.manualIdentity);
  const service=createPrivateVerificationService(createPostgresPrivateVerificationStore(database),{...dependencies,objects,crypto,claims});
  const photoCleanup=createPostgresWarehousePhotoCleanup(database,objects);
  const cleanup=createPrivateVerificationCleanupOperations(service,createPostgresCleanupControlStore(database),options.cleanup,photoCleanup);
  const sourceProofProvider=options.manualIdentity?.enabled?manualIdentity.provider:createAuthenticatedShipmentIdentityProvider(crypto,options.identityProvider??{});
  return {service,objects,crypto,cleanup,photoCleanup,manualIdentity,identitySourceRouter:createPrivateIdentitySourceRouter(manualIdentity),sourceProofProvider,router:createPrivateVerificationRouter(service,cleanup,createPrivateSourceProofJunction(crypto,sourceProofProvider)),safety:service.rewardSafetyProvider,bankArtifacts:service.manualBankArtifactProvider,campaignIdentity:service.getTrustedCampaignIdentity};
}
/** Explicit config only; never implicitly reads process.env or connects at import. */
export function createConfiguredPrivateVerificationRuntime(dependencies:Partial<PrivateVerificationDependencies>,env:Record<string,string|undefined>,options:PrivateRuntimeOptions={}){
 // Explicit provider injection must not instantiate/validate an unrelated S3 configuration first.
 const configured=dependencies.objects?{objects:dependencies.objects,crypto:dependencies.crypto??readPrivacyKeyringEnvironment(env)}:readPrivacyEnvironment(env),crypto=dependencies.crypto??configured.crypto;
 const database=async()=>{const {getDb}=await import('../db');return getDb();};
 const shipmentClaims=createPostgresTrustedVerificationClaims(database,crypto),mallClaims=createPrivateMallSourceClaims(database,crypto);
 const claims=dependencies.claims??{assertCurrentSource:assertCurrentPrivateSourceForApproval,beforeReview:async(tx:import('../services/privateVerification').PrivacyTransaction,id:string)=>{if(!tx.execute)throw new TRPCError({code:'PRECONDITION_FAILED',message:'原核實parent同TX接點未提供'});await lockPrivatePurchaseBinding({execute:tx.execute},id);},resolve:(input:Parameters<typeof shipmentClaims.resolve>[0],tx?:import('../services/privateVerification').PrivacyTransaction)=>input.purchaseReference.startsWith('MALL-')?mallClaims.resolve(input,tx):shipmentClaims.resolve(input,tx)};
 return createDefaultPrivateVerificationRuntime({...configured,...dependencies,crypto,claims},options);
}
export const privateVerificationRouter=createDefaultPrivateVerificationRuntime().router;
