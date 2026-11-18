import { and, asc, eq } from 'drizzle-orm';
import { TRPCError } from '@trpc/server';
import { users, adminRoles, adminRoleAssignments, warehouses } from '../../drizzle/schema';
import { ALL_PERMISSIONS, PERMISSION_LABELS } from '../../shared/permissions';
import { matrixCell, permissionMatrixActions } from '../../shared/adminPermissionMatrix';
import { getDb, getUserPermissions } from '../db';
import { ENV } from '../_core/env';
export async function persistentActor(tx:any,id:number,lock=false) {
 let q=tx.select().from(users).where(eq(users.id,id));
 const [user]=await (lock?q.for('update'):q);
 if(!user?.isActive)throw new TRPCError({code:'FORBIDDEN',message:'帳號不可作業'});
 const roles=await tx.select({permissions:adminRoles.permissions}).from(adminRoleAssignments).innerJoin(adminRoles,and(eq(adminRoles.id,adminRoleAssignments.roleId),eq(adminRoles.isActive,true))).where(eq(adminRoleAssignments.userId,id));
 const permissions:string[]=Array.from(new Set<string>([...(user.permissions??[]),...roles.flatMap((r:any)=>r.permissions??[])]));
 return {user,permissions,full:user.role==='admin'||permissions.includes('super_admin')||!!(user.email&&ENV.adminEmail&&user.email===ENV.adminEmail)};
}
export async function requireFullActor(tx:any,id:number) {const a=await persistentActor(tx,id);if(!a.full)throw new TRPCError({code:'FORBIDDEN',message:'只有既有完整管理員可執行此操作'});return a;}
export async function requireWarehouseActor(tx:any,id:number) {const a=await persistentActor(tx,id);if(!a.full&&!a.permissions.includes('warehouses'))throw new TRPCError({code:'FORBIDDEN',message:'需要既有倉庫管理權限'});return a;}
export async function getPermissionMatrix(actorId:number) {
 const db=await getDb();if(!db)throw new TRPCError({code:'SERVICE_UNAVAILABLE',message:'暫時無法確認職務權限，請稍後重試'});
 const actor=await persistentActor(db,actorId);
 const [roles,warehouseRows,permissions]=await Promise.all([
 db.select({id:adminRoles.id,name:adminRoles.name,isActive:adminRoles.isActive,permissions:adminRoles.permissions}).from(adminRoles).orderBy(asc(adminRoles.id)),
 db.select({id:warehouses.id,code:warehouses.code,name:warehouses.name,isActive:warehouses.isActive}).from(warehouses).orderBy(asc(warehouses.id)),getUserPermissions(actorId)]);
 return {roles:roles.map(r=>({...r,cells:Object.fromEntries(permissionMatrixActions.map(a=>[a.id,matrixCell(r.permissions,r.isActive,a)]))})),warehouses:warehouseRows,modules:ALL_PERMISSIONS.map(code=>({code,label:PERMISSION_LABELS[code]})),actions:permissionMatrixActions,currentUser:{permissions:Array.from(new Set(permissions)),legacyAdmin:actor.user.role==='admin',cells:Object.fromEntries(permissionMatrixActions.map(a=>[a.id,matrixCell(permissions,true,a,actor.user.role==='admin')]))},readOnly:true as const};
}
