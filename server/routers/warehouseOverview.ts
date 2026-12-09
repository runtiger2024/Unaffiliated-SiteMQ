import { router, protectedProcedure } from "../_core/trpc";
import {
  overviewScopeInput,
  overviewRecentInput,
  warehouseOverviewService,
  type createWarehouseOverviewService,
} from "../services/warehouseOverview";

/** Authentication routes an actor ID only. Every call uses persisted active actor and exact read scope. */
export function createWarehouseOverviewRouter(
  service: ReturnType<
    typeof createWarehouseOverviewService
  > = warehouseOverviewService
) {
  return router({
    warehouses: protectedProcedure.query(({ ctx }) =>
      service.warehouses(ctx.user.id)
    ),
    summary: protectedProcedure
      .input(overviewScopeInput)
      .query(({ ctx, input }) => service.summary(ctx.user.id, input)),
    recent: protectedProcedure
      .input(overviewRecentInput)
      .query(({ ctx, input }) => service.recent(ctx.user.id, input)),
  });
}
export const warehouseOverviewRouter = createWarehouseOverviewRouter();
// Allows isolated UI type checking before the parent mounts the actual top-level router.
export const warehouseOverviewContractRouter = router({
  warehouseOverview: warehouseOverviewRouter,
});
export type WarehouseOverviewContractRouter =
  typeof warehouseOverviewContractRouter;
