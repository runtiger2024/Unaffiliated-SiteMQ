import { adminProcedure, publicProcedure, router } from "../_core/trpc";
import { warehouseInputs } from "../../shared/warehouse";
import {
  assignLegacyPackageWarehouse, getSelectableWarehouses, listAdminWarehouses,
  saveWarehouse, setDefaultWarehouse, setWarehouseActive,
} from "../services/warehouses";

export const warehousesRouter = router({
  list: publicProcedure.input(warehouseInputs.list).query(() => getSelectableWarehouses()),
  adminList: adminProcedure.input(warehouseInputs.adminList).query(() => listAdminWarehouses()),
  save: adminProcedure.input(warehouseInputs.save).mutation(({ ctx, input }) => saveWarehouse(input, ctx.user)),
  setActive: adminProcedure.input(warehouseInputs.setActive).mutation(({ ctx, input }) => setWarehouseActive(input, ctx.user)),
  setDefault: adminProcedure.input(warehouseInputs.setDefault).mutation(({ ctx, input }) => setDefaultWarehouse(input, ctx.user)),
  assignLegacyPackage: adminProcedure.input(warehouseInputs.assignLegacyPackage).mutation(({ ctx, input }) => assignLegacyPackageWarehouse(input, ctx.user)),
});
