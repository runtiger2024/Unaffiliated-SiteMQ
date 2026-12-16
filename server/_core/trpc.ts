import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { ENV } from "./env";
import { checkRateLimit, getClientIp } from "./rateLimiter";
import { trustedV414OperationRejection } from '../services/v414OperationRejection';

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const operationRejection = trustedV414OperationRejection(error);
    return { ...shape, data: { ...shape.data, ...(operationRejection ? { operationRejection } : {}) } };
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

// 透過 admin_roles 指派職務的帳號，只能呼叫已授權模組的管理程序。
// 系統擁有者與既有 role=admin 保有完整存取，避免影響現有正式管理流程。
const ADMIN_PATH_PERMISSION: Array<[RegExp, string]> = [
  [/^admin\.(dashboard|badgeCounts)/, "dashboard"],
  [/^admin\.users\./, "users"],
  [/^admin\.packages\./, "packages"],
  [/^admin\.shipments\./, "shipments"],
  [/^admin\.transactions\./, "wallet"],
  [/^admin\.transfers\./, "transfers"],
  [/^admin\.reconciliation\.costs$/, "mall_costs"],
  [/^admin\.reconciliation\./, "transfers"],
  [/^admin\.warehouseExceptions\./, "warehouses"],
  [/^admin\.invoiceReview\./, "invoices"],
  [/^calculator\.updateRemoteAreaConfig$/, "settings"],
  [/^admin\.invoices\./, "invoices"],
  [/^admin\.settings\./, "settings"],
  [/^admin\.uiText\./, "settings"],
  [/^admin\.news\./, "news"],
  [/^admin\.faqs\./, "faq"],
  [/^admin\.serviceItems\./, "service_items"],
  [/^admin\.activityLogs\./, "logs"],
  [/^admin\.lineBroadcast\./, "line_broadcast"],
  [/^adminRoles\./, "roles"],
  [/^mallAdmin\.(cost|saveCost)$/, "mall_costs"],
  [/^mallAdmin\.issueInvoice$/, "invoices"],
  [/^mallAdmin\.(products|saveProduct|setProductActive|settings|saveSettings|promotions|savePromotion|previewBulk|bulkUpdate)$/, "mall_products"],
  [/^mallAdmin\./, "mall_orders"],
  [/^warehouses\.(adminList|save|setActive|setDefault|assignLegacyPackage|importLegacy)$/, "warehouses"],
];

function requiredAdminPermission(path: string | undefined) {
  return ADMIN_PATH_PERMISSION.find(([pattern]) => pattern.test(path ?? ""))?.[1];
}

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user) {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    // Session claims never grant management rights. Re-read the persisted active actor
    // before the legacy full-admin/owner bypass or delegated module rules.
    const { getDb } = await import("../db");
    const { persistentActor } = await import("../services/adminPermissionMatrix");
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "暫時無法確認管理權限" });
    const actor = await persistentActor(db, ctx.user.id);
    const currentUser = actor.user;

    // Private costs never inherit generic admin/owner bypass. Explicit mall_costs or super_admin only.
    if (requiredAdminPermission(opts.path) === "mall_costs") {
      const { getUserPermissions } = await import("../db");
      const permissions = await getUserPermissions(ctx.user.id);
      if (!permissions.includes("super_admin") && !permissions.includes("mall_costs")) throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
      return next({ ctx: { ...ctx, user: currentUser } });
    }
    // Owner always has full access (check by email)
    if (currentUser.email && ENV.adminEmail && currentUser.email === ENV.adminEmail) {
      return next({ ctx: { ...ctx, user: currentUser } });
    }

    // Existing full-admin authority comes from the persisted user, never a captured session.
    if (currentUser.role === 'admin') {
      return next({ ctx: { ...ctx, user: currentUser } });
    }

    // 職務帳號僅能進入其角色包含的模組；未知管理程序預設拒絕。
    const { getUserPermissions } = await import("../db");
    const permissions = await getUserPermissions(ctx.user.id);
    const required = requiredAdminPermission((opts as any).path);
    if (permissions.includes("super_admin") || (required && permissions.includes(required))) {
      return next({ ctx: { ...ctx, user: currentUser } });
    }

    throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
  }),
);

/**
 * Warehouse Find Procedure — requires warehouse_find (or warehouse_scan / admin) permission.
 * Allows warehouse staff to look up packages by tracking number and view photos.
 */
export const warehouseFindProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;
    if (!ctx.user) {
      throw new TRPCError({ code: 'UNAUTHORIZED', message: UNAUTHED_ERR_MSG });
    }
    // Re-read active persisted identity before full-admin/owner bypass. Transaction-time
    // warehouse scope and intake guards remain unchanged in the original services.
    const { getDb } = await import('../db');
    const { persistentActor } = await import('../services/adminPermissionMatrix');
    const db = await getDb();
    if (!db) throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: '暫時無法確認倉庫權限' });
    const actor = await persistentActor(db, ctx.user.id);
    const currentUser = actor.user;
    if (currentUser.email && ENV.adminEmail && currentUser.email === ENV.adminEmail) {
      return next({ ctx: { ...ctx, user: currentUser } });
    }
    if (currentUser.role === 'admin') {
      return next({ ctx: { ...ctx, user: currentUser } });
    }
    // Check role-based permissions (lazy import to avoid circular deps)
    const { getUserPermissions } = await import('../db');
    const perms = await getUserPermissions(ctx.user.id);
    if (
      perms &&
      (perms.includes('super_admin') ||
        perms.includes('warehouse_find') ||
        perms.includes('warehouse_scan') ||
        perms.includes('packages'))
    ) {
      return next({ ctx: { ...ctx, user: currentUser } });
    }
    throw new TRPCError({ code: 'FORBIDDEN', message: NOT_ADMIN_ERR_MSG });
  }),
);

/**
 * Create a rate-limited public procedure.
 * @param maxRequests - Max requests per window (default: 5)
 * @param windowMs - Window duration in ms (default: 60_000 = 1 minute)
 * @param procedureName - Used as part of the rate limit key for isolation
 */
export function createRateLimitedProcedure(
  procedureName: string,
  maxRequests = 5,
  windowMs = 60_000
) {
  return t.procedure.use(
    t.middleware(async opts => {
      const { ctx, next } = opts;
      const ip = getClientIp(ctx.req as any);
      const key = `rl:${procedureName}:${ip}`;
      const result = checkRateLimit(key, maxRequests, windowMs);

      if (!result.allowed) {
        const retryAfterSec = Math.ceil((result.resetAt - Date.now()) / 1000);
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: `請求過於頻繁，請 ${retryAfterSec} 秒後再試。`,
        });
      }

      return next({ ctx });
    })
  );
}

/**
 * Create a rate-limited protected procedure (requires auth + rate limit).
 */
export function createRateLimitedProtectedProcedure(
  procedureName: string,
  maxRequests = 5,
  windowMs = 60_000
) {
  return t.procedure.use(
    t.middleware(async opts => {
      const { ctx, next } = opts;

      // Auth check
      if (!ctx.user) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
      }

      // Rate limit by userId (more reliable than IP for authenticated users)
      const key = `rl:${procedureName}:user:${ctx.user.id}`;
      const result = checkRateLimit(key, maxRequests, windowMs);

      if (!result.allowed) {
        const retryAfterSec = Math.ceil((result.resetAt - Date.now()) / 1000);
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: `請求過於頻繁，請 ${retryAfterSec} 秒後再試。`,
        });
      }

      return next({ ctx: { ...ctx, user: ctx.user } });
    })
  );
}
