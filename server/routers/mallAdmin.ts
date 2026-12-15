import { router, adminProcedure } from "../_core/trpc";
import { mallAdminInputs, type MallReturnDTO } from "../../shared/mall";
import { database } from "../services/mallCore";
import * as query from "../services/mallQueries";
import * as commerce from "../services/mallCommerce";
import * as payment from "../services/mallPayments";
import * as fulfillment from "../services/mallFulfillment";
import * as returns from "../services/mallReturns";
import { denyMallRefundWorkflowAsReturn } from "../services/mallProcurementPolicy";
import { saveSettings, issueMallInvoice } from "../services/mallInvoice";
import { mallProductAdminProcedures } from "./mallProductAdmin";
import * as pricing from "../services/mallPricing";
import { updateItemProgress } from "../services/mallProcurementProgress";
import { itemProgressResult } from "../services/mallItemProgressResult";
import { z } from "zod";
import { proofKeySchema } from "../../shared/paymentProof";
import { paymentProofReceipt } from "../services/paymentProofReceipt";
import { mallCampaignEvidenceReceipt } from "../services/mallCampaignReceipt";
import { mallCheckoutPayments } from "../services/mallCheckoutPayment";
import { mallRefundInputs } from "../services/mallCheckoutRefund";
import { mallPurchaseDetail } from "../services/mallPurchaseDetail";
export const mallAdminRouter = router({
  purchaseDetail: adminProcedure.input(mallAdminInputs.order).query(({ctx,input})=>mallPurchaseDetail(ctx.user.id,input.id,true)),
  refundOriginalStatus: adminProcedure
    .input(mallRefundInputs.status)
    .query(({ ctx, input }) =>
      mallCheckoutPayments.refundStatus(ctx.user.id, input)
    ),
  refundOriginal: adminProcedure
    .input(mallRefundInputs.create)
    .mutation(({ ctx, input }) =>
      mallCheckoutPayments.refundOriginal(ctx.user.id, input)
    ),
  refundOriginalReceipt: adminProcedure
    .input(mallRefundInputs.receipt)
    .mutation(({ ctx, input }) =>
      mallCheckoutPayments.refundReceipt(ctx.user.id, input)
    ),
  campaignEvidenceReceipt: adminProcedure
    .input(
      z
        .object({
          orderId: z.number().int().positive(),
          operationKey: proofKeySchema,
        })
        .strict()
    )
    .query(({ ctx, input }) =>
      mallCampaignEvidenceReceipt(
        ctx.user.id,
        input.orderId,
        input.operationKey
      )
    ),
  recordCampaignEvidence: adminProcedure
    .input(mallAdminInputs.recordCampaignEvidence)
    .mutation(({ ctx, input }) =>
      fulfillment.recordCampaignEvidence(ctx.user.id, input)
    ),
  ...mallProductAdminProcedures,
  reviewReceipt: adminProcedure
    .input(
      z
        .object({ paymentId: z.number().int().positive(), key: proofKeySchema })
        .strict()
    )
    .query(({ ctx, input }) =>
      paymentProofReceipt(
        ctx.user.id,
        { kind: "MALL_PAYMENT", id: input.paymentId },
        input.key,
        true
      )
    ),
  promotions: adminProcedure
    .input(mallAdminInputs.promotions)
    .query(({ ctx, input }) => pricing.promotions(ctx.user.id, input)),
  savePromotion: adminProcedure
    .input(mallAdminInputs.savePromotion)
    .mutation(({ ctx, input }) => pricing.savePromotion(ctx.user.id, input)),
  updateItemProgress: adminProcedure
    .input(mallAdminInputs.updateItemProgress)
    .mutation(({ ctx, input }) => updateItemProgress(ctx.user.id, input)),
  itemProgressResult: adminProcedure
    .input(mallAdminInputs.updateItemProgress)
    .query(({ ctx, input }) => itemProgressResult(ctx.user.id, input)),
  products: adminProcedure
    .input(mallAdminInputs.products)
    .query(({ input }) => query.listProducts(input, true)),
  saveProduct: adminProcedure
    .input(mallAdminInputs.saveProduct)
    .mutation(({ ctx, input }) => commerce.saveProduct(ctx.user.id, input)),
  setProductActive: adminProcedure
    .input(mallAdminInputs.setProductActive)
    .mutation(({ ctx, input }) =>
      commerce.setProductActive(ctx.user.id, input)
    ),
  orders: adminProcedure
    .input(mallAdminInputs.orders)
    .query(async ({ input }) => {
      const db = await database();
      const result = await query.listOrders(input);
      return {
        ...result,
        items: await Promise.all(result.items.map(o => query.orderDTO(db, o))),
      };
    }),
  order: adminProcedure
    .input(mallAdminInputs.order)
    .query(({ input }) => query.order(input.id)),
  pendingPaymentCount: adminProcedure
    .input(mallAdminInputs.pendingPaymentCount)
    .query(() => payment.pendingPaymentCount()),
  reviewPayment: adminProcedure
    .input(mallAdminInputs.reviewPayment)
    .mutation(({ ctx, input }) => payment.reviewPayment(ctx.user.id, input)),
  quoteExtraCharge: adminProcedure
    .input(mallAdminInputs.quoteExtraCharge)
    .mutation(({ ctx, input }) => payment.quoteExtraCharge(ctx.user.id, input)),
  fulfill: adminProcedure
    .input(mallAdminInputs.fulfill)
    .mutation(({ ctx, input }) => fulfillment.fulfill(ctx.user.id, input)),
  completeGroup: adminProcedure
    .input(mallAdminInputs.completeGroup)
    .mutation(({ ctx, input }) =>
      fulfillment.completeGroup(ctx.user.id, input)
    ),
  reviewReturn: adminProcedure
    .input(mallAdminInputs.reviewReturn)
    .mutation(({ctx,input}) => returns.reviewReturn(ctx.user.id,input)),
  recordRefund: adminProcedure
    .input(mallAdminInputs.recordRefund)
    .mutation(
      ({}): Promise<MallReturnDTO> =>
        Promise.resolve(denyMallRefundWorkflowAsReturn())
    ),
  settings: adminProcedure
    .input(mallAdminInputs.settings)
    .query(async () => query.settings(await database())),
  saveSettings: adminProcedure
    .input(mallAdminInputs.saveSettings)
    .mutation(({ ctx, input }) => saveSettings(ctx.user.id, input)),
  issueInvoice: adminProcedure
    .input(mallAdminInputs.issueInvoice)
    .mutation(({ ctx, input }) => issueMallInvoice(ctx.user.id, input)),
});
