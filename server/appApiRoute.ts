import { Router } from "express";
import { sdk } from "./_core/sdk";
import { verifyAppAccessToken } from "./_core/appJwt";
import { getOrCreateWallet, getUserByOpenId, listPackagesByUser, listShipmentsByUser, updateUserProfile } from "./db";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "./db";

const appApiRouter = Router();
const ok = (res: any, data: unknown, meta: Record<string, unknown> = {}) => res.json({ data, error: null, meta });
const fail = (res: any, status: number, code: string, message: string) => res.status(status).json({ data: null, error: { code, message }, meta: {} });

async function resolveUser(req: any) {
  try { return await sdk.authenticateRequest(req); } catch { /* Bearer fallback */ }
  const raw = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const claims = raw ? await verifyAppAccessToken(raw) : null;
  if (!claims) return null;
  const user = await getUserByOpenId(claims.openId);
  return user && user.id === claims.userId && user.isActive ? user : null;
}

appApiRouter.use("/api/v1", async (req, res, next) => {
  const user = await resolveUser(req);
  if (!user) return fail(res, 401, "UNAUTHORIZED", "需要有效的 Cookie session 或 Bearer token");
  (req as any).appUser = user;
  next();
});

appApiRouter.get("/api/v1/me", async (req, res) => {
  const u = (req as any).appUser;
  ok(res, { id: u.id, email: u.email, name: u.name, avatar: u.avatar, phone: u.phone, level: u.level, role: u.role });
});
appApiRouter.patch("/api/v1/me", async (req, res) => {
  const allowed = ["name", "phone", "defaultAddress", "defaultTaxId", "defaultInvoiceTitle"] as const;
  const update: Record<string, string> = {};
  for (const key of allowed) {
    const value = req.body?.[key];
    if (value !== undefined) {
      const max = key === "defaultAddress" ? 500 : key === "defaultInvoiceTitle" ? 128 : 128;
      if (typeof value !== "string" || value.length > max) return fail(res, 400, "BAD_REQUEST", `欄位 ${key} 格式無效`);
      update[key] = value.trim();
    }
  }
  if (!Object.keys(update).length) return fail(res, 400, "BAD_REQUEST", "沒有可更新的欄位");
  await updateUserProfile((req as any).appUser.id, update);
  ok(res, { success: true });
});
appApiRouter.get("/api/v1/packages", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const rows = await listPackagesByUser((req as any).appUser.id, { page, limit, status: typeof req.query.status === "string" ? req.query.status : undefined });
  ok(res, rows, { page, limit });
});
appApiRouter.get("/api/v1/shipments", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const rows = await listShipmentsByUser((req as any).appUser.id, { page, limit, status: typeof req.query.status === "string" ? req.query.status : undefined });
  ok(res, rows, { page, limit });
});
appApiRouter.get("/api/v1/wallet", async (req, res) => ok(res, await getOrCreateWallet((req as any).appUser.id)));
appApiRouter.get("/api/v1/notifications", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  ok(res, await listNotifications((req as any).appUser.id, { page, limit }), { page, limit });
});
appApiRouter.post("/api/v1/notifications/:id/read", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "BAD_REQUEST", "通知 ID 無效");
  await markNotificationRead(id, (req as any).appUser.id);
  ok(res, { success: true });
});
appApiRouter.post("/api/v1/notifications/read-all", async (req, res) => {
  await markAllNotificationsRead((req as any).appUser.id);
  ok(res, { success: true });
});

export { appApiRouter };
