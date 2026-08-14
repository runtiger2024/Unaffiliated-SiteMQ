import { Router } from "express";
import { sdk } from "./_core/sdk";
import { verifyAppAccessToken } from "./_core/appJwt";
import { createPackage, getAdminUsersWithLine, getOrCreateWallet, getUserByOpenId, listPackagesByUser, listShipmentsByUser, listTransactions, updateUserProfile } from "./db";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "./db";
import { nanoid } from "nanoid";
import { sendLinePush } from "./linePush";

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
appApiRouter.post("/api/v1/packages", async (req, res) => {
  const input = req.body ?? {};
  const productName = typeof input.productName === "string" ? input.productName.trim() : "";
  const trackingNumber = typeof input.trackingNumber === "string" ? input.trackingNumber.trim() : "";
  const quantity = Number(input.quantity ?? 1);
  if (productName.length > 256 || trackingNumber.length > 128 || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) return fail(res, 400, "BAD_REQUEST", "預報包裹資料無效");
  const user = (req as any).appUser;
  const id = await createPackage({ trackingNumber: trackingNumber || `PRE-${nanoid(10)}`, productName: productName || "未命名商品", quantity, note: typeof input.remark === "string" ? input.remark.slice(0, 500) : undefined, productUrl: typeof input.productUrl === "string" ? input.productUrl.slice(0, 512) : undefined, userId: user.id, status: "PENDING" });
  try {
    const admins = await getAdminUsersWithLine();
    await Promise.all(admins.map((admin) => sendLinePush({ lineUserId: admin.lineUserId, userId: user.id, event: "package_pre_alert_admin", actionUrl: "/admin/packages", message: `📋 客戶預報包裹\n會員：${user.name ?? user.email ?? `ID:${user.id}`}\n商品：${productName || "未命名商品"}\n物流單號：${trackingNumber || "待補"}\n數量：${quantity}` })));
  } catch (error) { console.error("[app-api.packages.create] LINE push failed:", error); }
  ok(res, { id }, { idempotency: "client-generated tracking number recommended" });
});
appApiRouter.get("/api/v1/shipments", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const rows = await listShipmentsByUser((req as any).appUser.id, { page, limit, status: typeof req.query.status === "string" ? req.query.status : undefined });
  ok(res, rows, { page, limit });
});
appApiRouter.get("/api/v1/wallet", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const wallet = await getOrCreateWallet((req as any).appUser.id);
  const transactionPage = await listTransactions(wallet.id, { page, limit });
  ok(res, { ...wallet, transactions: transactionPage }, { page, limit });
});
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
