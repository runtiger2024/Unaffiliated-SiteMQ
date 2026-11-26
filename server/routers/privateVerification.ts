import { newMemberFeatureProcedure } from "../services/newClientFeatureAccess";
import {assertCurrentPrivateSourceForApproval} from '../services/privateSourceRoundGuard';
import { TRPCError } from '@trpc/server';
import { protectedProcedure,router } from '../_core/trpc';
import * as D from '../../shared/privateVerification';
import {createConsentedVerificationInput,createStarBossVerificationInput,submitConsentedVerificationInput} from '../../shared/privateVerificationConsent';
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
import {createAnnualPrivateClaims,isAnnualPrivateReference} from '../services/privateAnnualIdentity';
import {createManualPrivateRetentionCleanup,manualRetentionCleanupInput,type ManualPrivateRetentionCleanup} from '../services/privateManualRetentionCleanup';
const actor=(user:{id:number;role:string},admin=false):D.PrivacyActor=>{if(admin&&user.role!=='admin')throw new TRPCError({code:'FORBIDDEN',message:'沒有私密審核管理權限'});return {id:user.id,role:user.role==='admin'?'ADMIN':'MEMBER'};};
export function createPrivateVerificationRouter(service:PrivateVerificationService,cleanup?:PrivateCleanupOperations,sourceProof?:(actorId:number,input:{applicationId:string})=>Promise<unknown>,manualRetention?:ManualPrivateRetentionCleanup){return router({
  adminCaptureSourceProof:protectedProcedure.input(D.privacyApplicationInput).mutation(({ctx,input})=>{actor(ctx.user,true);if(!sourceProof)throw new TRPCError({code:"PRECONDITION_FAILED",message:"可信source未接線"});return sourceProof(ctx.user.id,input);}),
  getDocumentPolicy:protectedProcedure.query(()=>service.getDocumentPolicy()),
  adminRetentionBacklog:protectedProcedure.input(D.privacyListInput.optional()).query(({ctx,input})=>service.adminRetentionBacklog(actor(ctx.user,true),input)),
  getMyStatus:protectedProcedure.query(({ctx})=>service.getMyStatus(actor(ctx.user))),
  getStarBossOnboardingContext:protectedProcedure.query(({ctx})=>service.getStarBossOnboardingContext(actor(ctx.user))),
  createStarBossApplication:newMemberFeatureProcedure("agentWithdrawalEnabled").input(createStarBossVerificationInput).mutation(({ctx,input})=>service.createStarBossApplication(actor(ctx.user),input)),
  createApplication: newMemberFeatureProcedure("agentWithdrawalEnabled", "inviteCampaignEnabled").input(createConsentedVerificationInput).mutation(({ctx,input})=>service.createApplication(actor(ctx.user),input)),
  issueUploadToken: newMemberFeatureProcedure("agentWithdrawalEnabled", "inviteCampaignEnabled").input(D.uploadTokenInput).mutation(({ctx,input})=>service.issueUploadToken(actor(ctx.user),input)),
  uploadDocument: newMemberFeatureProcedure("agentWithdrawalEnabled", "inviteCampaignEnabled").input(D.privateUploadInput).mutation(({ctx,input})=>service.uploadDocument(actor(ctx.user),input)),
  submitApplication: newMemberFeatureProcedure("agentWithdrawalEnabled", "inviteCampaignEnabled").input(submitConsentedVerificationInput).mutation(({ctx,input})=>service.submitApplication(actor(ctx.user),input)),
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
  adminRunRetentionCleanup:protectedProcedure.input(manualRetentionCleanupInput).mutation(({ctx,input})=>{const a=actor(ctx.user,true);if(!manualRetention)throw new TRPCError({code:'PRECONDITION_FAILED',message:'manual retention not wired'});return manualRetention.run(a,input);}),
  adminGetRetentionCleanupReceipt:protectedProcedure.input(D.privacyReceiptInput).query(({ctx,input})=>{const a=actor(ctx.user,true);if(!manualRetention)throw new TRPCError({code:'PRECONDITION_FAILED',message:'manual retention not wired'});return manualRetention.receipt(a,input);}),
});}
export interface PrivateRuntimeOptions {cleanup?:CleanupSchedulerConfiguration;identityProvider?:IdentityProviderConfiguration;manualIdentity?:PrivateManualIdentityConfiguration;}
export function createDefaultPrivateVerificationRuntime(dependencies:Partial<PrivateVerificationDependencies>={},options:PrivateRuntimeOptions={}) {
  const database=async()=>{const {getDb}=await import('../db');return getDb();};
  const objects=dependencies.objects??createPrivateS3Adapter({}),crypto=dependencies.crypto??createPrivacyCrypto({});
  const shipmentClaims=createPostgresTrustedVerificationClaims(database,crypto),mallClaims=createPrivateMallSourceClaims(database,crypto),annualClaims=createAnnualPrivateClaims(crypto,dependencies.annualIdentity?.expectedCloudName);
  const claims=dependencies.claims??{assertCurrentSource:assertCurrentPrivateSourceForApproval,beforeReview:async(tx:import('../services/privateVerification').PrivacyTransaction,id:string)=>{if(!tx.execute)throw new TRPCError({code:'PRECONDITION_FAILED',message:'原核實parent同TX接點未提供'});await lockPrivatePurchaseBinding({execute:tx.execute},id,dependencies.annualIdentity?.expectedCloudName);},resolve:(input:Parameters<typeof shipmentClaims.resolve>[0],tx?:import('../services/privateVerification').PrivacyTransaction)=>isAnnualPrivateReference(input.purchaseReference)?annualClaims.resolve(input,tx):input.purchaseReference.startsWith('MALL-')?mallClaims.resolve(input,tx):shipmentClaims.resolve(input,tx)};
  const transaction=async<T,>(work:(tx:PrivateSourceTx)=>Promise<T>)=>{const {withTransaction}=await import('../db');return withTransaction(work);};
  const manualIdentity=createPrivateManualIdentityRegistry(crypto,transaction,{...options.manualIdentity,enabled:options.manualIdentity?.enabled===true,expectedCloudName:dependencies.annualIdentity?.expectedCloudName});
  const privateStore=createPostgresPrivateVerificationStore(database);
  const service=createPrivateVerificationService(privateStore,{...dependencies,annualIdentity:dependencies.annualIdentity?{...dependencies.annualIdentity,manualRegistryApproved:options.manualIdentity?.enabled===true}:undefined,objects,crypto,claims});
  const manualRetention=createManualPrivateRetentionCleanup(privateStore,service,crypto);
  const photoCleanup=createPostgresWarehousePhotoCleanup(database,objects);
  const cleanup=createPrivateVerificationCleanupOperations(service,createPostgresCleanupControlStore(database),options.cleanup,photoCleanup);
  const sourceProofProvider=options.manualIdentity?.enabled?manualIdentity.provider:createAuthenticatedShipmentIdentityProvider(crypto,options.identityProvider??{});
  return {service,objects,crypto,cleanup,photoCleanup,manualIdentity,manualRetention,identitySourceRouter:createPrivateIdentitySourceRouter(manualIdentity),sourceProofProvider,router:createPrivateVerificationRouter(service,cleanup,createPrivateSourceProofJunction(crypto,sourceProofProvider),manualRetention),safety:service.rewardSafetyProvider,bankArtifacts:service.manualBankArtifactProvider,campaignIdentity:service.getTrustedCampaignIdentity};
}
/** Explicit config only; never implicitly reads process.env or connects at import. */
export function createConfiguredPrivateVerificationRuntime(dependencies:Partial<PrivateVerificationDependencies>,env:Record<string,string|undefined>,options:PrivateRuntimeOptions={}){
 // Explicit provider injection must not instantiate/validate an unrelated S3 configuration first.
 const configured=dependencies.objects?{objects:dependencies.objects,crypto:dependencies.crypto??readPrivacyKeyringEnvironment(env)}:readPrivacyEnvironment(env),crypto=dependencies.crypto??configured.crypto;
 const database=async()=>{const {getDb}=await import('../db');return getDb();};
 return createDefaultPrivateVerificationRuntime({...configured,...dependencies,crypto},options);
}
export const privateVerificationRouter=createDefaultPrivateVerificationRuntime().router;
