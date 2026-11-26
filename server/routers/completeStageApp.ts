import { TRPCError } from '@trpc/server';
import { ZodError } from 'zod';
import type { Request, Response, Router } from 'express';
import type { User } from '../../drizzle/schema';
import type { AppRouter } from '../routers';
import * as R from '../../shared/agentRewards';
import * as C from '../../shared/inviteCampaign';
import * as W from '../../shared/warehouseOperations';
import * as P from '../../shared/transportProtectionDraft';
import * as V from '../../shared/privateVerification';
import {createConsentedVerificationInput,createStarBossVerificationInput,submitConsentedVerificationInput} from '../../shared/privateVerificationConsent';
import * as PC from '../../shared/transportProtectionCandidate';
import * as PO from '../../shared/transportProtectionOperations';
import * as WC from '../../shared/warehouseCompletion';
import {manualIdentityInput} from '../services/privateManualIdentity';
import {refundApprovalInput,refundQueryInput,refundConfirmInput,refundCompletionReceiptInput} from './paymentRefundCompletion';
import {z} from 'zod';
import {warehousePhotoReadSchema} from '../services/warehouseOperationsPhotos';

type Caller = ReturnType<AppRouter['createCaller']>;
type Context = { user: User; req: Request; res: Response };
type Envelope = { ok(res: Response, value: unknown): unknown; callerError(res: Response, error: unknown, fallback: string): unknown };
function invalid(): never { throw new TRPCError({ code: 'BAD_REQUEST', message: '資料格式無效，請重新讀取原資料' }); }
function text(value: unknown): string | undefined { if (value === undefined) return; if (typeof value !== 'string') invalid(); return value; }
function integer(value: unknown): number | undefined { const raw = text(value); if (raw === undefined) return; if (!/^[1-9]\d*$/.test(raw)) invalid(); const n = Number(raw); if (!Number.isSafeInteger(n)) invalid(); return n; }
function query(req: Request, allowed: readonly string[], numeric: readonly string[] = []) { if (Object.keys(req.query).some(k => !allowed.includes(k))) invalid(); return Object.fromEntries(Object.entries(req.query).map(([k,v]) => [k, numeric.includes(k) ? integer(v) : text(v)])); }
function pathId(req: Request): number { return integer(req.params.id) ?? invalid(); }
export function registerCompleteStageAppRoutes(routes: Pick<Router, 'get'|'post'>, envelope: Envelope,
  factory: (context: Context) => Caller | Promise<Caller> = async context => (await import('../routers')).appRouter.createCaller(context)) {
  const register = (method: 'get'|'post', path: string, fn: (caller: Caller, req: Request) => Promise<unknown>) => {
    routes[method](path, async (req, res) => {
      res.setHeader('Cache-Control', 'no-store, private'); res.setHeader('Pragma', 'no-cache');
      try {
        const user = (req as Request & { appUser?: User }).appUser;
        if (!user?.isActive || !Number.isSafeInteger(user.id) || user.id < 1) throw new TRPCError({ code:'UNAUTHORIZED',message:'請先登入有效會員帳號' });
        return envelope.ok(res, await fn(await factory({user,req,res}), req));
      } catch (error) { return envelope.callerError(res, error instanceof ZodError ? new TRPCError({code:'BAD_REQUEST',message:'資料格式無效'}) : error, '原操作或資料尚未確認；保留原操作識別，不重送、不重付'); }
    });
  };
  register('get','/api/v1/agent-rewards/status', c => c.agentRewards.getMyStatus());
  register('get','/api/v1/agent-rewards/contributions',(c,r)=>c.agentRewards.getMyContributions(R.contributionInput.parse(query(r,['limit','cursor','customerKey','year','month'],['limit','year','month']))));
  register('get','/api/v1/agent-rewards/withdrawals',(c,r)=>c.agentRewards.getMyWithdrawals(R.rewardListInput.parse(query(r,['limit','cursor'],['limit']))));
  register('post','/api/v1/agent-rewards/withdrawals',(c,r)=>c.agentRewards.applyWithdrawal(R.withdrawalApplyInput.parse(r.body)));
  register('get','/api/v1/agent-rewards/leaderboard',(c,r)=>c.agentRewards.getLeaderboard(R.leaderboardInput.parse(query(r,['period','year','index','limit','cursor'],['year','index','limit']))));
  register('get','/api/v1/agent-rewards/leaderboard-preference',c=>c.agentRewards.getMyLeaderboardPreference());
  register('post','/api/v1/agent-rewards/leaderboard-preference',(c,r)=>c.agentRewards.saveLeaderboardPreference(R.leaderboardPreferenceInput.parse(r.body)));
  register('get','/api/v1/agent-rewards/operation-receipt',(c,r)=>{const d=R.rewardReceiptInput.parse(query(r,['kind','operationKey']));if(!['CONSUME','WITHDRAW','PREFERENCE'].includes(d.kind))invalid();return c.agentRewards.getOperationReceipt(d);});
  register('get','/api/v1/invite-campaigns',c=>c.inviteCampaign.getCatalog());
  register('get','/api/v1/invite-campaigns/:campaignId/progress',(c,r)=>c.inviteCampaign.getMyProgress(C.campaignIdInput.parse({campaignId:r.params.campaignId})));
  register('post','/api/v1/invite-campaigns/bind',(c,r)=>c.inviteCampaign.bindInvite(C.campaignBindInput.parse(r.body)));
  register('post','/api/v1/invite-campaigns/claims',(c,r)=>c.inviteCampaign.applyClaim(C.campaignClaimInput.parse(r.body)));
  register('get','/api/v1/invite-campaigns/operation-receipt',(c,r)=>{const d=C.campaignReceiptInput.parse(query(r,['kind','operationKey']));if(!['BIND','CLAIM'].includes(d.kind))invalid();return c.inviteCampaign.getOperationReceipt(d);});
  register('get','/api/v1/warehouse-operations/config',c=>c.warehouseOperations.getConfig());
  register('get','/api/v1/shipments/:id/warehouse-operations',(c,r)=>c.warehouseOperations.getMyDetail({shipmentId:pathId(r)}));
  register('post','/api/v1/shipments/:id/quote-accept',(c,r)=>{const d=W.acceptSeaQuoteSchema.parse(r.body);if(d.shipmentId!==pathId(r))invalid();return c.warehouseOperations.acceptQuote(d);});
  register('post','/api/v1/shipments/:id/inspection-authorize',(c,r)=>{const d=W.inspectionAttachSchema.parse(r.body);if(d.shipmentId!==pathId(r))invalid();return c.warehouseOperations.authorizeInspection(d);});
  register('get','/api/v1/warehouse-operations/operation-receipt',(c,r)=>{const d=W.warehouseReceiptSchema.parse(query(r,['kind','operationKey']));if(!['INSPECTION','ACCEPT'].includes(d.kind))invalid();return c.warehouseOperations.getOperationReceipt(d);});
  register('get','/api/v1/transport-protection-draft/terms',c=>c.transportProtectionDraft.getTermsPreview());
  register('get','/api/v1/transport-protection-draft/quote-preview',(c,r)=>c.transportProtectionDraft.getQuotePreview(P.protectionQuoteInput.parse(query(r,['quoteReference']))));
  register('get','/api/v1/transport-protection-draft/cases',(c,r)=>c.transportProtectionDraft.getMyCases(P.protectionListInput.parse(query(r,['limit','beforeId'],['limit']))));
  register('post','/api/v1/transport-protection-draft/cases',(c,r)=>c.transportProtectionDraft.submitCaseDraft(P.protectionCaseInput.parse(r.body)));
  register('post','/api/v1/transport-protection-draft/cases/:caseId/supplement',(c,r)=>{const d=P.protectionTransitionInput.parse(r.body);if(d.caseId!==r.params.caseId||d.nextStatus!=='PENDING_REVIEW')invalid();return c.transportProtectionDraft.transitionCase(d);});
  register('get','/api/v1/transport-protection-draft/operation-receipt',(c,r)=>{const d=P.protectionReceiptInput.parse(query(r,['kind','operationKey']));if(!['CASE','TRANSITION'].includes(d.kind))invalid();return c.transportProtectionDraft.getOperationReceipt(d);});
  const candidateBody = (r:Request) => {const body=r.body;if(!body||typeof body!=='object'||typeof r.headers['idempotency-key']!=='string'||r.headers['idempotency-key']!==body.operationKey)invalid();return body;};
  register('get','/api/v1/warehouse-operations/photo',(c,r)=>c.warehouseOperations.getMyPhoto(warehousePhotoReadSchema.parse(query(r,['shipmentId','ref'],['shipmentId']))));
  register('get','/api/v1/transport-protection-candidate/policy',c=>c.transportProtectionCandidate.getPolicy());
  register('get','/api/v1/transport-protection-candidate/quote',(c,r)=>c.transportProtectionCandidate.getQuote(PC.protectionCandidateQuoteInput.parse(query(r,['shipmentId']))));
  register('get','/api/v1/transport-protection-candidate/selections',c=>c.transportProtectionCandidate.getMySelections());
  register('get','/api/v1/transport-protection-candidate/cases',c=>c.transportProtectionCandidate.getMyCases());
  register('post','/api/v1/transport-protection-candidate/selections',(c,r)=>c.transportProtectionCandidate.select(PC.protectionCandidateSelectInput.parse(candidateBody(r))));
  register('post','/api/v1/transport-protection-candidate/cases',(c,r)=>c.transportProtectionCandidate.submitCase(PC.protectionCandidateCaseInput.parse(candidateBody(r))));
  register('post','/api/v1/transport-protection-candidate/cases/:id/supplement',(c,r)=>{const d=PC.protectionCandidateSupplementInput.parse(candidateBody(r));if(d.caseId!==r.params.id)invalid();return c.transportProtectionCandidate.supplementCase(d);});
  register('get','/api/v1/transport-protection-candidate/operation-receipt',(c,r)=>{const d=PC.protectionCandidateReceiptInput.parse(query(r,['kind','operationKey']));if(!['SELECTION','CASE','SUPPLEMENT'].includes(d.kind))invalid();return c.transportProtectionCandidate.getOperationReceipt(d);});
  register('get','/api/v1/transport-protection-operations/status',(c,r)=>c.transportProtectionOperations.list(PO.protectionOperationsScopeInput.parse(query(r,['selectionId','caseId','shipmentId'],['shipmentId']))));
  register('post','/api/v1/transport-protection-operations/documents',(c,r)=>c.transportProtectionOperations.uploadDocument(PO.protectionDocumentUploadInput.parse(candidateBody(r))));
  register('post','/api/v1/transport-protection-operations/documents/recover',(c,r)=>c.transportProtectionOperations.recoverDocument(PO.protectionOperationsReceiptInput.parse(candidateBody(r))));
  register('get','/api/v1/transport-protection-operations/documents/read',(c,r)=>c.transportProtectionOperations.readDocument(PO.protectionDocumentReadInput.parse(query(r,['documentId']))));
  register('post','/api/v1/transport-protection-operations/fee-orders',(c,r)=>c.transportProtectionOperations.createFeeOrder(PO.protectionFeeCreateInput.parse(candidateBody(r))));
  register('post','/api/v1/transport-protection-operations/fee-proof',(c,r)=>c.transportProtectionOperations.submitFeeProof(PO.protectionFeeProofInput.parse(candidateBody(r))));
  register('get','/api/v1/transport-protection-operations/operation-receipt',(c,r)=>c.transportProtectionOperations.getOperationReceipt(PO.protectionOperationsReceiptInput.parse(query(r,['operationKey']))));
  register('post','/api/v1/transport-protection-operations/admin/authorization',(c,r)=>c.transportProtectionOperations.adminRegisterAuthorization(PO.protectionRegistryInput.parse(candidateBody(r))));
  register('post','/api/v1/transport-protection-operations/admin/revoke',(c,r)=>c.transportProtectionOperations.adminRevokeAuthorization(PO.protectionRevokeInput.parse(candidateBody(r))));
  register('post','/api/v1/transport-protection-operations/admin/compensation-batch',(c,r)=>c.transportProtectionOperations.adminCreateCompensationBatch(PO.protectionBankBatchInput.parse(candidateBody(r))));
  register('post','/api/v1/transport-protection-operations/admin/reconcile-bank',(c,r)=>c.transportProtectionOperations.adminReconcileBank(PO.protectionBankReconcileInput.parse(candidateBody(r))));
  register('post','/api/v1/transport-protection-operations/admin/loss-decision',(c,r)=>c.transportProtectionOperations.adminRecordLossDecision(PO.protectionLossDecisionInput.parse(candidateBody(r))));
  register('post','/api/v1/transport-protection-operations/admin/allocation-draft',(c,r)=>c.transportProtectionOperations.adminSaveAllocationDraft(PO.protectionAllocationDraftInput.parse(candidateBody(r))));
  register('post','/api/v1/transport-protection-operations/admin/allocation-freeze',(c,r)=>c.transportProtectionOperations.adminFreezeAllocation(PO.protectionAllocationFreezeInput.parse(candidateBody(r))));
  register('post','/api/v1/private-identity-source/manual',(c,r)=>c.privateIdentitySource.adminRecordManualSource(manualIdentityInput.parse(candidateBody(r))));
  register('get','/api/v1/private-identity-source/receipt',(c,r)=>c.privateIdentitySource.adminGetManualSourceReceipt(V.privacyReceiptInput.parse(query(r,['operationKey']))));
  register('get','/api/v1/payment-refund-completion/snapshot',(c,r)=>c.paymentRefundCompletion.adminSnapshot(z.object({paymentId:z.number().int().positive()}).strict().parse(query(r,['paymentId'],['paymentId']))));
  register('post','/api/v1/payment-refund-completion/partial-approval',(c,r)=>c.paymentRefundCompletion.adminApprovePartial(refundApprovalInput.parse(candidateBody(r))));
  register('post','/api/v1/payment-refund-completion/query-original',(c,r)=>c.paymentRefundCompletion.adminQueryUnknown(refundQueryInput.parse(candidateBody(r))));
  register('post','/api/v1/payment-refund-completion/confirm-accepted',(c,r)=>c.paymentRefundCompletion.adminConfirmAccepted(refundConfirmInput.parse(candidateBody(r))));
  register('get','/api/v1/payment-refund-completion/receipt',(c,r)=>c.paymentRefundCompletion.adminOperationReceipt(refundCompletionReceiptInput.parse(query(r,['paymentId','kind','operationKey'],['paymentId']))));
  register('get','/api/v1/warehouse-completion/warehouses',c=>c.warehouseCompletion.warehouses());
  register('get','/api/v1/warehouse-completion/packages',(c,r)=>c.warehouseCompletion.searchPackages(WC.warehousePackageSearchInput.parse(query(r,['warehouseId','keyword','field','page','limit'],['warehouseId','page','limit']))));
  register('get','/api/v1/warehouse-completion/picking',(c,r)=>c.warehouseCompletion.pickingDetail(WC.pickingSubjectInput.parse(query(r,['shipmentId','warehouseId'],['shipmentId','warehouseId']))));
  register('post','/api/v1/warehouse-completion/picking',(c,r)=>c.warehouseCompletion.pickingWrite(WC.pickingWriteInput.parse(candidateBody(r))));
  register('get','/api/v1/warehouse-completion/receipt',(c,r)=>c.warehouseCompletion.pickingReceipt(WC.pickingReceiptInput.parse(query(r,['shipmentId','warehouseId','operationKey'],['shipmentId','warehouseId']))));
  register('get','/api/v1/private-verification/status',c=>c.privateVerification.getMyStatus());
  register('get','/api/v1/private-verification/star-boss-onboarding-context',(c,r)=>{query(r,[]);return c.privateVerification.getStarBossOnboardingContext();});
  register('post','/api/v1/private-verification/star-boss-applications',(c,r)=>c.privateVerification.createStarBossApplication(createStarBossVerificationInput.parse(candidateBody(r))));
  register('post','/api/v1/private-verification/applications',(c,r)=>c.privateVerification.createApplication(createConsentedVerificationInput.parse(r.body)));
  register('post','/api/v1/private-verification/upload-token',(c,r)=>c.privateVerification.issueUploadToken(V.uploadTokenInput.parse(r.body)));
  register('post','/api/v1/private-verification/document',(c,r)=>c.privateVerification.uploadDocument(V.privateUploadInput.parse(r.body)));
  register('post','/api/v1/private-verification/submit',(c,r)=>c.privateVerification.submitApplication(submitConsentedVerificationInput.parse(r.body)));
  register('post','/api/v1/private-verification/read-access',(c,r)=>c.privateVerification.issueDocumentReadAccess(V.documentReadInput.parse(r.body)));
  register('post','/api/v1/private-verification/read',(c,r)=>c.privateVerification.readDocument(V.privacyReadTokenInput.parse(r.body)));
  register('get','/api/v1/private-verification/operation-receipt',(c,r)=>c.privateVerification.getOperationReceipt(V.privacyReceiptInput.parse(query(r,['operationKey']))));
}
