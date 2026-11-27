import {createLineOutboxScheduledOperations,createPostgresLineRunGate,type LineScheduleConfiguration} from '../scheduled/lineOutbox';
import {createDefaultScheduledLineNotificationDispatcher} from './scheduledLineNotificationDispatcher';
import { TRPCError } from '@trpc/server';
import { sql } from 'drizzle-orm';
import type { CampaignIdentity, CampaignIdentityProvider } from '../../shared/inviteCampaign';
import { createDefaultPrivateVerificationRuntime, createConfiguredPrivateVerificationRuntime } from '../routers/privateVerification';
import { createAgentRewardsRouter, createDefaultAgentRewardsRouter } from '../routers/agentRewards';
import { createDefaultInviteCampaignRouter } from '../routers/inviteCampaign';
import { createAgentRewardsService } from './agentRewards';
import { createPostgresAgentRewardsStore } from './agentRewardsStore';
import type { PrivateVerificationDependencies } from './privateVerification';
import type { CleanupSchedulerConfiguration } from './privateVerificationCleanup';
import type { IdentityProviderConfiguration } from './privateVerificationIdentityProvider';
import { createCampaignPurchaseIdentityProvider } from './campaignPurchaseIdentity';
import { createDefaultWarehouseOperationsRouter } from '../routers/warehouseOperations';
import { createAgentSubscriptionsRouter } from '../routers/agentSubscriptions';
import { createAgentSubscriptionService } from './agentSubscription';
import { createPostgresAgentSubscriptionStore } from './agentSubscriptionStore';
import {createOriginalProtectionCandidateService} from './transportProtectionComposition';
import {createProtectionOperationalComposition} from './transportProtectionOperationsComposition';
import {createPostgresProtectionOperationsStore} from './transportProtectionOperationsStore';
import type {ProtectionOperationsAdapters} from './transportProtectionOperations';
import type {ProtectionCandidateAdapters} from './transportProtectionCandidate';
import type {PrivateManualIdentityConfiguration} from './privateManualIdentity';
import {createConfiguredPrivateCloudinaryObjects,type PrivateCloudinaryServerConfiguration} from './privateCloudinaryFactory';

