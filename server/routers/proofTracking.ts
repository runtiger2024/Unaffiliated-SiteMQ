import { z } from 'zod';
import { protectedProcedure, router } from '../_core/trpc';
import { listPendingProofTracking, markProofTracking, readProofTrackingReceipt } from '../services/proofTracking';
const key = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
export const proofTrackingRouter = router({
  pending: protectedProcedure.input(z.object({ afterId: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(100).default(50) }).strict().default({ afterId: 0, limit: 50 })).query(({ ctx, input }) => listPendingProofTracking(ctx.user.id, input.afterId, input.limit)),
  mark: protectedProcedure.input(z.object({ shipmentId: z.number().int().positive(), expectedRevision: z.number().int().positive(), confirmationToken: z.string().regex(/^[a-f0-9]{64}$/), operationKey: key }).strict()).mutation(({ ctx, input }) => markProofTracking(input, ctx.user.id)),
  receipt: protectedProcedure.input(z.object({ shipmentId: z.number().int().positive(), operationKey: key }).strict()).query(({ ctx, input }) => readProofTrackingReceipt(input.shipmentId, ctx.user.id, input.operationKey)),
});
