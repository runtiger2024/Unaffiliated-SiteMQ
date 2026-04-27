import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { ENV } from "./env";
import { checkRateLimit, getClientIp } from "./rateLimiter";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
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

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user) {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    // Owner always has full access (check by email)
    if (ctx.user.email && ENV.adminEmail && ctx.user.email === ENV.adminEmail) {
      return next({ ctx: { ...ctx, user: ctx.user } });
    }

    // Allow access if user.role is 'admin'
    if (ctx.user.role === 'admin') {
      return next({ ctx: { ...ctx, user: ctx.user } });
    }

    // Check if user has admin role assignments (lazy import to avoid circular deps)
    const { getUserAdminRoles } = await import("../db");
    const roles = await getUserAdminRoles(ctx.user.id);
    if (roles.length > 0) {
      return next({ ctx: { ...ctx, user: ctx.user } });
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
    // Owner / full admin always pass
    if (ctx.user.email && ENV.adminEmail && ctx.user.email === ENV.adminEmail) {
      return next({ ctx: { ...ctx, user: ctx.user } });
    }
    if (ctx.user.role === 'admin') {
      return next({ ctx: { ...ctx, user: ctx.user } });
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
      return next({ ctx: { ...ctx, user: ctx.user } });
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
