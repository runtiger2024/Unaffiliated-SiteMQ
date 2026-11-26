import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { and, asc, eq } from 'drizzle-orm';
import { adminProcedure, protectedProcedure, router } from '../_core/trpc';
import { listPackageBoxes, getPackageBoxesSummary, getPackageById, getUserAdminRoles } from '../db';
import { packageBoxes, packages, activityLogs } from '../../drizzle/schema';
import { ENV } from '../_core/env';
import { updatePackageAtWarehouse } from '../services/warehouses';
import { assertClaimedIntakePackage, assertWarehouseIntakeActor } from '../services/warehouseIntake';
import { persistentActor } from '../services/adminPermissionMatrix';
async function assertCanReadPackageBoxes(user:{id:number;role:string;email?:string|null},packageId:number) {
 const pkg=await getPackageById(packageId);if(!pkg)throw new TRPCError({code:'NOT_FOUND',message:'包裹不存在'});
 if(pkg.userId===user.id)return;
 const admin=user.role==='admin'||!!(user.email&&user.email===ENV.adminEmail)||(await getUserAdminRoles(user.id)).length>0;
 if(!admin)throw new TRPCError({code:'FORBIDDEN',message:'無權限查看此包裹分箱資料'});
}
const fields={boxNumber:z.number().int().min(1),length:z.number().positive().optional(),width:z.number().positive().optional(),height:z.number().positive().optional(),weight:z.number().positive().optional(),type:z.string(),remark:z.string().optional()};
export function assertBoxBelongsToPackage(box:{packageId:number}|undefined,packageId:number):void {
 if(!box||box.packageId!==packageId)throw new TRPCError({code:'CONFLICT',message:'分箱不屬於本包裹，請重新讀取'});
}
function measurements<T extends {length?:number|null;width?:number|null;height?:number|null}>(row:T) {
 const dims=[row.length,row.width,row.height];if(dims.some(v=>v!=null)&&!dims.every(v=>v!=null&&Number.isFinite(v)&&v>0))throw new TRPCError({code:'BAD_REQUEST',message:'長寬高須一起填寫或全部留白'});
 return dims.every(v=>v!=null)?Number(((row.length!*row.width!*row.height!)/1_000_000).toFixed(6)):null;
}
async function mutate(packageId:number,user:{id:number;email?:string|null},work:(tx:any)=>Promise<number|void>,action:string) {
 let result:number|void;
 const routing=await getPackageById(packageId);
 if(!routing)throw new TRPCError({code:'NOT_FOUND',message:'包裹不存在'});
 await updatePackageAtWarehouse(packageId,routing.warehouseId??undefined,{},user,pkg=>{if(pkg.warehouseId!==routing.warehouseId)throw new TRPCError({code:'CONFLICT',message:'包裹倉庫已更新，請重新讀取'});assertClaimedIntakePackage(pkg);},async(tx,pkg)=>{
   await assertWarehouseIntakeActor(tx,user.id,false);
   const a=await persistentActor(tx,user.id);
   if(!a.full&&(pkg.warehouseId===null||!a.permissions.includes(`warehouse_scope:${pkg.warehouseId}`)))throw new TRPCError({code:'FORBIDDEN',message:'無本倉作業權限'});
   result=await work(tx);
   const rows=await tx.select().from(packageBoxes).where(eq(packageBoxes.packageId,packageId)).orderBy(asc(packageBoxes.boxNumber)).for('update');
   if(rows.length>200||new Set(rows.map((b:any)=>b.boxNumber)).size!==rows.length)throw new TRPCError({code:'BAD_REQUEST',message:'分箱數量或箱號重複'});
   const arrivedBoxesJson=rows.map((b:any)=>({boxNumber:b.boxNumber,length:b.length,width:b.width,height:b.height,weight:b.weight,cbm:b.cbm,type:b.type}));
   // Preserve package status: only explicit warehouse.scanIn can receive a package.
   await tx.update(packages).set({arrivedBoxesJson,updatedAt:new Date()}).where(eq(packages.id,packageId));
   await tx.insert(activityLogs).values({action,targetId:String(packageId),userId:user.id,userEmail:user.email??'',details:JSON.stringify({boxes:rows.length})});
 });
 return result!;
}
export const packageBoxesRouter=router({
 list:protectedProcedure.input(z.object({packageId:z.number().int().positive()})).query(async({ctx,input})=>{await assertCanReadPackageBoxes(ctx.user,input.packageId);return listPackageBoxes(input.packageId);}),
 summary:protectedProcedure.input(z.object({packageId:z.number().int().positive()})).query(async({ctx,input})=>{await assertCanReadPackageBoxes(ctx.user,input.packageId);return getPackageBoxesSummary(input.packageId);}),
 create:adminProcedure.input(z.object({packageId:z.number().int().positive(),...fields,boxNumber:fields.boxNumber.default(1),type:fields.type.default('general'),warehouseImages:z.array(z.string()).optional()})).mutation(async({ctx,input})=>{
  const id=await mutate(input.packageId,ctx.user,async tx=>{
    const {warehouseImages,...data}=input;
    const [row]=await tx.insert(packageBoxes).values({...data,cbm:measurements(data)}).returning({id:packageBoxes.id});
    if(warehouseImages?.length){const [pkg]=await tx.select().from(packages).where(eq(packages.id,input.packageId));await tx.update(packages).set({warehouseImages:[...(pkg.warehouseImages??[]),...warehouseImages]}).where(eq(packages.id,input.packageId));}
    return row.id;
  },'CREATE_PACKAGE_BOX');return {id};
 }),
 update:adminProcedure.input(z.object({id:z.number().int().positive(),packageId:z.number().int().positive(),...fields,boxNumber:fields.boxNumber.optional(),type:fields.type.optional()})).mutation(async({ctx,input})=>{
  await mutate(input.packageId,ctx.user,async tx=>{
    const [box]=await tx.select().from(packageBoxes).where(eq(packageBoxes.id,input.id)).for('update');assertBoxBelongsToPackage(box,input.packageId);
    const {id,packageId,...data}=input;await tx.update(packageBoxes).set({...data,cbm:measurements({...box,...data})}).where(and(eq(packageBoxes.id,id),eq(packageBoxes.packageId,packageId)));
  },'UPDATE_PACKAGE_BOX');return {success:true};
 }),
 delete:adminProcedure.input(z.object({id:z.number().int().positive(),packageId:z.number().int().positive()})).mutation(async({ctx,input})=>{
  await mutate(input.packageId,ctx.user,async tx=>{const [box]=await tx.select().from(packageBoxes).where(eq(packageBoxes.id,input.id)).for('update');assertBoxBelongsToPackage(box,input.packageId);await tx.delete(packageBoxes).where(and(eq(packageBoxes.id,input.id),eq(packageBoxes.packageId,input.packageId)));},'DELETE_PACKAGE_BOX');return {success:true};
 }),
});
