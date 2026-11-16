import { router, protectedProcedure } from "../_core/trpc";
import { getMemberSummary } from "../services/memberSummary";

export const memberSummaryRouter = router({
  current: protectedProcedure.query(({ ctx }) => getMemberSummary(ctx.user.id)),
});
