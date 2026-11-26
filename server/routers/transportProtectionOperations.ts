import { TRPCError } from "@trpc/server";
import { ZodError } from "zod";
import { router,protectedProcedure } from "../_core/trpc";
import * as D from "../../shared/transportProtectionOperations";
import type { ProtectionCandidateActor } from "../../shared/transportProtectionCandidate";
import type { ProtectionOperationsService } from "../services/transportProtectionOperations";
import { ProtectionDraftError } from "../services/transportProtectionDraft";
function actor(user:{id:number;role:string},admin=false):ProtectionCandidateActor {if(admin&&user.role!=="admin")throw new TRPCError({code:"FORBIDDEN",message:"需要真正管理員，不以 staff 或客戶布林值核結果。"});return{id:user.id,role:user.role==="admin"?"ADMIN":"CUSTOMER"};}
async function call<T>(f:()=>Promise<T>){try{return await f();}catch(e){if(e instanceof ZodError)throw new TRPCError({code:"BAD_REQUEST",cause:e});if(e instanceof ProtectionDraftError)throw new TRPCError({code:e.code==="FORBIDDEN"?"FORBIDDEN":e.code==="CONFLICT"?"CONFLICT":e.code==="PERSISTENCE_UNAVAILABLE"?"SERVICE_UNAVAILABLE":e.code==="INVALID_INPUT"?"BAD_REQUEST":"PRECONDITION_FAILED",message:e.message,cause:e});throw e;}}
export function createTransportProtectionOperationsRouter(service:ProtectionOperationsService){return router({
 list:protectedProcedure.input(D.protectionOperationsScopeInput).query(({ctx,input})=>call(()=>service.list(actor(ctx.user),input))),
 getOperationReceipt:protectedProcedure.input(D.protectionOperationsReceiptInput).query(({ctx,input})=>call(()=>service.getOperationReceipt(actor(ctx.user),input))),
 uploadDocument:protectedProcedure.input(D.protectionDocumentUploadInput).mutation(({ctx,input})=>call(()=>service.uploadDocument(actor(ctx.user),input))),
 recoverDocument:protectedProcedure.input(D.protectionOperationsReceiptInput).mutation(({ctx,input})=>call(()=>service.recoverDocument(actor(ctx.user),input))),
 readDocument:protectedProcedure.input(D.protectionDocumentReadInput).query(({ctx,input})=>call(()=>service.readDocument(actor(ctx.user),input))),
 createFeeOrder:protectedProcedure.input(D.protectionFeeCreateInput).mutation(({ctx,input})=>call(()=>service.createFeeOrder(actor(ctx.user),input))),
 submitFeeProof:protectedProcedure.input(D.protectionFeeProofInput).mutation(({ctx,input})=>call(()=>service.submitFeeProof(actor(ctx.user),input))),
 adminRegisterAuthorization:protectedProcedure.input(D.protectionRegistryInput).mutation(({ctx,input})=>call(()=>service.adminRegisterAuthorization(actor(ctx.user,true),input))),
 adminRevokeAuthorization:protectedProcedure.input(D.protectionRevokeInput).mutation(({ctx,input})=>call(()=>service.adminRevokeAuthorization(actor(ctx.user,true),input))),
 adminRecordLossDecision:protectedProcedure.input(D.protectionLossDecisionInput).mutation(({ctx,input})=>call(()=>service.adminRecordLossDecision(actor(ctx.user,true),input))),
 adminCreateCompensationBatch:protectedProcedure.input(D.protectionBankBatchInput).mutation(({ctx,input})=>call(()=>service.adminCreateCompensationBatch(actor(ctx.user,true),input))),
 adminReconcileBank:protectedProcedure.input(D.protectionBankReconcileInput).mutation(({ctx,input})=>call(()=>service.adminReconcileBank(actor(ctx.user,true),input))),
 adminFreezeAllocation:protectedProcedure.input(D.protectionAllocationFreezeInput).mutation(({ctx,input})=>call(()=>service.adminFreezeAllocation(actor(ctx.user,true),input))),
 adminSaveAllocationDraft:protectedProcedure.input(D.protectionAllocationDraftInput).mutation(({ctx,input})=>call(()=>service.adminSaveAllocationDraft(actor(ctx.user,true),input))),
 });}
export function createProtectionOperationsRootRouter(service:ProtectionOperationsService){return router({transportProtectionOperations:createTransportProtectionOperationsRouter(service)});}
export type ProtectionOperationsRootRouter=ReturnType<typeof createProtectionOperationsRootRouter>;
