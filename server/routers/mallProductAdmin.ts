import { router, adminProcedure } from "../_core/trpc";
import { mallAdminInputs } from "../../shared/mall";
import { mallCostInputs } from "../../shared/mallV397Costs";
import * as products from "../services/mallProductAdmin";

/** Spread these procedures into mallAdmin only; do not add a public cost route.
 * Service repeats auth/grant checks so REST/internal calls cannot bypass the private boundary.
 */
export const mallProductAdminProcedures = {
  cost: adminProcedure
    .input(mallCostInputs.cost)
    .query(({ ctx, input }) => products.cost(ctx.user.id, input)),
  saveCost: adminProcedure
    .input(mallCostInputs.saveCost)
    .mutation(({ ctx, input }) => products.saveCost(ctx.user.id, input)),
  previewBulk: adminProcedure
    .input(mallAdminInputs.previewBulk)
    .mutation(({ ctx, input }) => products.previewBulk(ctx.user.id, input)),
  bulkUpdate: adminProcedure
    .input(mallAdminInputs.bulkUpdate)
    .mutation(({ ctx, input }) => products.bulkUpdate(ctx.user.id, input)),
};
export const mallProductAdminRouter = router(mallProductAdminProcedures);
