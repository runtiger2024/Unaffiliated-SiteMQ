import { router, publicProcedure, protectedProcedure } from "../_core/trpc";
import { mallInputs, cartOperationIdentitySchema, type MallOrderDTO, type MallReturnDTO } from "../../shared/mall";
import { publicWarehouse } from "../../shared/warehouse";
import { eq, asc } from "drizzle-orm";
import { warehouses } from "../../drizzle/schema";
import { database } from "../services/mallCore";
import * as query from "../services/mallQueries";
import * as commerce from "../services/mallCommerce";
import * as payment from "../services/mallPayments";
import * as returns from "../services/mallReturns";
import { mallPurchaseDetail } from "../services/mallPurchaseDetail";
import * as wishlist from "../services/mallWishlist";
import { z } from "zod";
import { proofKeySchema } from "../../shared/paymentProof";
import { paymentProofReceipt } from "../services/paymentProofReceipt";
import { readCartOperationReceipt } from "../services/v414CartOperationReceipt";
import { mallDeductionInputs, mallDeductions } from "../services/mallDeductions";
import { readMallDeductionState } from "../services/mallDeductionRead";
import { mallCheckoutPayments, mallPaymentInputs } from "../services/mallCheckoutPayment";
export const mallRouter = router({
  purchaseDetail: protectedProcedure.input(mallInputs.paymentInfo).query(({ctx,input})=>mallPurchaseDetail(ctx.user.id,input.orderId)),
  checkoutPaymentInfo: protectedProcedure.input(mallInputs.paymentInfo).query(({ctx,input})=>query.checkoutPaymentInfo(ctx.user.id,input.orderId)),
  checkoutPaymentOptions: protectedProcedure.input(z.object({orderId:z.number().int().positive(),paymentId:z.number().int().positive()}).strict()).query(({ctx,input})=>mallCheckoutPayments.options(ctx.user.id,input.orderId,input.paymentId)),
  checkoutPaymentQuote: protectedProcedure.input(mallPaymentInputs.quote).query(({ctx,input})=>mallCheckoutPayments.quote(ctx.user.id,input)),
  checkoutPaymentCreate: protectedProcedure.input(mallPaymentInputs.create).mutation(({ctx,input})=>mallCheckoutPayments.create(ctx.user.id,input)),
  checkoutPaymentReceipt: protectedProcedure.input(mallPaymentInputs.receipt).mutation(({ctx,input})=>mallCheckoutPayments.receipt(ctx.user.id,input)),
  deductionState: protectedProcedure.input(z.object({ orderId: z.number().int().positive() }).strict()).query(({ ctx, input }) => readMallDeductionState(ctx.user.id, input.orderId)),
  deductionQuote: protectedProcedure.input(mallDeductionInputs.quote).query(({ ctx, input }) => mallDeductions.quote(ctx.user.id, input)),
  deductionConfirm: protectedProcedure.input(mallDeductionInputs.confirm).mutation(({ ctx, input }) => mallDeductions.confirm(ctx.user.id, input)),
  deductionReceipt: protectedProcedure.input(mallDeductionInputs.receipt).query(({ ctx, input }) => mallDeductions.receipt(ctx.user.id, input)),
  cartOperationReceipt: protectedProcedure.input(cartOperationIdentitySchema.omit({ actorId: true }).refine(v => cartOperationIdentitySchema.safeParse({ ...v, actorId: 1 }).success, "原購物車操作識別不一致")).query(async ({ ctx, input }) => readCartOperationReceipt(await database(), { ...input, actorId: ctx.user.id })),
  wishlist: protectedProcedure.input(wishlist.wishlistInputs.list).query(({ctx,input}) => wishlist.listWishlist(ctx.user.id,input)),
  wishlistEntry: protectedProcedure.input(wishlist.wishlistInputs.entry).query(({ctx,input}) => wishlist.getWishlistEntry(ctx.user.id,input)),
  proofReceipt: protectedProcedure.input(z.object({paymentId:z.number().int().positive(),key:proofKeySchema}).strict()).query(({ctx,input})=>paymentProofReceipt(ctx.user.id,{kind:"MALL_PAYMENT",id:input.paymentId},input.key)),
  saveWishlist: protectedProcedure.input(wishlist.wishlistInputs.save).mutation(({ctx,input}) => wishlist.saveWishlist(ctx.user.id,input)),
  updateWishlist: protectedProcedure.input(wishlist.wishlistInputs.update).mutation(({ctx,input}) => wishlist.updateWishlist(ctx.user.id,input)),
  removeWishlist: protectedProcedure.input(wishlist.wishlistInputs.remove).mutation(({ctx,input}) => wishlist.removeWishlist(ctx.user.id,input.id)),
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
    .mutation(({ctx,input}) => returns.requestReturn(ctx.user.id,input)),
});
