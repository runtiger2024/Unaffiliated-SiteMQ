import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, adminProcedure, protectedProcedure } from "../_core/trpc";
import {
  listAdminRoles, getAdminRoleById, upsertAdminRole, deleteAdminRole,
  assignAdminRole, removeAdminRole, getUserAdminRoles, getUserPermissions,
  listAdminRoleAssignments, createActivityLog, getDb,
} from "../db";
import { ALL_PERMISSIONS } from "../../shared/permissions";
import { asc, inArray } from "drizzle-orm";
import { warehouses } from "../../drizzle/schema";

// Canonical positive PostgreSQL integer IDs only; no wildcard, coercion or leading zeros.
function warehouseScopeId(permission: string): number | null {
  if (!/^warehouse_scope:[1-9][0-9]*$/.test(permission)) return null;
  const id = Number(permission.slice("warehouse_scope:".length));
  return Number.isSafeInteger(id) && id <= 2147483647 ? id : null;
}

async function scopeDatabase() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "倉庫範圍資料暫時無法讀取，請稍後重試" });
  return db;
}

import { getPermissionMatrix } from '../services/adminPermissionMatrix';
export const adminRolesRouter = router({
  permissionMatrix: adminProcedure.query(({ctx})=>getPermissionMatrix(ctx.user.id)),
  // List all roles
  list: adminProcedure.query(() => listAdminRoles(true)),

  // Role managers need scope choices, not warehouse-management access or private addresses.
  warehouseScopeOptions: adminProcedure.query(async () => {
    const db = await scopeDatabase();
    return db.select({ id: warehouses.id, code: warehouses.code, name: warehouses.name, isActive: warehouses.isActive })
      .from(warehouses).orderBy(asc(warehouses.code));
  }),

  // Get role by id
  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(({ input }) => getAdminRoleById(input.id)),

  // Create or update role
  upsert: adminProcedure
    .input(z.object({
      id: z.number().optional(),
      name: z.string().min(1).max(64),
      description: z.string().optional(),
      permissions: z.array(z.string()),
      isActive: z.boolean().default(true),
    }))
    .mutation(async ({ ctx, input }) => {
      // Validate permissions
      const invalidPerms = input.permissions.filter(p => !ALL_PERMISSIONS.some(code => code === p) && p !== "super_admin" && warehouseScopeId(p) === null);
      if (invalidPerms.length > 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Invalid permissions: ${invalidPerms.join(", ")}` });
      }
      const scopeIds = Array.from(new Set(input.permissions.map(warehouseScopeId).filter((id): id is number => id !== null)));
      if (scopeIds.length > 0) {
        const previous = input.id === undefined ? null : await getAdminRoleById(input.id);
        if (input.id !== undefined && !previous) throw new TRPCError({ code: "NOT_FOUND", message: "角色不存在" });
        const db = await scopeDatabase();
        const rows = await db.select({ id: warehouses.id, isActive: warehouses.isActive }).from(warehouses).where(inArray(warehouses.id, scopeIds));
        for (const warehouseId of scopeIds) {
          const warehouse = rows.find(row => row.id === warehouseId);
          if (!warehouse) throw new TRPCError({ code: "BAD_REQUEST", message: `指定倉庫不存在：${warehouseId}` });
          if (!warehouse.isActive && !previous?.permissions?.includes(`warehouse_scope:${warehouseId}`)) {
            throw new TRPCError({ code: "BAD_REQUEST", message: `倉庫已停用，不可新增作業範圍：${warehouseId}` });
          }
        }
      }
      const id = await upsertAdminRole(input);
      await createActivityLog({
        action: input.id ? "UPDATE_ADMIN_ROLE" : "CREATE_ADMIN_ROLE",
        targetId: String(id),
        details: JSON.stringify({ name: input.name, permissions: input.permissions }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { id };
    }),

  // Delete role
  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await deleteAdminRole(input.id);
      await createActivityLog({
        action: "DELETE_ADMIN_ROLE",
        targetId: String(input.id),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true };
    }),

  // Assign role to user
  assign: adminProcedure
    .input(z.object({ userId: z.number(), roleId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await assignAdminRole(input.userId, input.roleId, ctx.user.id);
      await createActivityLog({
        action: "ASSIGN_ADMIN_ROLE",
        targetId: String(input.userId),
        details: `roleId:${input.roleId}`,
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true };
    }),

  // Remove role from user
  remove: adminProcedure
    .input(z.object({ userId: z.number(), roleId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await removeAdminRole(input.userId, input.roleId);
      await createActivityLog({
        action: "REMOVE_ADMIN_ROLE",
        targetId: String(input.userId),
        details: `roleId:${input.roleId}`,
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true };
    }),

  // Get user's roles
  getUserRoles: adminProcedure
    .input(z.object({ userId: z.number() }))
    .query(({ input }) => getUserAdminRoles(input.userId)),

  // Get user's effective permissions
  getUserPermissions: adminProcedure
    .input(z.object({ userId: z.number() }))
    .query(({ input }) => getUserPermissions(input.userId)),

  // Get current user's permissions (for sidebar filtering)
  // Uses protectedProcedure (not adminProcedure) to avoid chicken-and-egg:
  // user needs permissions to access admin, but needs admin access to query permissions
  myPermissions: protectedProcedure.query(({ ctx }) => getUserPermissions(ctx.user.id)),

  // List role assignments
  assignments: adminProcedure
    .input(z.object({ roleId: z.number().optional() }).optional())
    .query(({ input }) => listAdminRoleAssignments(input?.roleId)),

  // Available permissions list
  availablePermissions: adminProcedure.query(() => {
    return ALL_PERMISSIONS.map(p => ({ code: p }));
  }),
});
