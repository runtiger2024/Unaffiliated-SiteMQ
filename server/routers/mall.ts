import { router, publicProcedure, protectedProcedure } from "../_core/trpc";
import { mallInputs, type MallOrderDTO, type MallReturnDTO } from "../../shared/mall";
import { publicWarehouse } from "../../shared/warehouse";
import { eq, asc } from "drizzle-orm";
import { warehouses } from "../../drizzle/schema";
import { database } from "../services/mallCore";
import * as query from "../services/mallQueries";
import * as commerce from "../services/mallCommerce";
import * as payment from "../services/mallPayments";
import * as returns from "../services/mallReturns";
import { denyMallRefundWorkflowAsReturn } from "../services/mallProcurementPolicy";
export const mallRouter = router({
  config: publicProcedure.input(mallInputs.config).query(async () => {
    const db = await database();
    const { revision: _revision, ...settings } = await query.settings(db);
    return {
      ...settings,
      warehouses: (
        await db
          .select()
          .from(warehouses)
          .where(eq(warehouses.isActive, true))
          .orderBy(asc(warehouses.code))
      ).map(publicWarehouse),
    };
  }),
  listProducts: publicProcedure
    .input(mallInputs.listProducts)
    .query(async ({ input }) => {
      const result = await query.listProducts(input);
      return { ...result, items: result.items.map(query.publicProduct) };
    }),
  product: publicProcedure
    .input(mallInputs.product)
    .query(async ({ input }) =>
      query.publicProduct(await query.product(input.id))
    ),
  cart: protectedProcedure
    .input(mallInputs.cart)
    .query(async ({ ctx, input }) => query.readCart(await database(), ctx.user.id, input)),
  addCart: protectedProcedure
    .input(mallInputs.addCart)
    .mutation(({ ctx, input }) => commerce.addCart(ctx.user.id, input)),
  updateCart: protectedProcedure
    .input(mallInputs.updateCart)
    .mutation(({ ctx, input }) => commerce.updateCart(ctx.user.id, input)),
  removeCart: protectedProcedure
    .input(mallInputs.removeCart)
    .mutation(({ ctx, input }) => commerce.removeCart(ctx.user.id, input)),
  checkout: protectedProcedure
    .input(mallInputs.checkout)
    .mutation(({ ctx, input }) => commerce.checkout(ctx.user.id, input)),
  orders: protectedProcedure
    .input(mallInputs.orders)
    .query(async ({ ctx, input }) => {
      const result = await query.listOrders(input, ctx.user.id);
      return { ...result, items: result.items.map(query.summary) };
    }),
  order: protectedProcedure
    .input(mallInputs.order)
    .query(async ({ ctx, input }): Promise<MallOrderDTO> => {
      const {
        userId: _userId,
        revision: _revision,
        ...order
      } = await query.order(input.id, ctx.user.id);
      return order;
    }),
  paymentInfo: protectedProcedure
    .input(mallInputs.paymentInfo)
    .query(({ ctx, input }) => query.paymentInfo(ctx.user.id, input.orderId)),
  submitPaymentProof: protectedProcedure
    .input(mallInputs.submitPaymentProof)
    .mutation(({ ctx, input }) =>
      payment.submitPaymentProof(ctx.user.id, input)
    ),
  acceptExtraCharge: protectedProcedure
    .input(mallInputs.acceptExtraCharge)
    .mutation(({ ctx, input }) =>
      payment.acceptExtraCharge(ctx.user.id, input)
    ),
  cancel: protectedProcedure
    .input(mallInputs.cancel)
    .mutation(({ ctx, input }) => returns.cancel(ctx.user.id, input)),
  requestReturn: protectedProcedure
    .input(mallInputs.requestReturn)
    .mutation(({}): Promise<MallReturnDTO> =>
      Promise.resolve(denyMallRefundWorkflowAsReturn())
    ),
});
