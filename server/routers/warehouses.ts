import { adminProcedure, publicProcedure, router } from "../_core/trpc";
import { warehouseInputs } from "../../shared/warehouse";
import {
  assignLegacyPackageWarehouse, getSelectableWarehouses, listAdminWarehouses,
  saveWarehouse, setDefaultWarehouse, setWarehouseActive,
} from "../services/warehouses";

import { z } from 'zod';
import { operationKeySchema } from '../../shared/packageSupplement';
import { warehouseExceptionCreateInput, warehouseExceptionAppendInput, warehouseExceptionListInput } from '../../shared/warehouseExceptions';
import { listWarehouseExceptions, getWarehouseException, createWarehouseException, appendWarehouseException, warehouseExceptionReceipt, warehouseExceptionCandidates } from '../services/warehouseExceptions';
/** P mounts under admin.warehouseExceptions and maps that prefix to existing warehouses; service rechecks enabled persistent actor. */
export const warehouseExceptionsRouter = router({
 list:adminProcedure.input(warehouseExceptionListInput).query(({ctx,input})=>listWarehouseExceptions(ctx.user.id,input)),
 get:adminProcedure.input(z.object({id:z.number().int().positive()}).strict()).query(({ctx,input})=>getWarehouseException(ctx.user.id,input.id)),
 create:adminProcedure.input(warehouseExceptionCreateInput).mutation(({ctx,input})=>createWarehouseException(ctx.user.id,input)),
 append:adminProcedure.input(warehouseExceptionAppendInput).mutation(({ctx,input})=>appendWarehouseException(ctx.user.id,input)),
 receipt:adminProcedure.input(z.object({requestId:operationKeySchema}).strict()).query(({ctx,input})=>warehouseExceptionReceipt(ctx.user.id,input.requestId)),
 candidates:adminProcedure.query(({ctx})=>warehouseExceptionCandidates(ctx.user.id)),
});
export const warehousesRouter = router({
  list: publicProcedure.input(warehouseInputs.list).query(() => getSelectableWarehouses()),
  adminList: adminProcedure.input(warehouseInputs.adminList).query(() => listAdminWarehouses()),
  save: adminProcedure.input(warehouseInputs.save).mutation(({ ctx, input }) => saveWarehouse(input, ctx.user)),
  setActive: adminProcedure.input(warehouseInputs.setActive).mutation(({ ctx, input }) => setWarehouseActive(input, ctx.user)),
  setDefault: adminProcedure.input(warehouseInputs.setDefault).mutation(({ ctx, input }) => setDefaultWarehouse(input, ctx.user)),
  assignLegacyPackage: adminProcedure.input(warehouseInputs.assignLegacyPackage).mutation(({ ctx, input }) => assignLegacyPackageWarehouse(input, ctx.user)),
});
