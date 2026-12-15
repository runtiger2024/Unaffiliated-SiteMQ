import { z } from 'zod';
import { router, protectedProcedure, publicProcedure } from '../_core/trpc';
import { getDb } from '../db';
import { ENV } from '../_core/env';
import { storagePut } from '../storage';
import { createBusinessMembershipService, type BusinessMembershipService } from '../services/businessMembership';
import { applyMembershipSchema, saveMembershipSchema, proofMembershipSchema, approveMembershipSchema, operationKey } from '../../shared/businessMembership';
import { lifecycleListSchema,disableMembershipSchema,requestMembershipRefundSchema,reviewMembershipRefundSchema,recordMembershipBankEvidenceSchema,completeMembershipRefundSchema,membershipLifecycleKind } from '../../shared/businessMembershipLifecycle';
/** Admin methods use protectedProcedure + in-transaction persisted admin/owner auth, never
 * trust stale session role. Delegated roles default-denied until explicitly authorized. */
export function createBusinessMembershipRouter(service:BusinessMembershipService) {
  return router({
    publicConfig: publicProcedure.query(()=>service.publicConfig()),
    myStatus: protectedProcedure.query(({ctx})=>service.mine({id:ctx.user.id})),
    createApplication: protectedProcedure.input(applyMembershipSchema).mutation(({ctx,input})=>service.apply({id:ctx.user.id},input)),
    submitProof: protectedProcedure.input(proofMembershipSchema).mutation(({ctx,input})=>service.submitProof({id:ctx.user.id},input)),
    adminConfig: protectedProcedure.query(({ctx})=>service.adminConfig({id:ctx.user.id})),
    saveConfig: protectedProcedure.input(saveMembershipSchema).mutation(({ctx,input})=>service.saveConfig({id:ctx.user.id},input)),
    adminApplications: protectedProcedure.query(({ctx})=>service.adminApplications({id:ctx.user.id})),
    review: protectedProcedure.input(approveMembershipSchema).mutation(({ctx,input})=>service.review({id:ctx.user.id},input)),
    operationReceipt: protectedProcedure.input(z.object({kind:z.enum(['CONFIG','APPLY','PROOF','REVIEW']),operationKey}).strict()).query(({ctx,input})=>service.receipt({id:ctx.user.id},input.kind,input.operationKey)),
    adminLifecycle: protectedProcedure.input(lifecycleListSchema).query(({ctx,input})=>service.adminLifecycle({id:ctx.user.id},input)),
    disable: protectedProcedure.input(disableMembershipSchema).mutation(({ctx,input})=>service.disable({id:ctx.user.id},input)),
    requestRefund: protectedProcedure.input(requestMembershipRefundSchema).mutation(({ctx,input})=>service.requestRefund({id:ctx.user.id},input)),
    adminRequestRefund: protectedProcedure.input(requestMembershipRefundSchema).mutation(({ctx,input})=>service.requestRefund({id:ctx.user.id,admin:true},input)),
    reviewRefund: protectedProcedure.input(reviewMembershipRefundSchema).mutation(({ctx,input})=>service.reviewRefund({id:ctx.user.id},input)),
    recordRefundBankEvidence: protectedProcedure.input(recordMembershipBankEvidenceSchema).mutation(({ctx,input})=>service.recordRefundBankEvidence({id:ctx.user.id},input)),
    completeRefund: protectedProcedure.input(completeMembershipRefundSchema).mutation(({ctx,input})=>service.completeRefund({id:ctx.user.id},input)),
    reconcileRefund: protectedProcedure.input(z.object({operationKey}).strict()).mutation(({ctx,input})=>service.reconcileRefund({id:ctx.user.id},input.operationKey)),
    lifecycleReceipt: protectedProcedure.input(z.object({kind:membershipLifecycleKind,operationKey}).strict()).query(({ctx,input})=>service.lifecycleReceipt({id:ctx.user.id},input.kind,input.operationKey)),
  });
}
export const businessMembershipRouter=createBusinessMembershipRouter(createBusinessMembershipService({getDatabase:getDb,uploadProof:storagePut,ownerEmail:ENV.adminEmail}));
export type BusinessMembershipRouter=ReturnType<typeof createBusinessMembershipRouter>;
