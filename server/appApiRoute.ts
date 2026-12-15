import { serializeShipmentServiceItem, serializeShipmentServiceSelection } from './services/shipmentServiceSerializer';
import { Router, type Request } from "express";
import { TRPCError } from "@trpc/server";
import type { User } from "../drizzle/schema";
import { pointsPreviewSchema, pointsSaveSchema, pointsReadbackSchema } from "../shared/shipmentPoints";
import { inspectionSelectionSchema } from "../shared/warehouseOperations";
import { shipmentCompletionInputSchema } from "../shared/shipmentCompletion";
import { seaPackingReplayFields } from "../shared/seaExpressPacking";
import { sdk } from "./_core/sdk";
import { verifyAppAccessToken } from "./_core/appJwt";
import { createPackage, deleteUserById, getAdminUsersWithLine, getOrCreateWallet, getSettingByKey, getShipmentByAppRequestKey, getUserByOpenId, listInvoices, listPackagesByUser, listPayments, listShipmentsByUser, listTransactions } from "./db";
import { notificationsRouter } from "./routers/notifications";
import { onboardingRouter } from "./routers/onboarding";
import { operationResultsRouter } from "./routers/operationResults";
import { nanoid } from "nanoid";
import { sendLinePush } from "./linePush";
import { shipmentsRouter } from "./routers/shipments";
import { recipientsRouter } from "./routers/recipients";
import { walletRouter } from "./routers/wallet";
import { packagesRouter } from "./routers/packages";
import { createAppPaymentHandoff, type AppPaymentGateway } from "./services/appPaymentHandoff";
import { storagePut } from "./storage";
import { getClientFeatureFlags, getClientPaymentFeatureFlags } from "./services/clientFeatureFlags";
import { normalizeCompanyInvoiceDetails } from "./services/companyInvoice";
import { selectAppPackageUpdateInput } from "./services/appPackageUpdateInput";
import { publicInvoice } from "../shared/invoiceReview";
import { v402CentralProofBodySchema, submitV402CentralProof } from "./services/v402CentralProof";
import { trustedV414OperationRejection } from "./services/v414OperationRejection";
import { appProfileStore } from "./db";
import { effectiveInvoiceEmail, InvoiceEmailPersistenceError } from "./services/v414InvoiceEmail";
import { ZodError } from "zod";
import { registerAgentSubscriptionAppRoutes } from "./routers/agentSubscriptionsApp";
import { registerCompleteStageAppRoutes } from "./routers/completeStageApp";
import { appRouter } from "./routers";
import { publicRouter } from "./routers/public";
import { registerCashWalletAppRoutes } from "./routers/cashWalletApp";
import { registerShipmentCashierAppRoutes } from "./routers/shipmentCashierApp";
import { registerShipmentCouponInventoryAppRoutes } from "./routers/shipmentCouponInventoryApp";
import { registerSeaExpressInvoiceAppRoutes } from "./routers/seaExpressInvoiceApp";
import { assertNativeTransferEnabled } from "./services/shipmentCashier";
import { registerShipmentCancellationAppRoutes } from "./routers/shipmentCancellationApp";

const appApiRouter = Router();
const ok = (res: any, data: unknown, meta: Record<string, unknown> = {}) => res.json({ data, error: null, meta });
const fail = (res: any, status: number, code: string, message: string) => res.status(status).json({ data: null, error: { code, message }, meta: {} });
function callerError(res: any, error: unknown, fallback: string) {
  const operationRejection = trustedV414OperationRejection(error);
  if (operationRejection && error instanceof TRPCError) {
    return res.status(412).json({ data: null, error: { code: error.code, message: error.message, operationRejection }, meta: {} });
  }
  if (error instanceof TRPCError) {
    const statuses: Partial<Record<TRPCError['code'], number>> = { BAD_REQUEST: 400, UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, PRECONDITION_FAILED: 412, PRECONDITION_REQUIRED: 428, TOO_MANY_REQUESTS: 429, SERVICE_UNAVAILABLE: 503 };
    const status = statuses[error.code];
    if (status) return fail(res, status, error.code, error.message);
  }
  return fail(res, 500, "INTERNAL_SERVER_ERROR", fallback);
}
const appDiagnosticStages = new Set([
  "email_setup_profile",
  "home_me",
  "home_client_features",
  "home_packages",
  "home_shipments",
  "home_notifications",
  "home_wallet",
  "home_calculator_config",
]);
const appDiagnosticErrorKinds = new Set(["api", "network", "unknown"]);

// This endpoint intentionally accepts only a fixed stage, endpoint alias and
// numeric status. It records no bearer token, name, email, LINE ID, IP-derived
// identifier, request body or server error text, so production logs can expose
// the failed branch without turning authentication debugging into data logging.
appApiRouter.post("/api/app-diagnostics", (req, res) => {
  const stage = typeof req.body?.stage === "string" ? req.body.stage : "";
  const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : "";
  const errorKind = typeof req.body?.errorKind === "string" ? req.body.errorKind : "";
  const status = Number(req.body?.status ?? 0);
  if (!appDiagnosticStages.has(stage) || !/^[a-z_]{2,48}$/.test(endpoint) || !appDiagnosticErrorKinds.has(errorKind) || !Number.isInteger(status) || status < 0 || status > 599) {
    return res.status(204).end();
  }
  console.warn("[app-diagnostic]", { stage, endpoint, errorKind, status });
  return res.status(204).end();
});

