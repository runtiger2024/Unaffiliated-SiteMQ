import { z } from "zod";
import { router, adminProcedure } from "../_core/trpc";
import { reconciliationQuerySchema } from "../../shared/adminReconciliation";
import { reconciliationList, reconciliationCosts, reconciliationDetail } from "../services/adminReconciliation";
export const adminReconciliationRouter=router({
  list:adminProcedure.input(reconciliationQuerySchema).query(({ctx,input}) => reconciliationList(ctx.user.id,input)),
  detail:adminProcedure.input(z.object({entityType:z.enum(["MALL","SHIPMENT"]),entityId:z.number().int().positive()}).strict()).query(({ctx,input}) => reconciliationDetail(ctx.user.id,input.entityType,input.entityId)),
  costs:adminProcedure.input(z.object({orderId:z.number().int().positive()}).strict()).query(({ctx,input}) => reconciliationCosts(ctx.user.id,input.orderId)),
  export:adminProcedure.input(z.object({filter:reconciliationQuerySchema,includeCosts:z.boolean().default(false)}).strict()).query(({ctx,input}) => reconciliationList(ctx.user.id,input.filter,true,input.includeCosts)),
});
