import { normalizePackageStatus, packageStatusFilterValues } from "../../shared/packageStatus";
/**
 * server/routers/warehouse.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * 倉庫端掃碼入庫路由
 *   scanLookup  — 根據物流單號查找包裹（含會員資訊），供確認畫面使用
 *   scanIn      — 執行入庫（更新狀態為 RECEIVED + LINE 通知 + 活動日誌）
 *   scanHistory — 查詢今日入庫紀錄（方便倉庫人員確認）
 */
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { adminProcedure, protectedProcedure, warehouseFindProcedure, router } from "../_core/trpc";
import { seedWarehouseRole } from "../services/warehouseRoleSeed";
import { sendLinePush, getSiteUrl } from "../linePush";
import {
  getPackageById,
  getUserById,
  listPackageBoxes,
  getAdminUsersWithLine,
  getUserPermissions,
  getSettingByKey,
} from "../db";
import { getDb } from "../db";
import { packages, users, activityLogs } from "../../drizzle/schema";
import { eq, and, desc, gte, asc, inArray } from "drizzle-orm";
import { logger } from "../utils/logger";
import { getBillingCategoryOptions, isConfiguredBillingCategory } from "../services/billingCategories";
import { createUnclaimedPackageAtWarehouse, getSelectableWarehouses, getWarehouseById, updatePackageAtWarehouse } from "../services/warehouses";
import { getActorSelectableWarehouses } from "../services/warehouseSelectableScope";
import { publicWarehouse, warehouseIdSchema } from "../../shared/warehouse";
import { assertClaimedIntakePackage, assertWarehouseIntakeActor, literalTrackingWhere, replaceWarehouseIntakeBoxes, singleTrackingCandidate, warehouseIntakeBoxesSchema, warehouseMemberKeywordSchema, warehouseMemberWhere, warehouseShelfLocationSchema, warehouseTrackingSchema } from "../services/warehouseIntake";
import { withTransaction } from "../db";
import { authorizeWarehouseCompletion, warehouseCompletionService, warehouseShelfSearchInput } from "../services/warehouseCompletion";

async function assertConfiguredBillingCategory(category: string) {
  const setting = await getSettingByKey("rates_config");
  if (!isConfiguredBillingCategory(setting?.value, category)) {
    const allowed = getBillingCategoryOptions(setting?.value).map((item) => item.name).join("、");
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `計價類別不存在或已停用，請重新載入正式費率設定後選擇。可用類別：${allowed || "尚未設定"}`,
    });
  }
}

// ─── 根據物流單號精確或模糊查找包裹（含會員資訊）───
async function findPackageByTrackingNo(trackingNo: string, warehouseId: number, db: any) {
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "倉庫資料暫時無法讀取，請稍後重試" });

  // 先精確查找
  const exact = await db
    .select({
      id: packages.id,
      warehouseId: packages.warehouseId,
      trackingNumber: packages.trackingNumber,
      productName: packages.productName,
      quantity: packages.quantity,
      status: packages.status,
      userId: packages.userId,
      shipmentId: packages.shipmentId,
      warehouseRemark: packages.warehouseRemark,
      shelfLocation: packages.shelfLocation,
      arrivedBoxesJson: packages.arrivedBoxesJson,
      createdAt: packages.createdAt,
      updatedAt: packages.updatedAt,
      userName: users.name,
      userEmail: users.email,
      userMemberNo: users.memberNo,
      userLineUserId: users.lineUserId,
      billingCategory: packages.billingCategory,
    })
    .from(packages)
    .leftJoin(users, eq(packages.userId, users.id))
    .where(and(eq(packages.warehouseId, warehouseId), eq(packages.trackingNumber, trackingNo.trim())))
    .limit(1);

  if (exact.length > 0) return exact[0];

  // 精確查找無結果時，模糊查找（條碼掃描可能有前綴/後綴空白）
  const fuzzy = await db
    .select({
      id: packages.id,
      warehouseId: packages.warehouseId,
      trackingNumber: packages.trackingNumber,
      productName: packages.productName,
      quantity: packages.quantity,
      status: packages.status,
      userId: packages.userId,
      shipmentId: packages.shipmentId,
      warehouseRemark: packages.warehouseRemark,
      shelfLocation: packages.shelfLocation,
      arrivedBoxesJson: packages.arrivedBoxesJson,
      createdAt: packages.createdAt,
      updatedAt: packages.updatedAt,
      userName: users.name,
      userEmail: users.email,
      userMemberNo: users.memberNo,
      userLineUserId: users.lineUserId,
      billingCategory: packages.billingCategory,
    })
    .from(packages)
    .leftJoin(users, eq(packages.userId, users.id))
    .where(and(eq(packages.warehouseId, warehouseId), literalTrackingWhere(trackingNo)))
    .orderBy(desc(packages.createdAt))
    .limit(2);

  return singleTrackingCandidate(fuzzy);
}

