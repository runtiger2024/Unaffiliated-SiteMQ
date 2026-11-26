import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../_core/trpc";
import { ZodError } from "zod";
import { protectionSaveInput, protectionListInput, protectionQuoteInput, protectionCaseInput, protectionTransitionInput,
  protectionSyntheticPreviewInput, protectionReceiptInput, protectionCaseIdInput, protectionAssessmentInput, type ProtectionActor } from "../../shared/transportProtectionDraft";
import { createProtectionDraftService, ProtectionDraftError, type ProtectionDraftService } from "../services/transportProtectionDraft";
import { createPostgresProtectionDraftStore } from "../services/transportProtectionStore";
function actor(user: { id: number; role: string }, admin = false): ProtectionActor {
  if (admin && user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "沒有保障草案管理權限。" });
  return { id: user.id, role: user.role === "admin" ? "ADMIN" : "CUSTOMER" };
}
async function call<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (error) {
    if (error instanceof ZodError) throw new TRPCError({ code: "BAD_REQUEST", message: "草案輸入資料不正確。", cause: error });
    if (!(error instanceof ProtectionDraftError)) throw error;
    const code = error.code === "FORBIDDEN" ? "FORBIDDEN" : error.code === "CONFLICT" || error.code === "DUPLICATE_PROTECTION" ? "CONFLICT" :
      error.code === "PERSISTENCE_UNAVAILABLE" ? "SERVICE_UNAVAILABLE" : error.code === "RULES_NOT_CONFIGURED" || error.code === "UNKNOWN_SOURCE" || error.code === "QUOTE_NOT_CONFIRMED" ? "PRECONDITION_FAILED" : "BAD_REQUEST";
    throw new TRPCError({ code, message: error.message, cause: error });
  }
}
export function createTransportProtectionDraftRouter(service: ProtectionDraftService) {
  return router({
    getTermsPreview: protectedProcedure.query(({ ctx }) => call(() => service.getTermsPreview(actor(ctx.user)))),
    getQuotePreview: protectedProcedure.input(protectionQuoteInput).query(({ ctx, input }) => call(() => service.getQuotePreview(actor(ctx.user), input))),
    getMyCases: protectedProcedure.input(protectionListInput.optional()).query(({ ctx, input }) => call(() => service.getMyCases(actor(ctx.user), input))),
    getCaseDraft: protectedProcedure.input(protectionCaseIdInput).query(({ ctx, input }) => call(() => service.getCaseDraft(actor(ctx.user), input))),
    submitCaseDraft: protectedProcedure.input(protectionCaseInput).mutation(({ ctx, input }) => call(() => service.submitCaseDraft(actor(ctx.user), input))),
    transitionCase: protectedProcedure.input(protectionTransitionInput).mutation(({ ctx, input }) => call(() => service.transitionCase(actor(ctx.user), input))),
    getOperationReceipt: protectedProcedure.input(protectionReceiptInput).query(({ ctx, input }) => call(() => service.getOperationReceipt(actor(ctx.user), input))),
    adminGetConfig: protectedProcedure.query(({ ctx }) => call(() => service.adminGetConfig(actor(ctx.user, true)))),
    adminSaveConfig: protectedProcedure.input(protectionSaveInput).mutation(({ ctx, input }) => call(() => service.adminSaveConfig(actor(ctx.user, true), input))),
    adminListCases: protectedProcedure.input(protectionListInput.optional()).query(({ ctx, input }) => call(() => service.adminListCases(actor(ctx.user, true), input))),
    adminCreateSyntheticPreview: protectedProcedure.input(protectionSyntheticPreviewInput).mutation(({ ctx, input }) => call(() => service.adminCreateSyntheticPreview(actor(ctx.user, true), input))),
    adminRecordDraftAssessment: protectedProcedure.input(protectionAssessmentInput).mutation(({ ctx, input }) => call(() => service.adminRecordDraftAssessment(actor(ctx.user, true), input))),
  });
}
/** Local typing scope reuses the existing tRPC proxy/provider; integrator mounts this namespace once. */
export function createProtectionDraftRootRouter(service: ProtectionDraftService) { return router({ transportProtectionDraft: createTransportProtectionDraftRouter(service) }); }
export type ProtectionDraftRootRouter = ReturnType<typeof createProtectionDraftRootRouter>;
const store = createPostgresProtectionDraftStore(async () => { const { getDb } = await import("../db"); return getDb(); });
export const transportProtectionDraftRouter = createTransportProtectionDraftRouter(createProtectionDraftService(store));
