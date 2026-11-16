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
import { adminProcedure, warehouseFindProcedure, router } from "../_core/trpc";
import { sendLinePush, getSiteUrl } from "../linePush";
import {
  getPackageById,
  updatePackage,
  getUserById,
  createActivityLog,
  listAllPackages,
  upsertAdminRole,
  createPackage,
  createPackageBox,
  listPackageBoxes,
  deletePackageBox,
  getAdminUsersWithLine,
  getUserPermissions,
  getSettingByKey,
} from "../db";
import { getDb } from "../db";
import { packages, users } from "../../drizzle/schema";
import { eq, like, and, desc, gte, or } from "drizzle-orm";
import { logger } from "../utils/logger";
import { getBillingCategoryOptions, isConfiguredBillingCategory } from "../services/billingCategories";
import { createPackagesWithWarehouse, getSelectableWarehouses, getWarehouseById, updatePackageAtWarehouse } from "../services/warehouses";
import { publicWarehouse, warehouseIdSchema } from "../../shared/warehouse";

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
async function findPackageByTrackingNo(trackingNo: string) {
  const db = await getDb();
  if (!db) return null;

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
    .where(eq(packages.trackingNumber, trackingNo.trim()))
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
    .where(like(packages.trackingNumber, `%${trackingNo.trim()}%`))
    .orderBy(desc(packages.createdAt))
    .limit(5);

  return fuzzy.length > 0 ? fuzzy[0] : null;
}

