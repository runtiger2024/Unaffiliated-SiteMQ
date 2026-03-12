import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, adminProcedure, protectedProcedure } from "../_core/trpc";
import {
  listAdminRoles, getAdminRoleById, upsertAdminRole, deleteAdminRole,
  assignAdminRole, removeAdminRole, getUserAdminRoles, getUserPermissions,
  listAdminRoleAssignments, createActivityLog, updateUserProfile,
} from "../db";
import { ALL_PERMISSIONS } from "../../shared/permissions";

export const adminRolesRouter = router({
  // List all roles
  list: adminProcedure.query(() => listAdminRoles(true)),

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
      const invalidPerms = input.permissions.filter(p => !ALL_PERMISSIONS.includes(p as any) && p !== "super_admin");
      if (invalidPerms.length > 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Invalid permissions: ${invalidPerms.join(", ")}` });
      }
      const id = await upsertAdminRole(input as any);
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
