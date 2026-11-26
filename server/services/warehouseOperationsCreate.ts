import {sql} from "drizzle-orm";
import type {NodePgDatabase} from "drizzle-orm/node-postgres";
import {TRPCError} from "@trpc/server";
import type {InspectionSnapshot,InspectionTask} from "../../shared/warehouseOperations";
/** INTERNAL ONLY. Call after original create writer locks sources and persists original shipment,
 * using buildInspectionSnapshot from the SAME server-validated config/selection used in preview.
 * No new order, no nested transaction, no money/points writes. SQL trigger verifies original package binding.
 * Caller must include inspectionSeaService(snapshot) exactly once in its original breakdown/service fee.
 */
export async function persistShipmentInspectionInTransaction(tx:Pick<NodePgDatabase<any>,"execute">,shipmentId:number,snapshot:InspectionSnapshot){
 if(!Number.isSafeInteger(shipmentId)||shipmentId<1||snapshot.basis!=="ORIGINAL_PACKAGE"||new Set(snapshot.packageIds).size!==snapshot.quantity||snapshot.totalMoneyCents!==snapshot.unitMoneyCents*snapshot.quantity)throw new TRPCError({code:"BAD_REQUEST",message:"原單開箱快照無效"});
 const insert=await tx.execute(sql`INSERT INTO warehouse_inspection_snapshots(shipment_id,owner_id,dto) VALUES(${shipmentId},${snapshot.authorizedBy},${JSON.stringify(snapshot)}::jsonb) RETURNING shipment_id`);
 if(insert.rows.length!==1)throw new TRPCError({code:"CONFLICT",message:"開箱快照未提交"});
 for(const packageId of snapshot.packageIds){const task:InspectionTask={shipmentId,packageId,revision:1,status:"AUTHORIZED",beforePhotoRefs:[],itemPhotoRefs:[],afterPhotoRefs:[],findings:"",exceptionReason:null,resolutionReason:null,resealedAt:null,actorId:snapshot.authorizedBy,updatedAt:snapshot.authorizedAt};const result=await tx.execute(sql`INSERT INTO warehouse_inspection_tasks(shipment_id,package_id,revision,status,dto) VALUES(${shipmentId},${packageId},1,'AUTHORIZED',${JSON.stringify(task)}::jsonb) RETURNING package_id`);if(result.rows.length!==1)throw new TRPCError({code:"CONFLICT",message:"逐包開箱任務未提交"});}
 return {shipmentId,snapshot};
}
