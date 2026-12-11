import bcrypt from "bcryptjs";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getUserByLoginIdentifier, getUserByPasswordEmail, getUserPermissions } from "../db";
import { checkRateLimit, getClientIp } from "../_core/rateLimiter";
import { ALL_PERMISSIONS } from "../../shared/permissions";

export const managementPasswordInput = z.object({
  identifier: z.string().trim().min(1, "請輸入會員編號、帳號或 Email").max(320),
  password: z.string().min(1, "請輸入密碼").max(128),
  clientType: z.enum(["web", "app"]).default("web"),
  deviceName: z.string().max(128).optional(),
}).strict();

/** Read existing identity only. Login never creates, links or promotes a user. */
export async function authenticateManagementPassword(
  identifier: string,
  password: string,
  req: Parameters<typeof getClientIp>[0],
  requireManagement = true,
) {
  const ip = getClientIp(req);
  const normalized = identifier.trim().toLowerCase();
  // IP-wide budget prevents bypass by cycling through different accounts.
  const ipRate = checkRateLimit(`${requireManagement ? "managementPassword" : "memberPassword"}:ip:${ip}`, requireManagement ? 20 : 5, 60_000);
  const accountRate = checkRateLimit(`managementPassword:account:${ip}:${normalized}`, 5, 60_000);
  if (!ipRate.allowed || !accountRate.allowed) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "登入嘗試次數過多，請稍後再試" });
  }
  const denied = () => new TRPCError({ code: "UNAUTHORIZED", message: "帳號、密碼或管理權限無效，請聯絡系統管理員確認" });
  const user = !requireManagement && normalized.includes("@")
    ? await getUserByPasswordEmail(normalized)
    : await getUserByLoginIdentifier(identifier);
  if (!user?.isActive || !user.passwordHash) throw denied();
  if (!await bcrypt.compare(password, user.passwordHash)) throw denied();
  const permissions = await getUserPermissions(user.id);
  const hasManagementPermission = permissions.includes("super_admin") || ALL_PERMISSIONS.some(p => permissions.includes(p));
  // Ordinary members and scope-only assignments do not become administrators.
  if (requireManagement && user.role !== "admin" && !hasManagementPermission) throw denied();
  return { user, permissions };
}

/** Fixed local routes only: never use client-provided redirects. */
export function managementLanding(role: string, permissions: string[]) {
  if (permissions.includes("super_admin") || permissions.includes("dashboard")) return "/admin";
  if (permissions.includes("warehouse_scan")) return "/admin/warehouse-scan";
  if (permissions.includes("warehouse_find")) return "/admin/warehouse-find";
  if (permissions.includes("shipments")) return "/admin/warehouse-operations";
  if (permissions.includes("packages")) return "/admin/packages";
  const routes: Array<[string, string]> = [["users", "/admin/users"], ["warehouses", "/admin/warehouses"], ["roles", "/admin/roles"], ["wallet", "/admin/wallet"]];
  return routes.find(([permission]) => permissions.includes(permission))?.[1] ?? "/admin";
}
