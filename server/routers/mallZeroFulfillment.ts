import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { readMallZeroFulfillment } from "../services/mallZeroFulfillment";
const input = z.object({ orderId: z.number().int().positive() }).strict();
/** Read-only financial/fulfillment evidence. Does not grant an action permission. */
export const mallZeroFulfillmentRouter = router({
  state: protectedProcedure.input(input).query(({ctx,input}) => readMallZeroFulfillment(ctx.user.id,input.orderId)),
  // The service revalidates active actor + mall_orders + every original warehouse scope.
  adminState: protectedProcedure.input(input).query(({ctx,input}) => readMallZeroFulfillment(ctx.user.id,input.orderId,true)),
});
