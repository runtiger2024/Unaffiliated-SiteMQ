import { router, protectedProcedure } from "../_core/trpc";
import { z } from "zod";
import { pickingSubjectInput, pickingReceiptInput, pickingWriteInput, warehousePackageSearchInput } from "../../shared/warehouseCompletion";
import { warehouseCompletionService, type createWarehouseCompletionService } from "../services/warehouseCompletion";
/** HTTP session is only actor routing; every service call re-reads persisted module+warehouse permission. */
export function createWarehouseCompletionRouter(service: ReturnType<typeof createWarehouseCompletionService> = warehouseCompletionService) {
  return router({
    warehouses: protectedProcedure.query(({ ctx }) => service.warehouses(ctx.user.id)),
    searchPackages: protectedProcedure.input(warehousePackageSearchInput).query(({ ctx, input }) => service.searchPackages(ctx.user.id, input)),
    findPickingShipment: protectedProcedure.input(z.object({ warehouseId: z.number().int().positive(), shipmentNo: z.string().trim().min(1).max(64) }).strict()).query(({ ctx, input }) => service.findPickingShipment(ctx.user.id, input)),
    pickingDetail: protectedProcedure.input(pickingSubjectInput).query(({ ctx, input }) => service.detail(ctx.user.id, input)),
    pickingReceipt: protectedProcedure.input(pickingReceiptInput).query(({ ctx, input }) => service.receipt(ctx.user.id, input)),
    pickingWrite: protectedProcedure.input(pickingWriteInput).mutation(({ ctx, input }) => service.write(ctx.user.id, input)),
  });
}
export const warehouseCompletionRouter = createWarehouseCompletionRouter();
export const warehouseCompletionContractRouter = router({ warehouseCompletion: warehouseCompletionRouter });
export type WarehouseCompletionContractRouter = typeof warehouseCompletionContractRouter;