export const warehouseRouter = router({
  selectableWarehouses: warehouseFindProcedure.query(({ ctx }) => getActorSelectableWarehouses(ctx.user.id)),
  shelfSearch: protectedProcedure.input(warehouseShelfSearchInput).query(({ ctx, input }) => warehouseCompletionService.searchPackages(ctx.user.id, input)),
  intakeSnapshot: protectedProcedure.input(z.object({ warehouseId: warehouseIdSchema, packageId: z.number().int().positive(), committedAt: z.string().datetime() }).strict()).query(({ ctx, input }) => withTransaction(async tx => {
    await authorizeWarehouseCompletion(tx, ctx.user.id, input.warehouseId);
    const [pkg] = await tx.select({ id: packages.id, warehouseId: packages.warehouseId, status: packages.status, shelfLocation: packages.shelfLocation, updatedAt: packages.updatedAt, shipmentId: packages.shipmentId }).from(packages).where(and(eq(packages.id, input.packageId), eq(packages.warehouseId, input.warehouseId))).for("share");
    if (!pkg) return null;
    const logs = await tx.select({ details: activityLogs.details }).from(activityLogs).where(and(eq(activityLogs.action, "SCAN_IN_PACKAGE"), eq(activityLogs.userId, ctx.user.id), eq(activityLogs.targetId, String(input.packageId)), gte(activityLogs.createdAt, new Date(input.committedAt)))).orderBy(desc(activityLogs.id)).limit(1);
    let sourceConfirmed = false;
    try { const evidence = JSON.parse(logs[0]?.details ?? "null"); sourceConfirmed = evidence?.warehouseId === input.warehouseId && (evidence.shelfLocation ?? null) === pkg.shelfLocation; } catch { /* malformed audit is not success proof */ }
    return { ...pkg, sourceConfirmed };
  })),
  /**
   * 根據物流單號查找包裹（掃碼後的確認步驟）
   * 回傳包裹基本資訊 + 會員資訊 + 目前狀態
   */
  scanLookup: warehouseFindProcedure
    .input(
      z.object({
        trackingNo: warehouseTrackingSchema,
        warehouseId: warehouseIdSchema.optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const selectable = await getActorSelectableWarehouses(ctx.user.id);
      const warehouseId = input.warehouseId ?? (selectable.length === 1 ? selectable[0].id : undefined);
      if (!warehouseId || !selectable.some(w => w.id === warehouseId)) throw new TRPCError({ code: "FORBIDDEN", message: "請明確選擇您目前有權查看的作業倉" });
      return withTransaction(async tx => {
      await authorizeWarehouseCompletion(tx, ctx.user.id, warehouseId);
      const pkg = await findPackageByTrackingNo(input.trackingNo, warehouseId, tx);

      if (!pkg) {
        return {
          found: false as const,
          pkg: null,
          message: `找不到物流單號「${input.trackingNo}」的包裹記錄，請確認單號是否正確，或此包裹尚未預報。`,
        };
      }

      const statusLabel: Record<string, string> = {
        UNCLAIMED: "待會員認領",
        IN_TRANSIT: "已預報（待入庫）",
        RECEIVED: "已入庫",
        ARRIVED: "已入庫",
        IN_SHIPMENT: "已加入集運單",
        PENDING: "待處理",
        PENDING_INFO: "待補充資訊",
        PENDING_REVIEW: "待審核",
      };

      return {
        found: true as const,
        pkg: {
          id: pkg.id,
          trackingNumber: pkg.trackingNumber,
          productName: pkg.productName,
          quantity: pkg.quantity,
          status: pkg.status,
          statusLabel: statusLabel[pkg.status] ?? pkg.status,
          userId: pkg.userId,
          userName: pkg.userName ?? "未知會員",
          userEmail: pkg.userEmail ?? "",
          userMemberNo: pkg.userMemberNo ?? "",
          billingCategory: pkg.billingCategory ?? "",
          shipmentId: pkg.shipmentId,
          warehouseId: pkg.warehouseId,
          warehouse: pkg.warehouseId === null ? null : await getWarehouseById(pkg.warehouseId).then(row => row ? publicWarehouse(row) : null),
          warehouseRemark: pkg.warehouseRemark ?? "",
          shelfLocation: pkg.shelfLocation ?? null,
          arrivedBoxesJson: pkg.arrivedBoxesJson ?? [],
          createdAt: pkg.createdAt,
          updatedAt: pkg.updatedAt,
        },
        message:
          normalizePackageStatus(pkg.status) === "RECEIVED"
            ? "⚠️ 此包裹已入庫，請勿重複操作"
            : pkg.shipmentId || ["IN_SHIPMENT", "SHIPPED", "DELIVERED", "CANCELLED", "LOST"].includes(pkg.status)
            ? "此包裹已有集運關聯或目前無法作業，不能重新入庫"
            : pkg.userId <= 0 || ["UNCLAIMED", "PENDING_INFO", "PENDING_REVIEW"].includes(pkg.status)
            ? "此包裹待會員認領或資料審核，請使用待會員認領工作池"
            : "✅ 包裹已找到，確認後可執行入庫",
      };
      });
    }),

  /**
   * 執行入庫操作
   * - 更新包裹狀態為 RECEIVED
   * - 發送 LINE 通知給會員
   * - 記錄活動日誌
   */
  scanIn: warehouseFindProcedure
    .input(
      z.object({
        packageId: z.number().int().positive(),
        warehouseId: warehouseIdSchema.optional(),
        warehouseRemark: z.string().max(500).optional(),
        shelfLocation: warehouseShelfLocationSchema.optional(),
        forceIn: z.boolean().default(false), // 強制入庫（即使已入庫也重新標記）
        photoUrl: z.string().url().optional(), // 入庫照片 S3 URL
        boxes: warehouseIntakeBoxesSchema.optional(), // 單物流多箱，量測未知保留空值
        userId: z.number().int().positive().optional(), // 指定/更改包裹主人（選填）
        ownerChangeReason: z.string().trim().min(1).max(500).optional(),
        billingCategory: z.string().max(64).optional(), // 計價類別（選填）
      })
    )
    .mutation(async ({ ctx, input }) => {
      const permissions = await getUserPermissions(ctx.user.id);
      const isFullAdmin = ctx.user.role === "admin" || permissions.includes("super_admin");
      if (!isFullAdmin && !permissions.includes("warehouse_scan") && !permissions.includes("packages")) throw new TRPCError({ code: "FORBIDDEN", message: "此帳號僅能查找包裹，沒有入庫權限" });
      if (!isFullAdmin && (input.forceIn || input.userId !== undefined || input.billingCategory !== undefined)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "倉庫帳號僅能執行一般掃碼入庫，不能強制入庫、變更會員或調整計價類別" });
      }
      const pkg = await getPackageById(input.packageId);
      if (!pkg) {
        throw new TRPCError({ code: "NOT_FOUND", message: "找不到此包裹，請確認包裹 ID 是否正確" });
      }

      assertClaimedIntakePackage(pkg);
      const isOwnerCorrection = input.userId !== undefined && input.userId !== pkg.userId;
      if (isOwnerCorrection) {
        if (!isFullAdmin) {
          throw new TRPCError({ code: "FORBIDDEN", message: "倉庫人員不得變更已預報包裹的歸戶會員" });
        }
        if (!input.ownerChangeReason?.trim()) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "更正歸戶時必須填寫原因，請改由會員編號或姓名搜尋後再確認" });
        }
        const targetUser = await getUserById(input.userId!);
        if (!targetUser) throw new TRPCError({ code: "NOT_FOUND", message: "找不到指定會員，請以會員編號或姓名重新搜尋" });
      }
      if (input.billingCategory !== undefined) await assertConfiguredBillingCategory(input.billingCategory);
      for (const box of input.boxes ?? []) {
        if (box.type) await assertConfiguredBillingCategory(box.type);
      }

      // 防止重複入庫（除非強制）
      if (normalizePackageStatus(pkg.status) === "RECEIVED" && !input.forceIn) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `此包裹（${pkg.trackingNumber}）已入庫，若需重新標記請使用強制入庫`,
        });
      }

      // 已加入集運單的包裹不允許入庫
      if (pkg.status === "IN_SHIPMENT") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `此包裹（${pkg.trackingNumber}）已加入集運單，無法重新入庫`,
        });
      }

      const updateData: any = {
        status: "RECEIVED",
        updatedAt: new Date(),
      };
      if (input.warehouseRemark !== undefined) {
        updateData.warehouseRemark = input.warehouseRemark;
      }
      if (input.shelfLocation !== undefined) updateData.shelfLocation = input.shelfLocation;
      // 預報包裹的歸戶只有完整管理員可更正，並必須保留原因。
      if (isOwnerCorrection) {
        updateData.userId = input.userId;
      }
      // 計價類別
      if (input.billingCategory !== undefined) {
        updateData.billingCategory = input.billingCategory;
      }
      // 分箱與入庫於 updatePackageAtWarehouse 同交易寫入，失敗一併回滾。
      // 入庫照片：追加到 warehouseImages 陣列
      if (input.photoUrl) {
        const existingImages: string[] = (pkg as any).warehouseImages ?? [];
        updateData.warehouseImages = [...existingImages, input.photoUrl];
      }

      const binding = await updatePackageAtWarehouse(pkg.id, input.warehouseId, updateData, ctx.user, locked => {
        assertClaimedIntakePackage(locked);
        if (normalizePackageStatus(locked.status) === "RECEIVED" && !input.forceIn) throw new TRPCError({ code: "CONFLICT", message: "此包裹已入庫，請重新讀取" });
        if (locked.userId !== pkg.userId || locked.updatedAt.getTime() !== pkg.updatedAt.getTime()) throw new TRPCError({ code: "CONFLICT", message: "包裹資料已更新，請重新讀取後再入庫" });
      }, async (tx, locked) => {
        await assertWarehouseIntakeActor(tx, ctx.user.id, input.forceIn || input.userId !== undefined || input.billingCategory !== undefined, locked.warehouseId);
        if (isOwnerCorrection) {
          const [targetUser] = await tx.select({ id: users.id, isActive: users.isActive }).from(users).where(eq(users.id, input.userId!));
          if (!targetUser?.isActive) throw new TRPCError({ code: "BAD_REQUEST", message: "指定會員已停用或不存在，請重新搜尋" });
        }
        if (input.boxes !== undefined) await replaceWarehouseIntakeBoxes(tx, locked.id, input.boxes);
        await tx.insert(activityLogs).values({
          action: "SCAN_IN_PACKAGE", targetId: String(locked.id), userId: ctx.user.id, userEmail: ctx.user.email ?? "",
          details: JSON.stringify({ trackingNumber: locked.trackingNumber, productName: locked.productName,
            userId: locked.userId, correctedUserId: isOwnerCorrection ? input.userId : undefined,
            ownerChangeReason: isOwnerCorrection ? input.ownerChangeReason?.trim() : undefined,
            previousStatus: locked.status, warehouseId: locked.warehouseId,
            shelfLocation: input.shelfLocation ?? locked.shelfLocation ?? null,
            warehouseRemark: input.warehouseRemark ?? "", operator: ctx.user.email }),
        });
      });

      // 發送 LINE 通知給會員（優先使用 input.userId，否則用原本的 pkg.userId）
      const notifyUserId = isOwnerCorrection ? input.userId! : pkg.userId;
      const trackingNo = pkg.trackingNumber || `#${pkg.id}`;
      const productName = pkg.productName || "";
      if (notifyUserId && notifyUserId !== 0) {
        try {
          const user = await getUserById(notifyUserId);
          if (user?.lineUserId) {
            const siteUrl = await getSiteUrl();
            await sendLinePush({
              lineUserId: user.lineUserId,
              event: "package_received",
              userId: notifyUserId,
              message: `📦 包裹已入庫\n\n物流單號：${trackingNo}${productName ? `\n商品：${productName}` : ""}\n狀態：已入庫，等待您安排集運`,
              actionUrl: siteUrl ? `${siteUrl}/dashboard/packages` : "https://run-piggy.com/dashboard/packages",
            });
          }
        } catch (err) {
          logger.error("LINE Push", "掃碼入庫 LINE 通知失敗", err);
        }
      }
      // 發送 LINE 通知給管理員
      try {
        const adminUsers = await getAdminUsersWithLine();
        if (adminUsers.length > 0) {
          const memberName = notifyUserId && notifyUserId !== 0
            ? (await getUserById(notifyUserId))?.name ?? "未知會員"
            : "無主包裹";
          const adminMsg = [
            `📦 包裹入庫通知`,
            `物流單號：${trackingNo}`,
            ...(productName ? [`商品：${productName}`] : []),
            `會員：${memberName}`,
            `操作人：${ctx.user.name ?? ctx.user.email ?? "倉庫人員"}`,
          ].join("\n");
          for (const admin of adminUsers) {
            sendLinePush({
              lineUserId: admin.lineUserId,
              event: "package_received_admin",
              userId: admin.id,
              message: adminMsg,
              actionUrl: `/admin/packages`,
            }).catch(err => logger.error("LINE Push", "入庫管理員通知失敗", err));
          }
        }
      } catch (err) {
        logger.error("LINE Push", "入庫管理員通知失敗", err);
      }

      return {
        success: true,
        packageId: pkg.id,
        warehouseId: binding.warehouseId,
        committedAt: (updateData.updatedAt as Date).toISOString(),
        shelfLocation: input.shelfLocation ?? binding.pkg.shelfLocation ?? null,
        trackingNumber: pkg.trackingNumber,
        productName: pkg.productName,
        message: `✅ 包裹「${pkg.trackingNumber}」已成功入庫`,
      };
    }),

  /**
   * 查詢今日入庫紀錄（方便倉庫人員確認當天入庫清單）
   */
  todayHistory: warehouseFindProcedure
    .input(
      z.object({
        page: z.number().int().min(1).max(100000).default(1),
        limit: z.number().int().min(1).max(100).default(50),
        warehouseId: warehouseIdSchema.optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const selectable = await getActorSelectableWarehouses(ctx.user.id);
      const warehouseId = input.warehouseId ?? (selectable.length === 1 ? selectable[0].id : undefined);
      if (!warehouseId || !selectable.some(w => w.id === warehouseId)) throw new TRPCError({ code: "FORBIDDEN", message: "請明確選擇您目前有權查看的作業倉" });
      return withTransaction(async db => {
      await authorizeWarehouseCompletion(db, ctx.user.id, warehouseId);

      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      const { count } = await import("drizzle-orm");

      const [data, tot] = await Promise.all([
        db
          .select({
            id: packages.id,
            trackingNumber: packages.trackingNumber,
            productName: packages.productName,
            quantity: packages.quantity,
            status: packages.status,
            userId: packages.userId,
            warehouseId: packages.warehouseId,
            shelfLocation: packages.shelfLocation,
            updatedAt: packages.updatedAt,
            userName: users.name,
            userMemberNo: users.memberNo,
          })
          .from(packages)
          .leftJoin(users, eq(packages.userId, users.id))
          .where(
            and(
              inArray(packages.status, packageStatusFilterValues("RECEIVED")),
              eq(packages.warehouseId, warehouseId),
              gte(packages.updatedAt, todayStart)
            )
          )
          .orderBy(desc(packages.updatedAt))
          .limit(input.limit)
          .offset((input.page - 1) * input.limit),
        db
          .select({ count: count() })
          .from(packages)
          .where(
            and(
              inArray(packages.status, packageStatusFilterValues("RECEIVED")),
              eq(packages.warehouseId, warehouseId),
              gte(packages.updatedAt, todayStart)
            )
          ),
      ]);

      // 今日統計摘要：涉及的不重複會員數
      const uniqueMemberCount = await db
        .selectDistinct({ userId: packages.userId })
        .from(packages)
        .where(
          and(
            inArray(packages.status, packageStatusFilterValues("RECEIVED")),
            eq(packages.warehouseId, warehouseId),
            gte(packages.updatedAt, todayStart)
          )
        );

      return {
        data,
        total: tot[0]?.count ?? 0,
        todaySummary: {
          totalPackages: tot[0]?.count ?? 0,
          uniqueMembers: uniqueMemberCount.length,
        },
      };
      });
    }),

  /**
   * 上傳入庫照片（接收 base64 圖片，上傳至 S3/Cloudinary 並回傳 URL）
   */
  uploadPhoto: warehouseFindProcedure
    .input(
      z.object({
        base64: z.string().min(1), // data:image/jpeg;base64,... 或純 base64
        mimeType: z.string().default("image/jpeg"),
        packageId: z.number().int().positive().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const { storagePut } = await import("../storage");
      const suffix = Math.random().toString(36).slice(2, 8);
      const ext = input.mimeType.split("/")[1] ?? "jpg";
      const key = `warehouse-photos/${Date.now()}-${suffix}.${ext}`;
      // base64 可能包含 data URL 前置，也可能是純 base64
      const dataUrl = input.base64.startsWith("data:")
        ? input.base64
        : `data:${input.mimeType};base64,${input.base64}`;
      const { url } = await storagePut(key, dataUrl, input.mimeType);
      return { url };
    }),

  /**
   * 建立未預報包裹並留存到倉證據
   * - 未預報包裹一律先進入待會員認領與計價審核工作池
   * - 不允許在掃碼入庫時直接指定會員或計價類別
   */
  createAndScanIn: warehouseFindProcedure
    .input(
      z.object({
        trackingNumber: warehouseTrackingSchema,
        warehouseId: warehouseIdSchema.optional(),
        productName: z.string().max(256).default("未知商品"),
        quantity: z.number().int().min(1).default(1),
        warehouseRemark: z.string().max(500).optional(),
        shelfLocation: warehouseShelfLocationSchema.optional(),
        photoUrl: z.string().url().optional(),
        userId: z.number().int().positive().optional(), // 舊版相容欄位；不可直接指定
        billingCategory: z.string().max(64).optional(), // 舊版相容欄位；認領審核後才設定
        boxes: warehouseIntakeBoxesSchema.optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const permissions = await getUserPermissions(ctx.user.id);
      if (ctx.user.role !== "admin" && !permissions.some(permission => ["super_admin", "warehouse_scan", "packages"].includes(permission))) throw new TRPCError({ code: "FORBIDDEN", message: "此帳號僅能查找包裹，沒有入庫權限" });
      if (input.userId !== undefined || input.billingCategory !== undefined) {
        throw new TRPCError({ code: "FORBIDDEN", message: "未預報包裹一律先建立待會員認領紀錄，不可直接指定會員或計價類別" });
      }
      // 防重建立在同交易內精確查找與鎖定；不可把另一件的部分單號當重複。

      // 未預報包裹只能在認領審核後設定會員與計價類別。
      const newPkgId = await createUnclaimedPackageAtWarehouse({
        trackingNumber: input.trackingNumber.trim(),
        warehouseId: input.warehouseId,
        productName: input.productName || "未知商品",
        quantity: input.quantity,
        status: "UNCLAIMED",
        userId: 0,
        warehouseRemark: input.warehouseRemark ?? "",
        shelfLocation: input.shelfLocation,
        billingCategory: null,
        arrivedBoxesJson: null, // 同交易從逐箱量測建立（含 CBM）
        warehouseImages: input.photoUrl ? [input.photoUrl] : null,
        updatedAt: new Date(),
      }, ctx.user, input.boxes);

      // 發送 LINE 通知給管理員
      try {
        const adminUsers = await getAdminUsersWithLine();
        if (adminUsers.length > 0) {
          const memberName = "待會員認領";
          const adminMsg = [
            `📦 未預報包裹待認領`,
            `物流單號：${input.trackingNumber}`,
            ...(input.productName ? [`商品：${input.productName}`] : []),
            `會員：${memberName}`,
            `操作人：${ctx.user.name ?? ctx.user.email ?? "倉庫人員"}`,
          ].join("\n");
          for (const admin of adminUsers) {
            sendLinePush({
              lineUserId: admin.lineUserId,
              event: "package_received_admin",
              userId: admin.id,
              message: adminMsg,
              actionUrl: `/admin/unclaimed`,
            }).catch(err => logger.error("LINE Push", "入庫管理員通知失敗", err));
          }
        }
      } catch (err) {
        logger.error("LINE Push", "入庫管理員通知失敗", err);
      }

      return {
        success: true,
        packageId: newPkgId,
        shelfLocation: input.shelfLocation ?? null,
        trackingNumber: input.trackingNumber,
        message: `✅ 未預報包裹「${input.trackingNumber}」已留存到倉證據，已進入待會員認領與計價審核工作池`,
      };
    }),
  /**
   * 搜尋會員（用於未預報包裹入庫時指定包裹主人））
   * - 支援姓名、Email、會員編號模糊搜尋
   * - 最多回傳 10 筆
   */
  searchUsers: adminProcedure
    .input(z.object({ keyword: warehouseMemberKeywordSchema }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "會員搜尋暫時無法使用，請稍後重試" });
      const results = await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          memberNo: users.memberNo,
        })
        .from(users)
        .where(warehouseMemberWhere(input.keyword))
        .orderBy(asc(users.memberNo), asc(users.id))
        .limit(10);
      return results;
    }),

  /**
   * 包裹查找（倉庫查找功能）
   * - 根據物流單號查找包裹，回傳包裹完整資料包含入庫照片、商品照片、會員資訊、分箱資訊
   * - 權限：warehouse_find 或 warehouse_scan 或 packages 或 admin
   */
  findByTracking: warehouseFindProcedure
    .input(z.object({
      trackingNo: warehouseTrackingSchema,
      warehouseId: warehouseIdSchema.optional(),
    }))
    .query(async ({ ctx, input }) => {
      const selectable = await getActorSelectableWarehouses(ctx.user.id);
      const warehouseId = input.warehouseId ?? (selectable.length === 1 ? selectable[0].id : undefined);
      if (!warehouseId || !selectable.some(w => w.id === warehouseId)) throw new TRPCError({ code: "FORBIDDEN", message: "請明確選擇您目前有權查看的作業倉" });
      return withTransaction(async db => {
      await authorizeWarehouseCompletion(db, ctx.user.id, warehouseId);

      const selectFields = {
        id: packages.id,
        warehouseId: packages.warehouseId,
        trackingNumber: packages.trackingNumber,
        productName: packages.productName,
        quantity: packages.quantity,
        status: packages.status,
        userId: packages.userId,
        shipmentId: packages.shipmentId,
        warehouseRemark: packages.warehouseRemark,
      shelfLocation: packages.shelfLocation,
        warehouseImages: packages.warehouseImages,
        warehouseThumbnails: packages.warehouseThumbnails,
        productImages: packages.productImages,
        arrivedBoxesJson: packages.arrivedBoxesJson,
        billingCategory: packages.billingCategory,
        modelNumber: packages.modelNumber,
        spec: packages.spec,
        productUrl: packages.productUrl,
        note: packages.note,
        createdAt: packages.createdAt,
        updatedAt: packages.updatedAt,
        userName: users.name,
        userEmail: users.email,
        userMemberNo: users.memberNo,
        userPhone: users.phone,
      };

      // 先精確查找
      const exactRows = await db
        .select(selectFields)
        .from(packages)
        .leftJoin(users, eq(packages.userId, users.id))
        .where(and(eq(packages.warehouseId, warehouseId), eq(packages.trackingNumber, input.trackingNo.trim())))
        .limit(1);

      let row: (typeof exactRows)[number] | null = exactRows[0] ?? null;

      if (!row) {
        // 模糊查找
        const fuzzyRows = await db
          .select(selectFields)
          .from(packages)
          .leftJoin(users, eq(packages.userId, users.id))
          .where(and(eq(packages.warehouseId, warehouseId), literalTrackingWhere(input.trackingNo)))
          .orderBy(desc(packages.createdAt))
          .limit(2);
        row = singleTrackingCandidate(fuzzyRows);
      }

      if (!row) {
        return {
          found: false as const,
          pkg: null,
          message: `找不到物流單號「${input.trackingNo}」的包裹記錄，請確認單號是否正確或包裹尚未入庫。`,
        };
      }

      // 查找分箱資訊
      const { packageBoxes } = await import("../../drizzle/schema");
      const boxes = await db.select().from(packageBoxes).where(eq(packageBoxes.packageId, row.id));

      const STATUS_LABELS: Record<string, string> = {
        PENDING: "待處理",
        UNCLAIMED: "待會員認領",
        IN_TRANSIT: "已預報（待入庫）",
        RECEIVED: "已入庫",
        ARRIVED: "已入庫",
        IN_SHIPMENT: "已加入集運單",
        PENDING_INFO: "待補充資訊",
        PENDING_REVIEW: "待審核",
        RETURNED: "已退貨",
        LOST: "遺失",
        CANCELLED: "已取消",
      };

      return {
        found: true as const,
        pkg: {
          id: row.id,
          trackingNumber: row.trackingNumber,
          productName: row.productName ?? "",
          quantity: row.quantity ?? 1,
          status: row.status,
          statusLabel: STATUS_LABELS[row.status] ?? row.status,
          userId: row.userId,
          shipmentId: row.shipmentId,
          warehouseId: row.warehouseId,
          warehouse: row.warehouseId === null ? null : await getWarehouseById(row.warehouseId).then(warehouse => warehouse ? publicWarehouse(warehouse) : null),
          warehouseRemark: row.warehouseRemark ?? "",
          shelfLocation: row.shelfLocation ?? null,
          warehouseImages: (row.warehouseImages as string[] | null) ?? [],
          warehouseThumbnails: (row.warehouseThumbnails as string[] | null) ?? [],
          productImages: (row.productImages as string[] | null) ?? [],
          arrivedBoxesJson: (row.arrivedBoxesJson as any[] | null) ?? [],
          billingCategory: row.billingCategory ?? "",
          modelNumber: row.modelNumber ?? "",
          spec: row.spec ?? "",
          productUrl: row.productUrl ?? "",
          note: row.note ?? "",
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          userName: row.userName ?? "未知會員",
          userEmail: row.userEmail ?? "",
          userMemberNo: row.userMemberNo ?? "",
          userPhone: row.userPhone ?? "",
          boxes: boxes.map((b: typeof packageBoxes.$inferSelect) => ({
            id: b.id,
            boxNumber: b.boxNumber,
            length: b.length,
            width: b.width,
            height: b.height,
            weight: b.weight,
            cbm: b.cbm,
            type: b.type,
            remark: b.remark,
          })),
        },
        message: `已找到包裹「${row.trackingNumber}」`,
      };
      });
    }),

  /**
   * 建立倉庫員工專屬角色
   * - 專用交易服務重新驗證完整管理員，不授權 delegated users/roles
   * - 同名角色原設定原封不動；新模板僅含 warehouse_scan + warehouse_find
   */
  seedWarehouseRole: protectedProcedure.mutation(({ ctx }) => seedWarehouseRole(ctx.user.id)),
});
