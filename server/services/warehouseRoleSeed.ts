import { TRPCError } from "@trpc/server";
import { eq, inArray, sql } from "drizzle-orm";
import { adminRoles, adminRoleAssignments, activityLogs, users } from "../../drizzle/schema";
import { getDb } from "../db";
import { ENV } from "../_core/env";

export const WAREHOUSE_ROLE_NAME = "倉庫員工";
export const WAREHOUSE_ROLE_PERMISSIONS = ["warehouse_scan", "warehouse_find"] as const;

/** This endpoint alone uses its own full-only guard; delegated users/roles cannot seed. */
async function requireSeedManager(tx: any, actorId: number) {
  const [actor] = await tx.select().from(users).where(eq(users.id, actorId)).for("update");
  if (!actor?.isActive) throw new TRPCError({ code: "FORBIDDEN", message: "只有啟用的完整系統管理員可建立倉庫員工角色" });
  // Lock role/assignment evidence until commit so concurrent revocation cannot race this write.
  const assignments = await tx.select({ roleId: adminRoleAssignments.roleId }).from(adminRoleAssignments)
    .where(eq(adminRoleAssignments.userId, actorId)).for("share");
  const ids = assignments.map((row: { roleId: number }) => row.roleId);
  const roles = ids.length ? await tx.select().from(adminRoles).where(inArray(adminRoles.id, ids)).for("share") : [];
  const permissions: string[] = [...(actor.permissions ?? []), ...roles.filter((role: { isActive: boolean }) => role.isActive).flatMap((role: { permissions: string[] }) => role.permissions ?? [])];
  const full = actor.role === "admin" || permissions.includes("super_admin") || !!(actor.email && ENV.adminEmail && actor.email === ENV.adminEmail);
  if (!full) throw new TRPCError({ code: "FORBIDDEN", message: "只有完整系統管理員可建立倉庫員工角色；用戶或角色管理權限不足" });
  return actor;
}

function result(role: typeof adminRoles.$inferSelect, created: boolean) {
  return {
    success: true as const, roleId: role.id, created, reused: !created, isActive: role.isActive,
    message: created
      ? "已建立最小權限倉庫員工角色（到貨入庫、倉庫查件）；請另行指定倉庫範圍或新增倉庫員工"
      : `已沿用既有倉庫員工角色（#${role.id}${role.isActive ? "" : "，已停用"}）；所有權限、倉庫範圍及啟停設定均未變更`,
  };
}

/** No generic upsert: same-name roles are immutable here, including inactive roles. */
export async function seedWarehouseRole(actorId: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "角色資料暫時無法確認，請稍後重試" });
  try {
    return await db.transaction(async tx => {
      const actor = await requireSeedManager(tx, actorId);
      // Serialize all dedicated seeds, even clicks from different full administrators.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(781129)`);
      const [existing] = await tx.select().from(adminRoles).where(eq(adminRoles.name, WAREHOUSE_ROLE_NAME)).for("share");
      if (existing) return result(existing, false); // no UPDATE, INSERT, audit or timestamp churn
      const [created] = await tx.insert(adminRoles).values({
        name: WAREHOUSE_ROLE_NAME,
        description: "最小倉庫作業職務；請另行指定倉庫範圍，不包含全站包裹管理權限",
        permissions: [...WAREHOUSE_ROLE_PERMISSIONS], isActive: true, isSystem: false,
      }).onConflictDoNothing({ target: adminRoles.name }).returning();
      if (!created) {
        // A separate normal role-create path may win UNIQUE(name). Preserve it exactly too.
        const [winner] = await tx.select().from(adminRoles).where(eq(adminRoles.name, WAREHOUSE_ROLE_NAME)).for("share");
        if (!winner) throw new TRPCError({ code: "CONFLICT", message: "角色資料已變更，請重新載入角色列表確認" });
        return result(winner, false);
      }
      await tx.insert(activityLogs).values({
        action: "SEED_WAREHOUSE_ROLE", targetId: String(created.id), userId: actor.id, userEmail: actor.email ?? "",
        details: JSON.stringify({ roleName: created.name, permissions: created.permissions, created: true }),
      });
      return result(created, true);
    });
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    // Never expose SQL/connection details. Failure rolls back creation and audit together.
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "角色建立結果尚未確認，請重新載入角色列表後再試" });
  }
}