const database = async () => { const { getDb } = await import('../db'); return getDb(); };
function unavailable(): never { throw new TRPCError({ code: 'PRECONDITION_FAILED', message: '缺本原商城訂單購買人一致與可靠年度身分證據' }); }
export function createCampaignIdentityAdapter(runtime: {campaignIdentity:ReturnType<typeof createDefaultPrivateVerificationRuntime>['campaignIdentity']}, getDatabase = database): CampaignIdentityProvider {
  const verify = async (ownerId: number, orderKey: string, at: string): Promise<CampaignIdentity> => {
    if (!/^MALL-[1-9]\d*$/.test(orderKey) || !Number.isSafeInteger(ownerId) || ownerId < 1) unavailable();
    const trusted = await runtime.campaignIdentity(ownerId, at);
    if (trusted.state !== 'READY' || !trusted.fingerprint || !trusted.keyVersion || !trusted.reviewId || trusted.reviewRevision === null) unavailable();
    const db = await getDatabase(); if (!db) unavailable();
    const rows = (await db.execute(sql`SELECT id FROM private_verification_entities WHERE kind='APPLICATION' AND id=${trusted.reviewId} AND owner_id=${ownerId} AND revision=${trusted.reviewRevision} AND dto->>'status'='APPROVED' AND dto->>'purchaseReference'=${orderKey}`)).rows;
    const orders = (await db.execute(sql`SELECT id FROM mall_orders WHERE id=${Number(orderKey.slice(5))} AND "userId"=${ownerId} AND "paymentStatus"='APPROVED' AND status <> 'CANCELLED'`)).rows;
    if (rows.length !== 1 || orders.length !== 1) unavailable();
    return { ownerId, orderKey, subjectKey: trusted.fingerprint, purchaserSubjectKey: trusted.fingerprint, reliableAnnualDedup: true, proofReference: `${trusted.keyVersion}_${trusted.reviewId}_${trusted.reviewRevision}`, verifiedAt: at };
  };
  return { verify, async assertStillValid(identity, at) { const current = await verify(identity.ownerId, identity.orderKey, at); if (current.subjectKey !== identity.subjectKey || current.proofReference !== identity.proofReference) unavailable(); } };
}
export interface CompleteStageRuntimeConfiguration {
  /** Explicit composition only. No process.env default; env must be passed by authorized deployment bootstrap. */
  env?:Record<string,string|undefined>;privacy?:Partial<PrivateVerificationDependencies>;
  cleanup?:CleanupSchedulerConfiguration;lineSchedule?:LineScheduleConfiguration;identityProvider?:IdentityProviderConfiguration;
  protection?:ProtectionCandidateAdapters;
  /** Trusted server-only same existing Cloudinary account + read-only formal evidence, not client/ENV approval. */
  cloudinary?:PrivateCloudinaryServerConfiguration;
  protectionOperations?:Omit<ProtectionOperationsAdapters,'objects'|'crypto'>;
  manualIdentity?:PrivateManualIdentityConfiguration;
  /** Approved server-only authenticated original-bank reader; no client body and no invented bank API. */
  protectionBankSource?:{readOriginal(reference:string):Promise<unknown>};
}
export function createCompleteStageRuntime(configuration:CompleteStageRuntimeConfiguration={}) {
  if(configuration.cleanup?.bearerSecret&&configuration.lineSchedule?.bearerSecret===configuration.cleanup.bearerSecret)throw new TRPCError({code:'PRECONDITION_FAILED',message:'排程需各自獨立授權'});
  // Warehouse quote producer now uses the original notification_outbox. No second queue/schema/cron.
  const dispatchWarehouseQuoteNotifications=async (_limit=25)=>({claimed:0,sent:0,retrying:0,skipped:0,unknown:0,blocked:0,recoveredUnknown:0});
  const lineOutbox=createLineOutboxScheduledOperations({gate:createPostgresLineRunGate(database),dispatchNotificationOutbox:createDefaultScheduledLineNotificationDispatcher(database),dispatchWarehouseQuoteNotifications},configuration.lineSchedule);
  const options={cleanup:configuration.cleanup,identityProvider:configuration.identityProvider,manualIdentity:configuration.manualIdentity};
  if(configuration.cloudinary&&configuration.privacy?.objects)throw new TRPCError({code:'PRECONDITION_FAILED',message:'私密儲存provider不可同時指定兩個來源'});
  // Existing Cloudinary is the explicit complete-stage provider; no S3/public fallback or key migration.
  // With no trusted account/proof the default remains fail closed, without constructor IO.
  const privacy={...configuration.privacy,annualIdentity:configuration.privacy?.annualIdentity??(configuration.cloudinary?{expectedCloudName:configuration.cloudinary.expectedCloudName}:undefined),objects:configuration.privacy?.objects??createConfiguredPrivateCloudinaryObjects(configuration.env??{},configuration.cloudinary)};
  const privateRuntime=configuration.env
    ?createConfiguredPrivateVerificationRuntime(privacy,configuration.env,options)
    :createDefaultPrivateVerificationRuntime(privacy,options);
  const rewardsService=createAgentRewardsService(createPostgresAgentRewardsStore(database),{safety:privateRuntime.safety,bankArtifacts:privateRuntime.bankArtifacts});
  const campaignIdentity=createCampaignPurchaseIdentityProvider({getDatabase:database,crypto:privateRuntime.crypto,
    fingerprintVersion:()=>privateRuntime.crypto.readiness().length ? null : privateRuntime.crypto.fingerprintVersion,
    assertConfigured:async()=>{const blockers=[...privateRuntime.crypto.readiness(),...(privateRuntime.objects.configurationReadiness?.()??privateRuntime.objects.readiness())];if(blockers.length)throw new TRPCError({code:'PRECONDITION_FAILED',message:blockers.join(',')});await privateRuntime.objects.assertPrivate();if(privateRuntime.objects.readiness().length)throw new TRPCError({code:'PRECONDITION_FAILED',message:'PRIVATE_POLICY_NOT_VERIFIED'});},
  });
  const operationalOptions={...configuration.protectionOperations,candidate:configuration.protectionOperations?.candidate??configuration.protection,objects:privateRuntime.objects,crypto:privateRuntime.crypto};
  const protection=createProtectionOperationalComposition(createPostgresProtectionOperationsStore(database,configuration.protectionBankSource),operationalOptions,createOriginalProtectionCandidateService({...configuration.protection,enabled:configuration.protectionOperations?.enabled===true},true));
  return {lineOutbox,privateRuntime,rewardsService,campaignIdentity,protection,objects:privateRuntime.objects,sourceProofProvider:privateRuntime.sourceProofProvider,cleanup:privateRuntime.cleanup,dispatchWarehouseQuoteNotifications,routers:{
    privateVerification:privateRuntime.router,
    privateIdentitySource:privateRuntime.identitySourceRouter,
    warehouseOperations:createDefaultWarehouseOperationsRouter(),
    transportProtectionCandidate:protection.candidateRouter,
    transportProtectionOperations:protection.operationsRouter,
    agentSubscriptions:createAgentSubscriptionsRouter(createAgentSubscriptionService(createPostgresAgentSubscriptionStore(database)),rewardsService),
    agentRewards:createAgentRewardsRouter(rewardsService),
    inviteCampaign:createDefaultInviteCampaignRouter({identity:campaignIdentity,safety:privateRuntime.safety,bankArtifacts:privateRuntime.bankArtifacts}),
  }};
}
