import { newMemberFeatureProcedure } from "../services/newClientFeatureAccess";
import { TRPCError } from '@trpc/server';
import { router,protectedProcedure } from '../_core/trpc';
import * as D from '../../shared/inviteCampaign';
import { createInviteCampaignService,type InviteCampaignService,type CampaignDependencies } from '../services/inviteCampaign';
import { createPostgresCampaignStore } from '../services/inviteCampaignStore';
function actor(user:{id:number;role:string},admin=false):D.CampaignActor { if(admin&&user.role!=='admin')throw new TRPCError({code:'FORBIDDEN',message:'沒有邀請活動管理權限'});return {id:user.id,role:user.role==='admin'?'ADMIN':'MEMBER'}; }
export function createInviteCampaignRouter(s:InviteCampaignService){return router({
 getCatalog: newMemberFeatureProcedure("inviteCampaignEnabled").query(({ctx})=>s.getCatalog(actor(ctx.user))),
 getMyProgress:protectedProcedure.input(D.campaignIdInput).query(({ctx,input})=>s.getMyProgress(actor(ctx.user),input)),
 bindInvite: newMemberFeatureProcedure("inviteCampaignEnabled").input(D.campaignBindInput).mutation(({ctx,input})=>s.bindInvite(actor(ctx.user),input)),
 applyClaim: newMemberFeatureProcedure("inviteCampaignEnabled").input(D.campaignClaimInput).mutation(({ctx,input})=>s.applyClaim(actor(ctx.user),input)),
 getOperationReceipt:protectedProcedure.input(D.campaignReceiptInput).query(({ctx,input})=>s.getOperationReceipt(actor(ctx.user),input)),
 adminGetDashboard:protectedProcedure.query(({ctx})=>s.adminGetDashboard(actor(ctx.user,true))),
 adminSaveConfig:protectedProcedure.input(D.campaignSaveInput).mutation(({ctx,input})=>s.adminSaveConfig(actor(ctx.user,true),input)),
 adminProcessEvent:protectedProcedure.input(D.campaignEventInput).mutation(({ctx,input})=>s.adminProcessEvent(actor(ctx.user,true),input)),
 adminReviewRisk:protectedProcedure.input(D.campaignRiskInput).mutation(({ctx,input})=>s.adminReviewRisk(actor(ctx.user,true),input)),
 adminReviewClaim:protectedProcedure.input(D.campaignReviewInput).mutation(({ctx,input})=>s.adminReviewClaim(actor(ctx.user,true),input)),
 adminExportBatch:protectedProcedure.input(D.campaignBatchInput).mutation(({ctx,input})=>s.adminExportBatch(actor(ctx.user,true),input)),
 adminRecordBankResult:protectedProcedure.input(D.campaignResultInput).mutation(({ctx,input})=>s.adminRecordBankResult(actor(ctx.user,true),input)),
});}
export function createDefaultInviteCampaignRouter(deps:CampaignDependencies={}){return createInviteCampaignRouter(createInviteCampaignService(createPostgresCampaignStore(async()=>{const {getDb}=await import('../db');return getDb();}),deps));}
export const inviteCampaignRouter=createDefaultInviteCampaignRouter();
