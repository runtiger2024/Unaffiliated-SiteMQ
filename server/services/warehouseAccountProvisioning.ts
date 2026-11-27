import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, inArray, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getDb } from "../db";
import { users, warehouses, activityLogs } from "../../drizzle/schema";
import { persistentActor } from "./adminPermissionMatrix";

export const warehouseAccountInput = z.object({
  existingUserId: z.number().int().positive().optional(),
  account: z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9_-]{2,63}$/, "帳號需為 3–64 位英數字、底線或連字號"),
  name: z.string().trim().min(1).max(50),
  password: z.string().min(12, "密碼至少 12 個字元").max(128),
  warehouseIds: z.array(z.number().int().positive()).min(1, "至少選擇一個倉庫").max(50),
}).strict();
export async function requireAccountManager(tx: any, actorId: number) {
  const actor = await persistentActor(tx, actorId, true);
  // A delegated users/roles permission is NOT permission to create administrators.
  if (!actor.full) throw new TRPCError({ code: "FORBIDDEN", message: "只有完整系統管理員可設定倉庫登入帳號" });
  return actor;
}
export async function provisionWarehouseAccount(actorId: number, raw: z.infer<typeof warehouseAccountInput>) {
  const input = warehouseAccountInput.parse(raw);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "帳號設定暫時無法確認" });
  return db.transaction(async tx => {
    const actor = await requireAccountManager(tx, actorId);
    // Serialize account aliases and member-number assignment for this authorized flow.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(781127)`);
    const ids = Array.from(new Set(input.warehouseIds));
    const scopeRows = await tx.select().from(warehouses).where(and(inArray(warehouses.id, ids), eq(warehouses.isActive, true)));
    if (scopeRows.length !== ids.length) throw new TRPCError({ code: "BAD_REQUEST", message: "指定倉庫不存在或已停用" });
    const collisions = await tx.select({ id: users.id }).from(users).where(sql`LOWER(${users.piggyId}) = ${input.account} OR LOWER(${users.memberNo}) = ${input.account} OR LOWER(${users.email}) = ${input.account} OR ${users.openId} = ${`warehouse:${input.account}`}`);
    if (collisions.some(row => row.id !== input.existingUserId)) throw new TRPCError({ code: "CONFLICT", message: "此帳號已被使用，請選擇既有會員或使用其他帳號" });
    // Global shipments includes payment review; warehouse operations uses its own scoped guard.
    const permissions = ["warehouse_scan", "warehouse_find", ...ids.map(id => `warehouse_scope:${id}`)];
    const passwordHash = await bcrypt.hash(input.password, 12);
    let row;
    if (input.existingUserId) {
      const [existing] = await tx.select().from(users).where(eq(users.id, input.existingUserId)).for("update");
      if (!existing?.isActive || existing.role === "admin" || existing.id === actorId) throw new TRPCError({ code: "BAD_REQUEST", message: "請選擇啟用的一般會員；不可覆寫完整管理員" });
      const prior = await persistentActor(tx, existing.id);
      if (prior.permissions.includes("super_admin")) throw new TRPCError({ code: "BAD_REQUEST", message: "不可覆寫完整管理員職務" });
      const combined = Array.from(new Set([...(existing.permissions ?? []).filter(p => p !== "warehouse_force_password_change"), ...permissions]));
      [row] = await tx.update(users).set({ piggyId: input.account, name: input.name, passwordHash, permissions: combined, passwordResetToken: null, passwordResetExpiry: null, updatedAt: new Date() }).where(eq(users.id, existing.id)).returning();
    } else {
      const [max] = await tx.select({ value: sql<number>`COALESCE(MAX(SUBSTRING(${users.memberNo} FROM 3)::bigint), 1079240) + 1` }).from(users).where(sql`${users.memberNo} ~ '^RP[0-9]+$'`);
      const memberNo = `RP${max.value}`;
      [row] = await tx.insert(users).values({ openId: `local:${crypto.randomUUID()}`, piggyId: input.account, name: input.name, passwordHash, permissions, role: "user", loginMethod: "password", memberNo, referralCode: memberNo, isActive: true }).returning();
    }
    if (!row) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "帳號設定結果尚未確認" });
    await tx.insert(activityLogs).values({ action: "PROVISION_WAREHOUSE_ACCOUNT", targetId: String(row.id), userId: actorId, userEmail: actor.user.email ?? "", details: JSON.stringify({ existingIdentity: !!input.existingUserId, warehouseIds: ids, permissions }) });
    // No password/hash/LINE data in response or audit. Identity is unchanged on reuse.
    return { success: true as const, id: row.id, account: row.piggyId, memberNo: row.memberNo, reusedIdentity: !!input.existingUserId };
  });
}
