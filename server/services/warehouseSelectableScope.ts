import { TRPCError } from "@trpc/server";
import type { PublicWarehouse } from "../../shared/warehouse";
import { withTransaction } from "../db";
import { authorizeWarehouseCompletion } from "./warehouseCompletion";
import { getSelectableWarehouses, type WarehouseDb } from "./warehouses";

export interface ActorSelectableWarehousesDependencies {
  transaction<T>(run: (tx: WarehouseDb) => Promise<T>): Promise<T>;
  list(tx: WarehouseDb): Promise<PublicWarehouse[]>;
  authorize(tx: WarehouseDb, actorId: number, warehouseId: number): Promise<unknown>;
}

/** Reuse the persisted read policy; listing never grants intake/write permission. */
export function createActorSelectableWarehouses(
  dependencies: ActorSelectableWarehousesDependencies = {
    transaction: run => withTransaction(run),
    list: getSelectableWarehouses,
    authorize: authorizeWarehouseCompletion,
  },
): (actorId: number) => Promise<PublicWarehouse[]> {
  return actorId => dependencies.transaction(async tx => {
    const active = await dependencies.list(tx);
    const selectable: PublicWarehouse[] = [];
    for (const warehouse of active) {
      try {
        // The same transaction re-reads/locks the active user, assigned active
        // roles, exact warehouse scope and active warehouse. No context claims.
        await dependencies.authorize(tx, actorId, warehouse.id);
        selectable.push(warehouse);
      } catch (error) {
        // Revoked/absent read grants are filtered, never replaced with all/default.
        // Database errors and changed/inactive warehouse failures must surface.
        if (!(error instanceof TRPCError) || error.code !== "FORBIDDEN") throw error;
      }
    }
    return selectable;
  });
}

export const getActorSelectableWarehouses: (actorId: number) => Promise<PublicWarehouse[]> =
  createActorSelectableWarehouses();