function paymentHandoff(userId: number, gateway: AppPaymentGateway, result: { actionUrl?: unknown; gatewayUrl?: unknown; params?: unknown }) {
  const actionUrl = typeof result.actionUrl === "string" ? result.actionUrl : result.gatewayUrl;
  if (typeof actionUrl !== "string" || !result.params || typeof result.params !== "object" || Array.isArray(result.params)) return null;
  const fields = Object.fromEntries(Object.entries(result.params as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const token = createAppPaymentHandoff({ userId, gateway, actionUrl, fields });
  return { gateway, url: `/api/app-payment-handoff/${encodeURIComponent(token)}` };
}

async function resolveUser(req: any) {
  const raw = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (raw) {
    // Native clients always send an App JWT. Resolve it before attempting the
    // web-session SDK so a valid Bearer identity cannot be shadowed by an
    // unrelated or absent browser-cookie context after email setup.
    const claims = await verifyAppAccessToken(raw);
    if (!claims) return null;
    const user = await getUserByOpenId(claims.openId);
    return user && user.id === claims.userId && user.isActive ? user : null;
  }
  try {
    const user = await sdk.authenticateRequest(req);
    return user && user.isActive ? user : null;
  } catch { return null; }
}

// Public native credentials entry; same users identity and existing App refresh family.
appApiRouter.post("/api/auth/native/login", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, private");
  try {
    const caller = publicRouter.createCaller({ user: null, req, res });
    return ok(res, await caller.memberPasswordLogin(req.body));
  } catch (error) { return callerError(res, error, "登入結果暫時無法確認，請勿重複送出"); }
});

appApiRouter.use("/api/v1", async (req, res, next) => {
  const user = await resolveUser(req);
  if (!user) return fail(res, 401, "UNAUTHORIZED", "需要有效的 Cookie session 或 Bearer token");
  (req as any).appUser = user;
  next();
});

// Registered after the existing authenticated /api/v1 guard; no new auth or payment.
registerAgentSubscriptionAppRoutes(appApiRouter, { ok, callerError }, context => appRouter.createCaller(context).agentSubscriptions);
registerCompleteStageAppRoutes(appApiRouter, { ok, callerError });
registerCashWalletAppRoutes(appApiRouter, { ok, callerError });
registerShipmentCashierAppRoutes(appApiRouter, { ok, callerError });
registerShipmentCouponInventoryAppRoutes(appApiRouter, { ok, callerError });
registerSeaExpressInvoiceAppRoutes(appApiRouter, { ok, callerError });
registerShipmentCancellationAppRoutes(appApiRouter, { ok, callerError });

appApiRouter.get("/api/v1/me", async (req, res) => {
  const u = (req as any).appUser;
  try {
    ok(res, { id: u.id, email: u.email, emailVerified: u.emailVerified, invoiceEmail: u.invoiceEmail, effectiveInvoiceEmail: effectiveInvoiceEmail(u), loginMethod: u.loginMethod, name: u.name, memberNo: u.memberNo, avatar: u.avatar, phone: u.phone, level: u.level, role: u.role, defaultAddress: u.defaultAddress, defaultTaxId: u.defaultTaxId, defaultInvoiceTitle: u.defaultInvoiceTitle, notificationPrefs: u.notificationPrefs });
  } catch { return fail(res, 503, "SERVICE_UNAVAILABLE", "發票寄送 Email 暫時無法讀取"); }
});
appApiRouter.patch("/api/v1/me", async (req, res) => {
  try {
    const result = await appProfileStore.update((req as any).appUser.id, req.body);
    return ok(res, result);
  } catch (error) {
    if (error instanceof ZodError) return fail(res, 400, "BAD_REQUEST", error.issues[0]?.message ?? "填寫資料無效");
    if (error instanceof InvoiceEmailPersistenceError) return fail(res, 503, "SERVICE_UNAVAILABLE", error.message);
    return callerError(res, error, "資料儲存結果尚未確認，請保留輸入並重新讀取確認");
  }
});
appApiRouter.delete("/api/v1/me", async (req, res) => {
  // Apple permits an accidental-deletion confirmation, but the action must be
  // completable in-app without email, customer service, password or a second account.
  if (req.body?.confirmed !== true) return fail(res, 400, "CONFIRMATION_REQUIRED", "請先確認要永久刪除帳戶");
  const user = (req as any).appUser;
  if (user.role === "admin" || user.openId.startsWith("warehouse:")) {
    return fail(res, 403, "FORBIDDEN", "管理與倉庫帳號不可透過會員 App 刪除");
  }
  try {
    await deleteUserById(user.id);
    return ok(res, { success: true, deleted: true });
  } catch (error) {
    console.error("[App account deletion] failed", { userId: user.id, error: error instanceof Error ? error.name : "unknown" });
    return fail(res, 500, "ACCOUNT_DELETION_FAILED", "帳戶刪除暫時失敗，請稍後再試");
  }
});
appApiRouter.get("/api/v1/packages", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const noShipment = req.query.noShipment;
  if (noShipment !== undefined && noShipment !== "true" && noShipment !== "false") {
    return fail(res, 400, "BAD_REQUEST", "noShipment 須為 true 或 false");
  }
  try {
    const caller = packagesRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    const rows = await caller.list({ page, limit, status: typeof req.query.status === "string" ? req.query.status : undefined,
      quickFilter: req.query.quickFilter as "pending_info" | "ready_to_ship" | undefined,
      search: req.query.search as string | undefined, dateFrom: req.query.dateFrom as string | undefined, dateTo: req.query.dateTo as string | undefined,
      noShipment: noShipment === undefined ? undefined : noShipment === "true" });
    ok(res, rows, { page, limit });
  } catch (error) {
    if (error instanceof TRPCError && error.code === "BAD_REQUEST") return fail(res, 400, "BAD_REQUEST", "包裹篩選條件無效");
    return callerError(res, error, "包裹暫時無法讀取，請稍後重試");
  }
});
appApiRouter.get("/api/v1/packages/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "BAD_REQUEST", "包裹資料無效");
  try {
    const caller = packagesRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.getById({ id }));
  } catch (error: any) {
    const message = error?.message || "無法載入包裹詳情";
    return fail(res, /不存在/.test(message) ? 404 : 400, /不存在/.test(message) ? "NOT_FOUND" : "BAD_REQUEST", message);
  }
});
appApiRouter.post("/api/v1/packages", async (req, res) => {
  const input = req.body ?? {};
  const productName = typeof input.productName === "string" ? input.productName.trim() : "";
  const trackingNumber = typeof input.trackingNumber === "string" ? input.trackingNumber.trim() : "";
  const quantity = Number(input.quantity ?? 1);
  if (productName.length > 256 || trackingNumber.length > 128 || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) return fail(res, 400, "BAD_REQUEST", "預報包裹資料無效");
  try {
    const caller = packagesRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    const result = await caller.create({
      operationKey: input.operationKey,
      trackingNumber,
      productName,
      quantity,
      remark: typeof input.remark === "string" ? input.remark.slice(0, 500) : undefined,
      warehouseId: input.warehouseId,
      productUrl: typeof input.productUrl === "string" ? input.productUrl.slice(0, 512) : undefined,
      productImages: Array.isArray(input.productImages) ? input.productImages : [],
      modelNumber: input.modelNumber,
      spec: input.spec,
    });
    ok(res, result);
  } catch (error: any) {
    return callerError(res, error, "預報結果暫時無法確認，請先查看送出結果");
  }
});
appApiRouter.post("/api/v1/packages/batch", async (req, res) => {
  try {
    const caller = packagesRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.batchCreate(req.body ?? {}));
  } catch (error: any) {
    return callerError(res, error, "批量預報結果暫時無法確認，請先查看送出結果");
  }
});
appApiRouter.patch("/api/v1/packages/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "BAD_REQUEST", "包裹資料無效");
  try {
    const caller = packagesRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    const update = selectAppPackageUpdateInput(req.body);
    ok(res, await caller.update({ id, ...update }));
  } catch (error: any) {
    return callerError(res, error, "資料更新結果暫時無法確認，請先查看送出結果");
  }
});
appApiRouter.delete("/api/v1/packages/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "BAD_REQUEST", "包裹資料無效");
  try {
    const caller = packagesRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.delete({ id }));
  } catch (error: any) {
    return fail(res, 400, "BAD_REQUEST", error?.message || "刪除預報包裹失敗");
  }
});
appApiRouter.get("/api/v1/shipments", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  try {
    const caller = shipmentsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    const rows = await caller.list({ page, limit, status: typeof req.query.status === "string" ? req.query.status : undefined, sort: req.query.sort as "created_desc" | "created_asc" | "updated_desc" | "progress_asc" | undefined });
    ok(res, { ...rows, items: rows.data }, { page, limit });
  } catch (error) { return callerError(res, error, "集運單暫時無法讀取，請稍後重試"); }
});
appApiRouter.get("/api/v1/shipments/delivery-options", async (req, res) => {
  try {
    const caller = shipmentsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.deliveryOptions());
  } catch (error) { return callerError(res, error, "派送地區暫時無法讀取，請稍後重試"); }
});
appApiRouter.get("/api/v1/shipments/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "BAD_REQUEST", "集運單資料無效");
  try {
    const caller = shipmentsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.getById({ id }));
  } catch (error: any) {
    const message = error?.message || "無法載入集運單詳情";
    return fail(res, /不存在/.test(message) ? 404 : 400, /不存在/.test(message) ? "NOT_FOUND" : "BAD_REQUEST", message);
  }
});
// Protected by the existing /api/v1 authentication middleware. No client actor/time.
function completionError(res: import("express").Response, error: unknown) {
  if (error instanceof TRPCError && error.code !== "INTERNAL_SERVER_ERROR") {
    const status = error.code === "UNAUTHORIZED" ? 401 : error.code === "FORBIDDEN" ? 403 : error.code === "NOT_FOUND" ? 404 : error.code === "CONFLICT" ? 409 : 400;
    return fail(res, status, error.message || error.code, error.message);
  }
  return fail(res, 500, "COMPLETION_UNAVAILABLE", "確認收貨暫時無法驗證，請使用原請求重試");
}
appApiRouter.get("/api/v1/shipments/:id/completion", async (req, res) => {
  const shipmentId = Number(req.params.id);
  if (!Number.isSafeInteger(shipmentId) || shipmentId < 1) return fail(res, 400, "BAD_REQUEST", "集運單資料無效");
  try {
    const caller = shipmentsRouter.createCaller({ user: (req as unknown as Request & { appUser: User }).appUser, req, res });
    return ok(res, await caller.completionInfo({ shipmentId }));
  } catch (error: unknown) { return completionError(res, error); }
});
appApiRouter.post("/api/v1/shipments/:id/confirm-complete", async (req, res) => {
  const shipmentId = Number(req.params.id);
  const body = shipmentCompletionInputSchema.omit({ shipmentId: true }).safeParse(req.body);
  if (!Number.isSafeInteger(shipmentId) || shipmentId < 1 || !body.success) return fail(res, 400, "BAD_REQUEST", "確認收貨資料無效");
  try {
    const caller = shipmentsRouter.createCaller({ user: (req as unknown as Request & { appUser: User }).appUser, req, res });
    return ok(res, await caller.confirmComplete({ shipmentId, ...body.data }));
  } catch (error: unknown) { return completionError(res, error); }
});
appApiRouter.get("/api/v1/payment-info", async (_req, res) => {
  const setting = await getSettingByKey("bank_info");
  if (!setting?.value) return ok(res, null);
  try {
    const parsed = typeof setting.value === "string" ? JSON.parse(setting.value) : setting.value;
    const bankName = typeof parsed?.bankName === "string" ? parsed.bankName.slice(0, 128) : "";
    const branch = typeof parsed?.branch === "string" ? parsed.branch.slice(0, 128) : "";
    const account = typeof parsed?.account === "string" ? parsed.account.slice(0, 64) : "";
    const holder = typeof parsed?.holder === "string" ? parsed.holder.slice(0, 128) : "";
    ok(res, account ? { bankName, branch, account, holder } : null);
  } catch {
    ok(res, null);
  }
});
appApiRouter.get("/api/v1/payments", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const status = typeof req.query.status === "string" ? req.query.status.slice(0, 64) : undefined;
  const relatedType = typeof req.query.relatedType === "string" ? req.query.relatedType.slice(0, 64) : undefined;
  const rows = await listPayments({ page, limit, status, relatedType, userId: (req as any).appUser.id });
  ok(res, rows, { page, limit });
});
appApiRouter.get("/api/v1/invoices", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const status = typeof req.query.status === "string" ? req.query.status.slice(0, 64) : undefined;
  const search = typeof req.query.search === "string" ? req.query.search.slice(0, 128) : undefined;
  const rows = await listInvoices({ page, limit, status, search, userId: (req as any).appUser.id });
  ok(res, { ...rows, data: rows.data.map(publicInvoice) }, { page, limit });
});
appApiRouter.get("/api/v1/points", async (req,res) => {
  try { const caller=walletRouter.createCaller({user:(req as any).appUser,req,res} as any); return ok(res,await caller.points()); }
  catch(error) { return callerError(res,error,"積分暫時無法讀取"); }
});
appApiRouter.get("/api/v1/points/ledger", async (req,res) => {
  const page=Number(req.query.page ?? 1),limit=Number(req.query.limit ?? 20);
  if(!Number.isSafeInteger(page)||page<1||!Number.isSafeInteger(limit)||limit<1||limit>100)return fail(res,400,"BAD_REQUEST","積分紀錄分頁無效");
  try { const caller=walletRouter.createCaller({user:(req as any).appUser,req,res} as any); return ok(res,await caller.pointsLedger({page,limit})); }
  catch(error) { return callerError(res,error,"積分紀錄暫時無法讀取"); }
});
appApiRouter.post("/api/v1/shipments/:id/points/preview", async (req,res) => {
  const parsed=pointsPreviewSchema.safeParse({...(req.body ?? {}),shipmentId:Number(req.params.id)});
  if(!parsed.success)return fail(res,400,"BAD_REQUEST","積分預覽資料無效");
  try { const caller=shipmentsRouter.createCaller({user:(req as any).appUser,req,res} as any); return ok(res,await caller.pointsPreview(parsed.data)); }
  catch(error) { return callerError(res,error,"積分預覽暫時無法確認"); }
});
appApiRouter.post("/api/v1/shipments/:id/points", async (req,res) => {
  const parsed=pointsSaveSchema.safeParse({...(req.body ?? {}),shipmentId:Number(req.params.id),operationKey:req.headers["idempotency-key"]});
  if(!parsed.success)return fail(res,400,"BAD_REQUEST","積分保存資料無效");
  try { const caller=shipmentsRouter.createCaller({user:(req as any).appUser,req,res} as any); return ok(res,await caller.savePoints(parsed.data),{idempotencyKey:parsed.data.operationKey}); }
  catch(error) { return callerError(res,error,"送出結果尚未確認，請只查詢原操作結果"); }
});
appApiRouter.get("/api/v1/shipments/:id/points", async (req,res) => {
  const parsed=pointsReadbackSchema.safeParse({shipmentId:Number(req.params.id),key:req.query.key});
  if(!parsed.success)return fail(res,400,"BAD_REQUEST","積分原操作查詢資料無效");
  try { const caller=shipmentsRouter.createCaller({user:(req as any).appUser,req,res} as any); return ok(res,await caller.pointsReadback(parsed.data)); }
  catch(error) { return callerError(res,error,"原送出結果暫時無法確認"); }
});
appApiRouter.post("/api/v1/shipments/preview", async (req, res) => {
  const input = req.body ?? {};
  const inspection = inspectionSelectionSchema.optional().safeParse(input.inspectionSelection);
  if (!inspection.success) return fail(res, 400, "BAD_REQUEST", "開箱授權資料無效");
  const packageIds = Array.isArray(input.packageIds) ? Array.from(new Set<number>(input.packageIds as number[])) : [];
  const selectedServiceIds: string[] = Array.isArray(input.selectedServiceIds) ? Array.from(new Set((input.selectedServiceIds as unknown[]).filter((id): id is string => typeof id === "string" && /^[1-9]\d*$/.test(id)))) : [];
  const deliveryLocationRate = Number(input.deliveryLocationRate ?? 0);
  if (!packageIds.length || packageIds.length > 50 || packageIds.some((id) => !Number.isSafeInteger(id) || id < 1)) return fail(res, 400, "BAD_REQUEST", "包裹資料無效");
  if (selectedServiceIds.length > 50) return fail(res, 400, "BAD_REQUEST", "附加服務資料無效");
  if (!Number.isFinite(deliveryLocationRate) || deliveryLocationRate < 0) return fail(res, 400, "BAD_REQUEST", "偏遠地區費率無效");
  if (input.deliveryLocationName !== undefined && (typeof input.deliveryLocationName !== "string" || input.deliveryLocationName.trim().length > 64)) return fail(res, 400, "BAD_REQUEST", "偏遠地區名稱無效");
  try {
    const caller = shipmentsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    const preview = await caller.preview({ packageIds, warehouseId: input.warehouseId, deliveryLocationRate, deliveryLocationName: input.deliveryLocationName?.trim() || undefined, selectedServiceIds,
      shippingAddress: input.shippingAddress, expectedRemoteRevision: input.expectedRemoteRevision, remoteSelection: input.remoteSelection, inspectionSelection: inspection.data, expectedProtectionConfig: input.expectedProtectionConfig });
    ok(res, preview);
  } catch (error: any) {
    if (error instanceof TRPCError && error.code === "BAD_REQUEST" && error.cause) return fail(res, 400, "BAD_REQUEST", "費用預覽資料無效，請重新確認收件地址與派送地區");
    return callerError(res, error, "費用預覽暫時無法確認，請稍後重試");
  }
});
appApiRouter.get("/api/v1/service-items", async (req, res) => {
  try {
    const caller = shipmentsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    const rows = await caller.listServiceItems() as Array<{ id: number | string; name?: string; price?: string | number; description?: string | null; remark?: string | null; isActive?: boolean }>;
    ok(res, rows.filter((row) => row.isActive !== false).map(serializeShipmentServiceItem));
  } catch (error: any) {
    return fail(res, 400, "BAD_REQUEST", error?.message || "無法載入附加服務");
  }
});
appApiRouter.post("/api/v1/shipments", async (req, res) => {
  const user = (req as any).appUser;
  const input = req.body ?? {};
  const inspection = inspectionSelectionSchema.optional().safeParse(input.inspectionSelection);
  if (!inspection.success) return fail(res, 400, "BAD_REQUEST", "開箱授權資料無效");
  try {
    const deliveryEmail = effectiveInvoiceEmail(user);
    if ((user.loginMethod === "line" || user.loginMethod === "apple") && !deliveryEmail) return fail(res, 428, "INVOICE_EMAIL_REQUIRED", "請先填寫發票寄送 Email");
  } catch { return fail(res, 503, "SERVICE_UNAVAILABLE", "發票寄送 Email 暫時無法讀取，請稍後再試"); }
  const requestKey = typeof req.headers["idempotency-key"] === "string" ? req.headers["idempotency-key"].trim() : "";
  const packageIds = Array.isArray(input.packageIds) ? Array.from(new Set<number>(input.packageIds as number[])) : [];
  const additionalServices = serializeShipmentServiceSelection(input.additionalServices);
  const supportedPaymentMethods = ["TRANSFER", "WALLET", "ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS", "NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS", "SINOPAC_CREDIT", "SINOPAC_VACC"] as const;
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(requestKey)) return fail(res, 400, "BAD_REQUEST", "Idempotency-Key 格式無效");
  if (!input.disclaimerAgreed) return fail(res, 400, "BAD_REQUEST", "請同意免責聲明才能建立集運單");
  if (!packageIds.length || packageIds.length > 50 || packageIds.some((id) => !Number.isSafeInteger(id) || id < 1)) return fail(res, 400, "BAD_REQUEST", "包裹資料無效");
  if (Object.keys(additionalServices).length > 50) return fail(res, 400, "BAD_REQUEST", "附加服務資料無效");
  if (!supportedPaymentMethods.includes(input.paymentMethod)) return fail(res, 400, "BAD_REQUEST", "App v1 不支援此付款方式");
  const requiredText: Array<[string, number]> = [["recipientName", 128], ["phone", 32], ["shippingAddress", 500], ["idNumber", 32]];
  for (const [field, max] of requiredText) {
    if (typeof input[field] !== "string" || !input[field].trim() || input[field].trim().length > max) return fail(res, 400, "BAD_REQUEST", `欄位 ${field} 格式無效`);
  }
  const optionalText: Array<[string, number]> = [["taxId", 32], ["invoiceTitle", 128], ["note", 500], ["carrierType", 32], ["deliveryLocationName", 64]];
  for (const [field, max] of optionalText) {
    if (input[field] !== undefined && (typeof input[field] !== "string" || input[field].trim().length > max)) return fail(res, 400, "BAD_REQUEST", `欄位 ${field} 格式無效`);
  }
  let companyInvoice: { taxId: string; invoiceTitle: string };
  try {
    companyInvoice = normalizeCompanyInvoiceDetails({ taxId: input.taxId, invoiceTitle: input.invoiceTitle });
  } catch (error) {
    return fail(res, 400, "BAD_REQUEST", error instanceof Error ? error.message : "公司發票資料無效");
  }
  const usePoints = Number(input.usePoints ?? 0);
  const deliveryLocationRate = Number(input.deliveryLocationRate ?? 0);
  if (!Number.isFinite(usePoints) || usePoints < 0 || !Number.isFinite(deliveryLocationRate) || deliveryLocationRate < 0) return fail(res, 400, "BAD_REQUEST", "積分或偏遠地區費率無效");
  const paymentFeatures = await getClientPaymentFeatureFlags();
  const isEcpay = ["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes(input.paymentMethod);
  const isNewebpay = ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"].includes(input.paymentMethod);
  const isSinopac = ["SINOPAC_CREDIT", "SINOPAC_VACC"].includes(input.paymentMethod);
  if (input.paymentMethod === "WALLET" && !paymentFeatures.walletEnabled) {
    return fail(res, 403, "FEATURE_DISABLED", "錢包功能目前暫停使用，無法使用錢包餘額或積分折抵");
  }
  if ((isEcpay && !paymentFeatures.ecpayEnabled) || (isNewebpay && !paymentFeatures.newebpayEnabled) || (isSinopac && !paymentFeatures.sinopacEnabled)) {
    return fail(res, 403, "FEATURE_DISABLED", "線上信用卡與虛擬帳號付款功能目前尚未開放，請改用銀行轉帳");
  }
  try {
    const siteUrl = await getSettingByKey("site_url");
    const configuredOrigin = typeof siteUrl?.value === "string" ? siteUrl.value.trim().replace(/\/$/, "") : "";
    const origin = /^https:\/\/[a-z0-9.-]+(?:\:\d+)?$/i.test(configuredOrigin) ? configuredOrigin : `${req.protocol}://${req.get("host")}`;
    const caller = shipmentsRouter.createCaller({ user, req, res } as any);
    const created = await caller.create({
      recipientName: input.recipientName.trim(), phone: input.phone.trim(), shippingAddress: input.shippingAddress.trim(), idNumber: input.idNumber.trim(),
      taxId: companyInvoice.taxId || undefined, invoiceTitle: companyInvoice.invoiceTitle || undefined, note: input.note?.trim(), carrierType: input.carrierType?.trim(),
      deliveryLocationRate, deliveryLocationName: input.deliveryLocationName?.trim(), additionalServices, paymentMethod: input.paymentMethod, packageIds, warehouseId: input.warehouseId, usePoints,
      expectedRemoteRevision: input.expectedRemoteRevision, remoteSelection: input.remoteSelection, inspectionSelection: inspection.data, protectionSelectionId:input.protectionSelectionId, expectedProtectionConfig: input.expectedProtectionConfig,
      disclaimerAgreed: true, appRequestKey: requestKey, origin,
    });
    const appPaymentHandoff = created.ecpayResult ? paymentHandoff(user.id, "ecpay", created.ecpayResult) : created.newebpayResult ? paymentHandoff(user.id, "newebpay", created.newebpayResult) : null;
    ok(res, { ...created, appPaymentHandoff, replayed: "replayed" in created && created.replayed === true }, { idempotencyKey: requestKey });
  } catch (error: any) {
    if (error instanceof TRPCError && error.code === "BAD_REQUEST" && error.cause) return fail(res, 400, "BAD_REQUEST", "建立資料無效，請重新確認收件地址與派送地區");
    return callerError(res, error, "建立結果暫時無法確認，請先查看送出結果");
  }
});
appApiRouter.delete("/api/v1/shipments/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "BAD_REQUEST", "集運單資料無效");
  try {
    const caller = shipmentsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    await caller.cancel({ id, publicReasonCode: req.body?.publicReasonCode });
    ok(res, { success: true });
  } catch (error: any) {
    const message = error?.message || "取消集運單失敗";
    const status = /不存在/.test(message) ? 404 : 400;
    return fail(res, status, status === 404 ? "NOT_FOUND" : "BAD_REQUEST", message);
  }
});
appApiRouter.post("/api/v1/shipments/batch-cancel", async (req, res) => {
  const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
  if (!rawIds.length || rawIds.length > 50 || rawIds.some((id) => !Number.isSafeInteger(id) || (id as number) < 1)) {
    return fail(res, 400, "BAD_REQUEST", "批量取消的集運單資料無效");
  }
  const ids = Array.from(new Set(rawIds as number[]));
  try {
    const caller = shipmentsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.batchCancel({ ids, publicReasonCode: req.body?.publicReasonCode }));
  } catch (error: any) {
    return fail(res, 400, "BAD_REQUEST", error?.message || "批量取消集運單失敗");
  }
});
appApiRouter.post("/api/v1/shipments/:id/proof", async (req, res) => {
  const id = Number(req.params.id);
  const input = v402CentralProofBodySchema.safeParse(req.body);
  if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "BAD_REQUEST", "集運單資料無效");
  if (!input.success) return fail(res, 400, "BAD_REQUEST", "付款憑證資料不完整或檔案無效，請重新讀取本單後操作");
  try {
    const user = (req as any).appUser;
    await assertNativeTransferEnabled();
    const caller = shipmentsRouter.createCaller({ user, req, res } as any);
    ok(res, await submitV402CentralProof(id, user.id, input.data, proof => caller.submitProof(proof as Parameters<typeof caller.submitProof>[0])));
  } catch (error: any) {
    return callerError(res, error, "送出結果尚未確認，請先查詢原送出紀錄");
  }
});
appApiRouter.get("/api/v1/shipments/:id/proof/receipt", async (req, res) => {
  try {
    const caller = shipmentsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.proofReceipt({ id: Number(req.params.id), key: req.query.key as string }));
  } catch (error) { return callerError(res, error, "送出結果暫時無法確認，請稍後重試"); }
});
appApiRouter.get("/api/v1/shipments/:id/payment-progress", async (req, res) => {
  try {
    const caller = shipmentsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.paymentProgress({ id: Number(req.params.id) }));
  } catch (error) { return callerError(res, error, "核款進度暫時無法讀取，請稍後重試"); }
});
appApiRouter.post("/api/v1/shipments/:id/payment-retry", async (req, res) => {
  const id = Number(req.params.id);
  const gateway = req.body?.gateway;
  if (!Number.isSafeInteger(id) || id < 1 || !["ecpay", "newebpay"].includes(gateway)) return fail(res, 400, "BAD_REQUEST", "重新付款資料無效");
  try {
    const siteUrl = await getSettingByKey("site_url");
    const configuredOrigin = typeof siteUrl?.value === "string" ? siteUrl.value.trim().replace(/\/$/, "") : "";
    const origin = /^https:\/\/[a-z0-9.-]+(?:\:\d+)?$/i.test(configuredOrigin) ? configuredOrigin : `${req.protocol}://${req.get("host")}`;
    const caller = shipmentsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    const result = gateway === "ecpay" ? await caller.retryEcpayPayment({ shipmentId: id, origin }) : await caller.retryNewebpayPayment({ shipmentId: id, origin });
    const appPaymentHandoff = "ecpayResult" in result
      ? paymentHandoff((req as any).appUser.id, "ecpay", result.ecpayResult)
      : paymentHandoff((req as any).appUser.id, "newebpay", result.newebpayResult);
    if (!appPaymentHandoff) return fail(res, 400, "BAD_REQUEST", "付款表單產生失敗，請稍後再試");
    ok(res, { appPaymentHandoff });
  } catch (error: any) {
    return fail(res, 400, "BAD_REQUEST", error?.message || "重新付款失敗");
  }
});
appApiRouter.get("/api/v1/wallet", async (req, res) => {
  if (!(await getClientFeatureFlags()).walletEnabled) return fail(res, 403, "FEATURE_DISABLED", "錢包功能目前暫停使用，請稍後再試");
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const wallet = await getOrCreateWallet((req as any).appUser.id);
  const transactionPage = await listTransactions(wallet.id, { page, limit });
  ok(res, { ...wallet, transactions: transactionPage }, { page, limit });
});
appApiRouter.post("/api/v1/wallet/deposit", async (req, res) => {
  if (!(await getClientFeatureFlags()).walletEnabled) return fail(res, 403, "FEATURE_DISABLED", "錢包功能目前暫停使用，請稍後再試");
  try {
    const caller = walletRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    const created = await caller.deposit(req.body ?? {});
    ok(res, created);
  } catch (error: any) {
    return fail(res, 400, "BAD_REQUEST", error?.message || "儲值申請失敗");
  }
});
appApiRouter.get("/api/v1/recipients", async (req, res) => {
  try {
    const caller = recipientsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.list());
  } catch (error: any) {
    return fail(res, 400, "BAD_REQUEST", error?.message || "無法載入常用收件人");
  }
});
appApiRouter.post("/api/v1/recipients", async (req, res) => {
  try {
    const caller = recipientsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.create(req.body ?? {}));
  } catch (error: any) {
    return fail(res, 400, "BAD_REQUEST", error?.message || "建立常用收件人失敗");
  }
});
appApiRouter.patch("/api/v1/recipients/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "BAD_REQUEST", "收件人資料無效");
  try {
    const caller = recipientsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.update({ ...(req.body ?? {}), id }));
  } catch (error: any) {
    return fail(res, 400, "BAD_REQUEST", error?.message || "更新常用收件人失敗");
  }
});
appApiRouter.delete("/api/v1/recipients/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "BAD_REQUEST", "收件人資料無效");
  try {
    const caller = recipientsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.delete({ id }));
  } catch (error: any) {
    return fail(res, 400, "BAD_REQUEST", error?.message || "刪除常用收件人失敗");
  }
});
appApiRouter.get("/api/v1/notifications", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  try {
    const caller = notificationsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.list({ page, limit, readState: req.query.readState as 'all' | 'unread' | 'read' | undefined, cursor: req.query.cursor as string | undefined, scope: req.query.scope as string | undefined }), { page, limit });
  } catch (error) { return callerError(res, error, "通知暫時無法讀取，請稍後重試"); }
});
appApiRouter.post("/api/v1/notifications/:id/read", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "BAD_REQUEST", "通知 ID 無效");
  try {
    const caller = notificationsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.markRead({ id }));
  } catch (error) { return callerError(res, error, "通知暫時無法更新，請稍後重試"); }
});
appApiRouter.post("/api/v1/notifications/read-all", async (req, res) => {
  try {
    const caller = notificationsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.markAllRead());
  } catch (error) { return callerError(res, error, "通知暫時無法更新，請稍後重試"); }
});

