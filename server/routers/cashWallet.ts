import { protectedProcedure, router } from "../_core/trpc";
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
/** Admin methods also re-read active full-admin authority INSIDE the service TX.
 * Generic admin.users/scoped-module grants never authorize a credit. */
export function createCashWalletRouter(
  service: typeof defaultService = defaultService
) {
  return router({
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