export const warehouseRouter = router({
  selectableWarehouses: warehouseFindProcedure.query(() => getSelectableWarehouses()),
  /**
   * 根據物流單號查找包裹（掃碼後的確認步驟）
   * 回傳包裹基本資訊 + 會員資訊 + 目前狀態
   */
  scanLookup: warehouseFindProcedure
    .input(
      z.object({
        trackingNo: z.string().min(1, "物流單號不可為空").max(200),
      })
    )
    .query(async ({ input }) => {
      const pkg = await findPackageByTrackingNo(input.trackingNo);

      if (!pkg) {
        return {
          found: false as const,
          pkg: null,
          message: `找不到物流單號「${input.trackingNo}」的包裹記錄，請確認單號是否正確，或此包裹尚未預報。`,
        };
      }

      const statusLabel: Record<string, string> = {
        IN_TRANSIT: "已預報（待入庫）",
        RECEIVED: "已入庫",
        ARRIVED: "已到倉",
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
          arrivedBoxesJson: pkg.arrivedBoxesJson ?? [],
          createdAt: pkg.createdAt,
          updatedAt: pkg.updatedAt,
        },
        message:
          pkg.status === "RECEIVED"
            ? "⚠️ 此包裹已入庫，請勿重複操作"
            : pkg.status === "IN_SHIPMENT"
            ? "⚠️ 此包裹已加入集運單，無法重新入庫"
            : "✅ 包裹已找到，確認後可執行入庫",
      };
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
        forceIn: z.boolean().default(false), // 強制入庫（即使已入庫也重新標記）
        photoUrl: z.string().url().optional(), // 入庫照片 S3 URL
        boxes: z.array(
          z.object({
            boxNo: z.number().int().positive(),
            weight: z.number().min(0).optional(),   // 公斤
            length: z.number().min(0).optional(),   // 公分
            width: z.number().min(0).optional(),    // 公分
            height: z.number().min(0).optional(),   // 公分
            type: z.string().optional(),             // 計價類別（預設 general）
          })
        ).optional(), // 分箱資訊（可選，入庫時填寫）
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
      if (pkg.status === "RECEIVED" && !input.forceIn) {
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
      // 預報包裹的歸戶只有完整管理員可更正，並必須保留原因。
      if (isOwnerCorrection) {
        updateData.userId = input.userId;
      }
      // 計價類別
      if (input.billingCategory !== undefined) {
        updateData.billingCategory = input.billingCategory;
      }
      // 分箱資訊：由 syncArrivedBoxesJson 在 createPackageBox 後統一寫入（含 CBM 計算），此處不直接賦值
      // 入庫照片：追加到 warehouseImages 陣列
      if (input.photoUrl) {
        const existingImages: string[] = (pkg as any).warehouseImages ?? [];
        updateData.warehouseImages = [...existingImages, input.photoUrl];
      }

      const binding = await updatePackageAtWarehouse(pkg.id, input.warehouseId, updateData, ctx.user, locked => {
        if (locked.status === "RECEIVED" && !input.forceIn) throw new TRPCError({ code: "CONFLICT", message: "此包裹已入庫，請重新讀取" });
        if (locked.userId !== pkg.userId || locked.updatedAt.getTime() !== pkg.updatedAt.getTime()) throw new TRPCError({ code: "CONFLICT", message: "包裹資料已更新，請重新讀取後再入庫" });
      });

      // 分箱資訊：同步寫入 package_boxes 表（供管理端分箱管理頁面使用）
      if (input.boxes && input.boxes.length > 0) {
        try {
          // 先刪除該包裹現有的 package_boxes（避免重複）
          const existingBoxes = await listPackageBoxes(pkg.id);
          for (const b of existingBoxes) {
            await deletePackageBox(b.id);
          }
          // 寫入新的分箱資訊
          for (const box of input.boxes) {
            await createPackageBox({
              packageId: pkg.id,
              boxNumber: box.boxNo,
              length: box.length ?? undefined,
              width: box.width ?? undefined,
              height: box.height ?? undefined,
              weight: box.weight ?? undefined,
              type: box.type ?? "general",
            });
          }
          // 同步 arrivedBoxesJson（含 CBM 計算），確保分箱資訊完整
          await syncArrivedBoxesJson(pkg.id);
        } catch (boxErr) {
          logger.error("ScanIn", "分箱資訊寫入 package_boxes 失敗", boxErr);
        }
      }

      // 記錄活動日誌
      await createActivityLog({
        action: "SCAN_IN_PACKAGE",
        targetId: String(pkg.id),
        details: JSON.stringify({
          trackingNumber: pkg.trackingNumber,
          productName: pkg.productName,
          userId: pkg.userId,
          correctedUserId: isOwnerCorrection ? input.userId : undefined,
          ownerChangeReason: isOwnerCorrection ? input.ownerChangeReason?.trim() : undefined,
          previousStatus: pkg.status,
          warehouseId: binding.warehouseId,
          warehouseRemark: input.warehouseRemark ?? "",
          operator: ctx.user.email,
        }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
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
          logger.error("LINE Push", "揃碼入庫 LINE 通知失敗", err);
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
        page: z.number().min(1).default(1),
        limit: z.number().min(1).max(100).default(50),
        warehouseId: warehouseIdSchema.optional(),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { data: [], total: 0 };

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
            updatedAt: packages.updatedAt,
            userName: users.name,
            userMemberNo: users.memberNo,
          })
          .from(packages)
          .leftJoin(users, eq(packages.userId, users.id))
          .where(
            and(
              eq(packages.status, "RECEIVED"),
              input.warehouseId === undefined ? undefined : eq(packages.warehouseId, input.warehouseId),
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
              eq(packages.status, "RECEIVED"),
              input.warehouseId === undefined ? undefined : eq(packages.warehouseId, input.warehouseId),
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
            eq(packages.status, "RECEIVED"),
            input.warehouseId === undefined ? undefined : eq(packages.warehouseId, input.warehouseId),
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
        trackingNumber: z.string().min(1).max(200),
        warehouseId: warehouseIdSchema.optional(),
        productName: z.string().max(256).default("未知商品"),
        quantity: z.number().int().min(1).default(1),
        warehouseRemark: z.string().max(500).optional(),
        photoUrl: z.string().url().optional(),
        userId: z.number().int().positive().optional(), // 舊版相容欄位；不可直接指定
        billingCategory: z.string().max(64).optional(), // 舊版相容欄位；認領審核後才設定
        boxes: z.array(
          z.object({
            boxNo: z.number().int().positive(),
            weight: z.number().min(0).optional(),
            length: z.number().min(0).optional(),
            width: z.number().min(0).optional(),
            height: z.number().min(0).optional(),
            type: z.string().optional(),  // 計價類別（預設 general）
          })
        ).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const permissions = await getUserPermissions(ctx.user.id);
      if (ctx.user.role !== "admin" && !permissions.some(permission => ["super_admin", "warehouse_scan", "packages"].includes(permission))) throw new TRPCError({ code: "FORBIDDEN", message: "此帳號僅能查找包裹，沒有入庫權限" });
      if (input.userId !== undefined || input.billingCategory !== undefined) {
        throw new TRPCError({ code: "FORBIDDEN", message: "未預報包裹一律先建立待會員認領紀錄，不可直接指定會員或計價類別" });
      }
      // 防止重複：先確認此物流單號是否已存在
      const existing = await findPackageByTrackingNo(input.trackingNumber);
      if (existing) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `物流單號「${input.trackingNumber}」已存在，請使用一般入庫流程`,
        });
      }

      // 未預報包裹只能在認領審核後設定會員與計價類別。
      const [newPkgId] = await createPackagesWithWarehouse([{
        trackingNumber: input.trackingNumber.trim(),
        warehouseId: input.warehouseId,
        productName: input.productName || "未知商品",
        quantity: input.quantity,
        status: "UNCLAIMED",
        userId: 0,
        warehouseRemark: input.warehouseRemark ?? "",
        billingCategory: null,
        arrivedBoxesJson: null, // 由 syncArrivedBoxesJson 在 createPackageBox 後統一寫入（含 CBM 計算）
        warehouseImages: input.photoUrl ? [input.photoUrl] : null,
        updatedAt: new Date(),
      }]);

      // 記錄活動日誌
      await createActivityLog({
        action: "CREATE_AND_SCAN_IN",
        targetId: String(newPkgId),
        details: JSON.stringify({
          trackingNumber: input.trackingNumber,
          productName: input.productName,
          operator: ctx.user.email,
          assignedUserId: null,
          note: "未預報包裹，已留存到倉證據並等待會員認領與計價審核",
        }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });

      // 分箱資訊：同步寫入 package_boxes 表
      if (input.boxes && input.boxes.length > 0) {
        try {
          for (const box of input.boxes) {
            await createPackageBox({
              packageId: newPkgId,
              boxNumber: box.boxNo,
              length: box.length ?? undefined,
              width: box.width ?? undefined,
              height: box.height ?? undefined,
              weight: box.weight ?? undefined,
              type: "pending_review",
            });
          }
          // 同步 arrivedBoxesJson（含 CBM 計算），確保分箱資訊完整
          await syncArrivedBoxesJson(newPkgId);
        } catch (boxErr) {
          logger.error("CreateAndScanIn", "分箱資訊寫入 package_boxes 失敗", boxErr);
        }
      }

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
    .input(z.object({ keyword: z.string().min(1).max(100) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      const kw = `%${input.keyword.trim()}%`;
      const results = await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          memberNo: users.memberNo,
        })
        .from(users)
        .where(
          or(
            like(users.name, kw),
            like(users.email, kw),
            like(users.memberNo, kw),
          )
        )
        .limit(10);
      return results;
    }),

  /**
   * 包裹查找（倉庫查找功能）
   * - 根據物流單號查找包裹，回傳包裹完整資料包含入庫照片、商品照片、會員資訊、分筱資訊
   * - 權限：warehouse_find 或 warehouse_scan 或 packages 或 admin
   */
  findByTracking: warehouseFindProcedure
    .input(z.object({
      trackingNo: z.string().min(1, "物流單號不可為空").max(200),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { found: false as const, pkg: null, message: "資料庫連線失敗" };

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
        .where(eq(packages.trackingNumber, input.trackingNo.trim()))
        .limit(1);

      let row = exactRows[0] ?? null;

      if (!row) {
        // 模糊查找
        const fuzzyRows = await db
          .select(selectFields)
          .from(packages)
          .leftJoin(users, eq(packages.userId, users.id))
          .where(like(packages.trackingNumber, `%${input.trackingNo.trim()}%`))
          .orderBy(desc(packages.createdAt))
          .limit(5);
        row = fuzzyRows[0] ?? null;
      }

      if (!row) {
        return {
          found: false as const,
          pkg: null,
          message: `找不到物流單號「${input.trackingNo}」的包裹記錄，請確認單號是否正確或包裹尚未入庫。`,
        };
      }

      // 查找分筱資訊
      const boxes = await listPackageBoxes(row.id);

      const STATUS_LABELS: Record<string, string> = {
        PENDING: "待處理",
        UNCLAIMED: "待會員認領",
        IN_TRANSIT: "已預報（待入庫）",
        RECEIVED: "已入庫",
        ARRIVED: "已到倉",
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
          boxes: boxes.map(b => ({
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
    }),

  /**
   * 建立倉庫員工專屬角色
   * - 自動建立「倉庫員工」角色，只包含 WAREHOUSE_SCAN + PACKAGES 權限
   * - 若同名角色已存在則更新權限
   */
  seedWarehouseRole: adminProcedure
    .mutation(async ({ ctx }) => {
      const roleId = await upsertAdminRole({
        name: "倉庫員工",
        permissions: ["warehouse_scan", "packages"],
        isActive: true,
      });
      await createActivityLog({
        action: "SEED_WAREHOUSE_ROLE",
        targetId: String(roleId),
        details: JSON.stringify({ roleName: "倉庫員工", permissions: ["warehouse_scan", "packages"] }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true, roleId, message: "倉庫員工角色建立/更新成功" };
    }),
});

/**
 * 同步 arrivedBoxesJson：從 package_boxes 表讀取所有分箱（含 CBM 計算結果），
 * 重新寫入 packages.arrivedBoxesJson，確保 CBM 欄位正確。
 * createPackage 傳入的 arrivedBoxesJson 不含 CBM，需在 createPackageBox 後再呼叫此函式。
 */
async function syncArrivedBoxesJson(packageId: number) {
  const boxes = await listPackageBoxes(packageId);
  const arrivedBoxesJson = boxes.map((b) => ({
    boxNumber: b.boxNumber,
    length: b.length,
    width: b.width,
    height: b.height,
    weight: b.weight,
    cbm: b.cbm,
    type: (b as any).type || "general",
  }));
  await updatePackage(packageId, { arrivedBoxesJson } as any);
}