appApiRouter.get("/api/v1/notifications/channels", async (req, res) => {
  try {
    const caller = notificationsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.channels());
  } catch (error) { return callerError(res, error, "提醒設定暫時無法讀取，請稍後重試"); }
});
appApiRouter.patch("/api/v1/notifications/channels", async (req, res) => {
  try {
    const caller = notificationsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.updateChannels(req.body ?? {}));
  } catch (error) { return callerError(res, error, "提醒設定暫時無法儲存，請稍後重試"); }
});
appApiRouter.post("/api/v1/notifications/:id/hide", async (req, res) => {
  try {
    const caller = notificationsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.hide({ id: Number(req.params.id), operationId: req.body?.operationId, expectedVisibilityRevision: req.body?.expectedVisibilityRevision }));
  } catch (error) { return callerError(res, error, "通知刪除結果暫時無法確認，請重新查看通知列表"); }
});
appApiRouter.post("/api/v1/notifications/:id/restore", async (req, res) => {
  try {
    const caller = notificationsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.restore({ id: Number(req.params.id), operationId: req.body?.operationId, hiddenRevision: req.body?.hiddenRevision }));
  } catch (error) { return callerError(res, error, "撤銷結果暫時無法確認，請重新查看通知列表"); }
});
appApiRouter.get("/api/v1/notifications/:id/visibility", async (req, res) => {
  try {
    const caller = notificationsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.visibilityStatus({ id: Number(req.params.id), operationId: req.query.operationId as string }));
  } catch (error) { return callerError(res, error, "通知狀態暫時無法確認，請重新查看通知列表"); }
});
appApiRouter.get("/api/v1/onboarding", async (req, res) => {
  try {
    const caller = onboardingRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.get());
  } catch (error) { return callerError(res, error, "教學進度暫時無法讀取，請稍後重試"); }
});
appApiRouter.patch("/api/v1/onboarding", async (req, res) => {
  try {
    const caller = onboardingRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.update(req.body ?? {}));
  } catch (error) { return callerError(res, error, "教學進度暫時無法儲存，請稍後重試"); }
});
appApiRouter.get("/api/v1/operation-results", async (req, res) => {
  try {
    const caller = operationResultsRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.get({ kind: req.query.kind as 'package_create' | 'package_batch_create' | 'package_update' | 'package_claim_info' | 'mall_checkout' | 'shipment_create' | 'mall_cart_add' | 'mall_cart_update' | 'mall_cart_remove', key: req.query.key as string, packageId: req.query.packageId === undefined ? undefined : Number(req.query.packageId), subjectId: req.query.subjectId === undefined ? undefined : Number(req.query.subjectId) }));
  } catch (error) { return callerError(res, error, "送出結果暫時無法確認，請稍後重試"); }
});
appApiRouter.post("/api/v1/packages/:id/claim-info", async (req, res) => {
  try {
    const caller = packagesRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.submitClaimInfo({ ...(req.body ?? {}), packageId: Number(req.params.id) }));
  } catch (error) { return callerError(res, error, "補件結果暫時無法確認，請先查看送出結果"); }
});
appApiRouter.get("/api/v1/packages/:id/claim-info/receipt", async (req, res) => {
  try {
    const caller = packagesRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.claimInfoReceipt({ packageId: Number(req.params.id), requestId: req.query.requestId as string }));
  } catch (error) { return callerError(res, error, "補件結果暫時無法確認，請稍後重試"); }
});

appApiRouter.post("/api/v1/packages/:id/claim", async (req, res) => {
  try {
    const caller = packagesRouter.createCaller({ user: (req as any).appUser, req, res } as any);
    ok(res, await caller.claim({ packageId: Number(req.params.id), requestId: req.body?.requestId, expectedRevision: req.body?.expectedRevision }));
  } catch (error) { return callerError(res, error, "認領結果暫時無法確認，請先重新查看包裹"); }
});

export { appApiRouter };
