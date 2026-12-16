import { protectedProcedure, router } from "../_core/trpc";
import {
  resolveOverpaymentInputSchema,
  uploadOverpaymentAttachmentInputSchema,
  previewResolvedOverpaymentInputSchema,
  creditResolvedOverpaymentInputSchema,
  readOverpaymentAttachmentInputSchema,
} from "../../shared/cashWalletOverpayment";
import {
  resolveCashOverpayment,
  uploadCashOverpaymentAttachment,
  previewResolvedCashOverpayment,
  creditResolvedCashOverpayment,
  readCashOverpaymentAttachment,
  overpaymentChineseError,
} from "../services/cashWalletOverpayment";
import {
  cashBalanceInputSchema,
  cashOperationsInputSchema,
  cashPreviewShipmentInputSchema,
  cashApplyShipmentInputSchema,
  cashOperationReceiptInputSchema,
  cashPreviewOverpaymentInputSchema,
  cashCreditOverpaymentInputSchema,
  cashAdminOperationReceiptInputSchema,
} from "../../shared/cashWallet";
import {
  readCashBalance,
  readCashOperations,
  previewShipmentCash,
  applyShipmentCash,
  readCashOperationReceipt,
  previewCashOverpayment,
  creditCashOverpayment,
  readAdminCashOperationReceipt,
} from "../services/cashWallet";
const defaultService = {
  balance: readCashBalance,
  operations: readCashOperations,
  previewShipment: previewShipmentCash,
  applyShipment: applyShipmentCash,
  operationReceipt: readCashOperationReceipt,
  previewOverpayment: previewCashOverpayment,
  creditOverpayment: creditCashOverpayment,
  adminOperationReceipt: readAdminCashOperationReceipt,
};
const resolvedService = {
  readOverpaymentAttachment: readCashOverpaymentAttachment,
  resolveOverpayment: resolveCashOverpayment,
  uploadOverpaymentAttachment: uploadCashOverpaymentAttachment,
  previewResolvedOverpayment: previewResolvedCashOverpayment,
  creditResolvedOverpayment: creditResolvedCashOverpayment,
};
const resolvedProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  ctx.res?.setHeader("Cache-Control", "no-store, private");
  ctx.res?.setHeader("Pragma", "no-cache");
  try {
    const result = await next();
    if (!result.ok) throw overpaymentChineseError(result.error);
    return result;
  } catch (error) {
    throw overpaymentChineseError(error);
  }
});
/** Admin methods also re-read active full-admin authority INSIDE the service TX.
 * Generic admin.users/scoped-module grants never authorize a credit. */
export function createCashWalletRouter(
  service: typeof defaultService = defaultService,
  resolved: typeof resolvedService = resolvedService
) {
  return router({
    readOverpaymentAttachment: resolvedProcedure
      .input(readOverpaymentAttachmentInputSchema)
      .query(({ ctx, input }) =>
        resolved.readOverpaymentAttachment(input, ctx.user.id)
      ),
    resolveOverpayment: resolvedProcedure
      .input(resolveOverpaymentInputSchema)
      .query(({ ctx, input }) =>
        resolved.resolveOverpayment(input, ctx.user.id)
      ),
    uploadOverpaymentAttachment: resolvedProcedure
      .input(uploadOverpaymentAttachmentInputSchema)
      .mutation(({ ctx, input }) =>
        resolved.uploadOverpaymentAttachment(input, ctx.user.id)
      ),
    previewResolvedOverpayment: resolvedProcedure
      .input(previewResolvedOverpaymentInputSchema)
      .query(({ ctx, input }) =>
        resolved.previewResolvedOverpayment(input, ctx.user.id)
      ),
    creditResolvedOverpayment: resolvedProcedure
      .input(creditResolvedOverpaymentInputSchema)
      .mutation(({ ctx, input }) =>
        resolved.creditResolvedOverpayment(input, ctx.user.id)
      ),
    balance: protectedProcedure
      .input(cashBalanceInputSchema)
      .query(({ ctx }) => service.balance(ctx.user.id)),
    operations: protectedProcedure
      .input(cashOperationsInputSchema)
      .query(({ ctx, input }) => service.operations(input, ctx.user.id)),
    previewShipment: protectedProcedure
      .input(cashPreviewShipmentInputSchema)
      .query(({ ctx, input }) => service.previewShipment(input, ctx.user.id)),
    applyShipment: protectedProcedure
      .input(cashApplyShipmentInputSchema)
      .mutation(({ ctx, input }) => service.applyShipment(input, ctx.user.id)),
    operationReceipt: protectedProcedure
      .input(cashOperationReceiptInputSchema)
      .query(({ ctx, input }) => service.operationReceipt(input, ctx.user.id)),
    previewOverpayment: protectedProcedure
      .input(cashPreviewOverpaymentInputSchema)
      .query(({ ctx, input }) =>
        service.previewOverpayment(input, ctx.user.id)
      ),
    creditOverpayment: protectedProcedure
      .input(cashCreditOverpaymentInputSchema)
      .mutation(({ ctx, input }) =>
        service.creditOverpayment(input, ctx.user.id)
      ),
    adminOperationReceipt: protectedProcedure
      .input(cashAdminOperationReceiptInputSchema)
      .query(({ ctx, input }) =>
        service.adminOperationReceipt(input, ctx.user.id)
      ),
  });
}
export const cashWalletRouter = createCashWalletRouter();
