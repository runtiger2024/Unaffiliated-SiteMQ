import { TRPCError } from "@trpc/server";
import { ZodError } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { protectionPolicySaveInput, protectionPolicyApprovalInput, protectionCandidateQuoteInput, protectionCandidateSelectInput,
  protectionCandidateCaseInput, protectionCandidateReviewInput, protectionCandidateSupplementInput, protectionCandidateReceiptInput,
  type ProtectionCandidateActor } from "../../shared/transportProtectionCandidate";
import { ProtectionDraftError } from "../services/transportProtectionDraft";
import { createProtectionCandidateService, type ProtectionCandidateService } from "../services/transportProtectionCandidate";
import { createPostgresProtectionCandidateStore } from "../services/transportProtectionCandidateStore";
function actor(user:{id:number;role:string},admin=false):ProtectionCandidateActor {
  if(admin&&user.role!=="admin") throw new TRPCError({code:"FORBIDDEN",message:"需要獨立管理員權限。"});
  return {id:user.id,role:user.role==="admin"?"ADMIN":"CUSTOMER"};
}
async function call<T>(fn:()=>Promise<T>):Promise<T> {
  try{return await fn();}catch(error){
    if(error instanceof ZodError) throw new TRPCError({code:"BAD_REQUEST",message:"保障草案輸入不正確。",cause:error});
    if(!(error instanceof ProtectionDraftError)) throw error;
    const code=error.code==="FORBIDDEN"?"FORBIDDEN":error.code==="CONFLICT"||error.code==="DUPLICATE_PROTECTION"?"CONFLICT":error.code==="PERSISTENCE_UNAVAILABLE"?"SERVICE_UNAVAILABLE":error.code==="UNKNOWN_SOURCE"||error.code==="RULES_NOT_CONFIGURED"?"PRECONDITION_FAILED":"BAD_REQUEST";
    throw new TRPCError({code,message:error.message,cause:error});
  }
}
export function createTransportProtectionCandidateRouter(service:ProtectionCandidateService) {
  return router({
    getPolicy:protectedProcedure.query(({ctx})=>call(()=>service.getPolicy(actor(ctx.user)))),
    getQuote:protectedProcedure.input(protectionCandidateQuoteInput).query(({ctx,input})=>call(()=>service.getQuote(actor(ctx.user),input))),
    select:protectedProcedure.input(protectionCandidateSelectInput).mutation(({ctx,input})=>call(()=>service.select(actor(ctx.user),input))),
    getMySelections:protectedProcedure.query(({ctx})=>call(()=>service.getMySelections(actor(ctx.user)))),
    getMyCases:protectedProcedure.query(({ctx})=>call(()=>service.getMyCases(actor(ctx.user)))),
    submitCase:protectedProcedure.input(protectionCandidateCaseInput).mutation(({ctx,input})=>call(()=>service.submitCase(actor(ctx.user),input))),
    supplementCase:protectedProcedure.input(protectionCandidateSupplementInput).mutation(({ctx,input})=>call(()=>service.supplementCase(actor(ctx.user),input))),
    getOperationReceipt:protectedProcedure.input(protectionCandidateReceiptInput).query(({ctx,input})=>call(()=>service.getOperationReceipt(actor(ctx.user),input))),
    adminSavePolicy:protectedProcedure.input(protectionPolicySaveInput).mutation(({ctx,input})=>call(()=>service.adminSavePolicy(actor(ctx.user,true),input))),
    adminApprovePolicy:protectedProcedure.input(protectionPolicyApprovalInput).mutation(({ctx,input})=>call(()=>service.adminApprovePolicy(actor(ctx.user,true),input))),
    adminListCases:protectedProcedure.query(({ctx})=>call(()=>service.adminListCases(actor(ctx.user,true)))),
    adminReviewCase:protectedProcedure.input(protectionCandidateReviewInput).mutation(({ctx,input})=>call(()=>service.adminReviewCase(actor(ctx.user,true),input))),
  });
}
export function createProtectionCandidateRootRouter(service:ProtectionCandidateService) { return router({transportProtectionCandidate:createTransportProtectionCandidateRouter(service)}); }
export type ProtectionCandidateRootRouter=ReturnType<typeof createProtectionCandidateRootRouter>;
const store=createPostgresProtectionCandidateStore(async()=>{const {getDb}=await import("../db");return getDb();});
/** Not an enabled product. Integrator may construct with separately authorized backend adapters. */
export const transportProtectionCandidateRouter=createTransportProtectionCandidateRouter(createProtectionCandidateService(store));
