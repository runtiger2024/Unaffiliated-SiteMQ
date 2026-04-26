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
import { adminProcedure, router } from "../_core/trpc";
import { sendLinePush } from "../linePush";
import {
  getPackageById,
  updatePackage,
  getUserById,
  createActivityLog,
  listAllPackages,
  upsertAdminRole,
  createPackage,
} from "../db";
import { getDb } from "../db";
import { packages, users } from "../../drizzle/schema";
import { eq, like, and, desc, gte, or } from "drizzle-orm";
import { logger } from "../utils/logger";

// ─── 根據物流單號精確或模糊查找包裹（含會員資訊）───
async function findPackageByTrackingNo(trackingNo: string) {
  const db = await getDb();
  if (!db) return null;

  // 先精確查找
  const exact = await db
    .select({
      id: packages.id,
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
    })
    .from(packages)
    .leftJoin(users, eq(packages.userId, users.id))
    .where(like(packages.trackingNumber, `%${trackingNo.trim()}%`))
    .orderBy(desc(packages.createdAt))
    .limit(5);

  return fuzzy.length > 0 ? fuzzy[0] : null;
}

export const warehouseRouter = router({
  /**
   * 根據物流單號查找包裹（掃碼後的確認步驟）
   * 回傳包裹基本資訊 + 會員資訊 + 目前狀態
   */
  scanLookup: adminProcedure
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
          shipmentId: pkg.shipmentId,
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
  scanIn: adminProcedure
    .input(
      z.object({
        packageId: z.number().int().positive(),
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
          })
        ).optional(), // 分箱資訊（可選，入庫時填寫）
        userId: z.number().int().positive().optional(), // 指定/更改包裹主人（選填）
      })
    )
    .mutation(async ({ ctx, input }) => {
      const pkg = await getPackageById(input.packageId);
      if (!pkg) {
        throw new TRPCError({ code: "NOT_FOUND", message: "找不到此包裹，請確認包裹 ID 是否正確" });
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
      // 指定/更改包裹主人
      if (input.userId !== undefined) {
        updateData.userId = input.userId;
      }
      // 分箱資訊：儲存到 arrivedBoxesJson
      if (input.boxes && input.boxes.length > 0) {
        updateData.arrivedBoxesJson = input.boxes;
      }
      // 入庫照片：追加到 warehouseImages 陣列
      if (input.photoUrl) {
        const existingImages: string[] = (pkg as any).warehouseImages ?? [];
        updateData.warehouseImages = [...existingImages, input.photoUrl];
      }

      await updatePackage(pkg.id, updateData);

      // 記錄活動日誌
      await createActivityLog({
        action: "SCAN_IN_PACKAGE",
        targetId: String(pkg.id),
        details: JSON.stringify({
          trackingNumber: pkg.trackingNumber,
          productName: pkg.productName,
          userId: pkg.userId,
          previousStatus: pkg.status,
          warehouseRemark: input.warehouseRemark ?? "",
          operator: ctx.user.email,
        }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });

      // 發送 LINE 通知給會員（優先使用 input.userId，否則用原本的 pkg.userId）
      const notifyUserId = input.userId ?? pkg.userId;
      if (notifyUserId && notifyUserId !== 0) {
        try {
          const user = await getUserById(notifyUserId);
          if (user?.lineUserId) {
            const trackingNo = pkg.trackingNumber || `#${pkg.id}`;
            const productName = pkg.productName || "";
            await sendLinePush({
              lineUserId: user.lineUserId,
              event: "package_received",
              userId: notifyUserId,
              message: `📦 包裹已入庫\n\n物流單號：${trackingNo}${productName ? `\n商品：${productName}` : ""}\n狀態：已入庫，等待您安排集運`,
            });
          }
        } catch (err) {
          logger.error("LINE Push", "掃碼入庫 LINE 通知失敗", err);
        }
      }

      return {
        success: true,
        packageId: pkg.id,
        trackingNumber: pkg.trackingNumber,
        productName: pkg.productName,
        message: `✅ 包裹「${pkg.trackingNumber}」已成功入庫`,
      };
    }),

  /**
   * 查詢今日入庫紀錄（方便倉庫人員確認當天入庫清單）
   */
  todayHistory: adminProcedure
    .input(
      z.object({
        page: z.number().min(1).default(1),
        limit: z.number().min(1).max(100).default(50),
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
            updatedAt: packages.updatedAt,
            userName: users.name,
            userMemberNo: users.memberNo,
          })
          .from(packages)
          .leftJoin(users, eq(packages.userId, users.id))
          .where(
            and(
              eq(packages.status, "RECEIVED"),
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
  uploadPhoto: adminProcedure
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
   * 建立未預報包裹並直接入庫
   * - 用於掃碼到未預報包裹時，倉庫人員直接填寫資訊並入庫
   * - userId = 0 代表「未知會員」，後續可由管理員補充指定
   */
  createAndScanIn: adminProcedure
    .input(
      z.object({
        trackingNumber: z.string().min(1).max(200),
        productName: z.string().max(256).default("未知商品"),
        quantity: z.number().int().min(1).default(1),
        warehouseRemark: z.string().max(500).optional(),
        photoUrl: z.string().url().optional(),
        userId: z.number().int().positive().optional(), // 指定包裹主人（選填，不填則為無主包裹）
        boxes: z.array(
          z.object({
            boxNo: z.number().int().positive(),
            weight: z.number().min(0).optional(),
            length: z.number().min(0).optional(),
            width: z.number().min(0).optional(),
            height: z.number().min(0).optional(),
          })
        ).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // 防止重複：先確認此物流單號是否已存在
      const existing = await findPackageByTrackingNo(input.trackingNumber);
      if (existing) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `物流單號「${input.trackingNumber}」已存在，請使用一般入庫流程`,
        });
      }

      // 建立包裹（若有指定 userId 則綁定會員，否則 userId=0 代表無主包裹）
      const newPkgId = await createPackage({
        trackingNumber: input.trackingNumber.trim(),
        productName: input.productName || "未知商品",
        quantity: input.quantity,
        status: "RECEIVED", // 直接設為已入庫
        userId: input.userId ?? 0,
        warehouseRemark: input.warehouseRemark ?? "",
        arrivedBoxesJson: input.boxes && input.boxes.length > 0 ? input.boxes : null,
        warehouseImages: input.photoUrl ? [input.photoUrl] : null,
        updatedAt: new Date(),
      });

      // 記錄活動日誌
      await createActivityLog({
        action: "CREATE_AND_SCAN_IN",
        targetId: String(newPkgId),
        details: JSON.stringify({
          trackingNumber: input.trackingNumber,
          productName: input.productName,
          operator: ctx.user.email,
          assignedUserId: input.userId ?? null,
          note: input.userId ? "未預報包裹，倉庫直接建立並入庫（已指定會員）" : "未預報包裹，倉庫直接建立並入庫（無主包裹）",
        }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });

      return {
        success: true,
        packageId: newPkgId,
        trackingNumber: input.trackingNumber,
        message: input.userId
          ? `✅ 未預報包裹「${input.trackingNumber}」已建立並入庫，已指定會員`
          : `✅ 未預報包裹「${input.trackingNumber}」已建立並入庫，請記得補充會員資訊`,
      };
    }),

  /**
   * 搜尋會員（用於未預報包裹入庫時指定包裹主人）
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
