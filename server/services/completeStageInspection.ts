import { TRPCError } from '@trpc/server';
import { sql } from 'drizzle-orm';
import { inspectionSelectionSchema, warehouseConfigSchema, type InspectionSnapshot } from '../../shared/warehouseOperations';
import { buildInspectionSnapshot, inspectionSeaService } from './warehouseOperations';
import { persistShipmentInspectionInTransaction } from './warehouseOperationsCreate';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { z } from 'zod';
export const originalInspectionSelection = inspectionSelectionSchema.optional();
import {warehouseOperationsReady,readWarehouseOperationsConfig} from "./warehouseOperationsStore";
type Executor = Pick<NodePgDatabase<any>, 'execute'>;
export async function originalInspectionSnapshot(tx:Executor, selection:z.infer<typeof inspectionSelectionSchema>|undefined, packageIds:number[], ownerId:number):Promise<InspectionSnapshot|null> {
  if (!selection) return null;
  if(!await warehouseOperationsReady(tx))throw new TRPCError({code:'PRECONDITION_FAILED',message:'逐包開箱schema未完成，沒有收取開箱費'});
  const config=await readWarehouseOperationsConfig(tx);
  return buildInspectionSnapshot(config,selection,packageIds,ownerId,new Date().toISOString());
}
export function appendOriginalInspectionService(existing:{id:string;name:string;price:number}[], snapshot:InspectionSnapshot|null) {
  if(existing.some(s=>s.id==='warehouse-inspection'))throw new TRPCError({code:'BAD_REQUEST',message:'逐包開箱须使用本人原package授權，不可當整單附加服務重複收費'});
  return snapshot?[...existing,inspectionSeaService(snapshot)]:existing;
}
export const saveOriginalInspection = persistShipmentInspectionInTransaction;
/** Only an explicitly configured new quote stage disables legacy direct confirmation.
 * Missing new schema/config does not touch paid historical rows or silently activate features. */
export async function assertNoNewQuoteBypass(tx:Executor) {
  const marker=(await tx.execute(sql`SELECT to_regclass('public.warehouse_operations') AS ready`)).rows[0];
  if(!marker?.ready)return;
  const config=await readWarehouseOperationsConfig(tx);
  if(config.quoteEnabled)throw new TRPCError({code:'PRECONDITION_FAILED',message:'本階段請發布倉庫實測報價；本人明示接受最新版本後才產生待付款，不使用舊終包指令直接付款。'});
}
