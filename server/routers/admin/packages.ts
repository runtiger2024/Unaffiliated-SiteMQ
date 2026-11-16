/**
 * server/routers/admin/packages.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Admin procedures for package management:
 *   list, create, update, delete, batchUpdateStatus, batchDelete,
 *   boxes (CRUD), reviewClaim, listPendingReview
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";

/** Ensure a URL has an http/https protocol prefix before persisting to DB. */
function normalizeUrl(url: string | null | undefined): string | undefined {
  if (!url) return url ?? undefined;
  if (/^https?:\/\//i.test(url)) return url;
  return `https://${url}`;
}
import { adminProcedure, router } from "../../_core/trpc";
import { sendLinePush, getSiteUrl } from "../../linePush";
import {
  listAllPackages,
  getPackageById,
  getPackagesByIds,
  createPackageBox,
  listPackageBoxes,
  updatePackageBox,
  deletePackageBox,
  listPendingReviewPackages,
  listPackagesWithUrl,
  getUserById,
  listUsers,
  createActivityLog,
  getSettingByKey,
} from "../../db";
import { findForecastedByTrackingNumber } from "../../db/packages";
import { logger } from "../../utils/logger";
import { getBillingCategoryOptions, isConfiguredBillingCategory } from "../../services/billingCategories";
import { createPackagesWithWarehouse, enrichPackageWarehouseIds, updatePackageAtWarehouse, updatePackagesAtWarehouse } from "../../services/warehouses";
import { warehouseIdSchema } from "../../../shared/warehouse";
import { assertSourcePackagePatch, deletePackageSourceSafe, hasPackageSource, updateAdminPackageSourceSafe } from "../../services/packageSourceSafety";

async function assertConfiguredBillingCategory(category: string) {
  const setting = await getSettingByKey("rates_config");
  if (!isConfiguredBillingCategory(setting?.value, category)) {
    const allowed = getBillingCategoryOptions(setting?.value).map((item) => item.name).join("、");
    throw new TRPCError({ code: "BAD_REQUEST", message: `計價類別不存在或已停用，請選擇正式費率設定中的類別。可用類別：${allowed || "尚未設定"}` });
  }
}

async function resolveBoxType(packageId: number, requestedType?: string) {
  const pkg = await getPackageById(packageId);
  if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
  if (pkg.status === "UNCLAIMED" || pkg.status === "PENDING_REVIEW" || !pkg.billingCategory) {
    if (requestedType && requestedType !== "pending_review") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "待認領或待計價審核包裹不可指定計價類別，請先完成認領審核" });
    }
    return "pending_review";
  }
  const resolved = requestedType ?? pkg.billingCategory;
  await assertConfiguredBillingCategory(resolved);
  return resolved;
}

export const packagesRouter = router({
  list: adminProcedure
    .input(
      z.object({
        page: z.number().min(1).default(1),
        limit: z.number().min(1).max(100).default(20),
        status: z.string().optional(),
        search: z.string().optional(),
      })
    )
    .query(async ({ input }) => {
      const result = await listAllPackages(input);
      return { ...result, data: await enrichPackageWarehouseIds(result.data) };
    }),

  /** 提供網站與原生管理端共用的單筆包裹完整作業資料。 */
  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const pkg = await getPackageById(input.id);
      if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "找不到此包裹" });
      return { ...pkg, boxes: await listPackageBoxes(input.id) };
    }),

  /**
   * 查詢是否有客戶已預報相同物流單號的包裹（status=PENDING）
   * 管理員在入庫表單輸入物流單號時即時呼叫，用於顯示配對提示
   */
  lookupForecasted: adminProcedure
    .input(z.object({ trackingNumber: z.string().min(1) }))
    .query(async ({ input }) => {
      const forecasted = await findForecastedByTrackingNumber(input.trackingNumber.trim());
      if (!forecasted) return null;
      const binding = await getPackageById(forecasted.id);
      return {
        id: forecasted.id,
        warehouseId: binding?.warehouseId ?? null,
        trackingNumber: forecasted.trackingNumber,
        productName: forecasted.productName,
        quantity: forecasted.quantity,
        note: forecasted.note,
        productUrl: forecasted.productUrl,
        modelNumber: forecasted.modelNumber,
        spec: forecasted.spec,
        productImages: forecasted.productImages,
        userId: forecasted.userId,
        userName: forecasted.userName,
        userEmail: forecasted.userEmail,
        memberNo: forecasted.memberNo,
        createdAt: forecasted.createdAt,
      };
    }),

  create: adminProcedure
    .input(
      z.object({
        userId: z.number(),
        warehouseId: warehouseIdSchema.optional(),
        trackingNumber: z.string().min(1),
        productName: z.string().min(1),
        quantity: z.number().min(1).default(1),
        note: z.string().optional(),
        productUrl: z.string().optional(),
        modelNumber: z.string().optional(),
        spec: z.string().optional(),
        status: z.string().default("RECEIVED"),
        warehouseImages: z.array(z.string()).optional(),
        boxLength: z.number().positive().optional(),
        boxWidth: z.number().positive().optional(),
        boxHeight: z.number().positive().optional(),
        boxWeight: z.number().positive().optional(),
        boxes: z
          .array(
            z.object({
              length: z.number().positive().optional(),
              width: z.number().positive().optional(),
              height: z.number().positive().optional(),
              weight: z.number().positive().optional(),
              type: z.string().optional(),
            })
          )
          .optional(),
        /**
         * matchForecastedId: 若管理員選擇配對已預報包裹，傳入預報包裹的 id
         * 此時 create 會改為 UPDATE 現有包裹（補充倉庫資訊、設為 RECEIVED）
         * 而非 INSERT 新包裹，確保客戶預報資訊（商品名稱、圖片等）被保留
         */
        matchForecastedId: z.number().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { boxLength, boxWidth, boxHeight, boxWeight, boxes, matchForecastedId, ...packageData } = input;

      // ─── 自動配對預報包裹：若管理員選擇配對，UPDATE 現有包裹而非 INSERT ───
      let id: number;
      let isMatchedForecast = false;

      if (matchForecastedId) {
        // 驗證預報包裹確實存在且狀態為 PENDING
        const forecasted = await getPackageById(matchForecastedId);
        if (!forecasted) {
          throw new TRPCError({ code: "NOT_FOUND", message: "找不到對應的預報包裹，請重新確認" });
        }
        if (forecasted.status !== "PENDING") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `此預報包裹狀態為「${forecasted.status}」，無法配對入庫（僅限待入庫狀態）`,
          });
        }
        if (forecasted.trackingNumber !== input.trackingNumber.trim()) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "物流單號與預報包裹不符，請確認後重試",
          });
        }
        // 更新現有預報包裹：補充倉庫資訊、設為 RECEIVED，保留客戶填寫的商品資訊
        await updatePackageAtWarehouse(matchForecastedId, input.warehouseId, {
          status: "RECEIVED",
          warehouseImages: packageData.warehouseImages ?? [],
          warehouseRemark: packageData.note,
          // 若管理員有填寫商品名稱且與預報不同，以管理員為準（管理員確認過實物）
          ...(!hasPackageSource(forecasted) && packageData.productName && packageData.productName !== forecasted.productName
            ? { productName: packageData.productName }
            : {}),
        }, ctx.user, locked => {
          if (locked.status !== "PENDING" || locked.trackingNumber !== input.trackingNumber.trim()) throw new TRPCError({ code: "CONFLICT", message: "預報資料已更新，請重新配對" });
          assertSourcePackagePatch(locked, { userId: input.userId });
        });
        id = matchForecastedId;
        isMatchedForecast = true;
        logger.info("AdminPackages", `配對預報包裹成功：packageId=${id}, trackingNumber=${input.trackingNumber}`);
      } else {
        // ─── 一般入庫：建立新包裹（捕捉 unique constraint 錯誤，回傳友善訊息）───
        try {
          [id] = await createPackagesWithWarehouse([{
            ...packageData,
            productUrl: normalizeUrl(packageData.productUrl),
            warehouseImages: packageData.warehouseImages ?? [],
          }]);
        } catch (err: any) {
          if (err instanceof TRPCError) throw err;
          const msg: string = err?.message ?? "";
          const code: string = String(err?.code ?? "");
          // PostgreSQL/TiDB unique violation: error code 23505 或訊息含 duplicate/unique
          const isDuplicate =
            code === "23505" ||
            /duplicate|unique|Duplicate entry/i.test(msg);
          if (isDuplicate) {
            throw new TRPCError({
              code: "CONFLICT",
              message: `此物流單號「${input.trackingNumber}」已存在，請確認是否重複入庫`,
            });
          }
          logger.error("AdminPackages", "createPackage DB error", err);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "入庫失敗，請稍後再試或聯繫系統管理員",
          });
        }
      }

      if (boxes && boxes.length > 0) {
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i];
          if (b.length || b.width || b.height || b.weight) {
            await createPackageBox({
              packageId: id,
              boxNumber: i + 1,
              length: b.length ?? null,
              width: b.width ?? null,
              height: b.height ?? null,
              weight: b.weight ?? null,
              type: b.type ?? "general",
            } as any);
          }
        }
        // 同步 arrivedBoxesJson：確保分箱資訊立即反映在包裹欄位上，不需管理員再次編輯
        await syncArrivedBoxesJson(id);
      } else if (boxLength || boxWidth || boxHeight || boxWeight) {
        await createPackageBox({
          packageId: id,
          boxNumber: 1,
          length: boxLength ?? null,
          width: boxWidth ?? null,
          height: boxHeight ?? null,
          weight: boxWeight ?? null,
          type: "general",
        } as any);
        // 同步 arrivedBoxesJson
        await syncArrivedBoxesJson(id);
      }
      await createActivityLog({
        action: "CREATE_PACKAGE",
        targetId: String(id),
        details: JSON.stringify({ trackingNumber: input.trackingNumber, userId: input.userId }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });

      // 如果管理端直接新增包裹且狀態為 RECEIVED，則推播通知客戶（包裹已入庫）
      console.log(`[LINE Push Debug] create: status=${input.status}, userId=${input.userId}`);
      if (input.status === "RECEIVED" && input.userId && input.userId !== 0) {
        try {
          const user = await getUserById(input.userId);
          console.log(`[LINE Push Debug] getUserById(${input.userId}):`, user ? `found, lineUserId=${user.lineUserId ?? 'NULL'}` : 'NOT FOUND');
          if (user?.lineUserId) {
            console.log(`[LINE Push Debug] Sending package_received push to lineUserId=${user.lineUserId}`);
            const siteUrl = await getSiteUrl();
            const pushResult = await sendLinePush({
              lineUserId: user.lineUserId,
              event: "package_received",
              userId: input.userId,
              message: `📦 包裹已入庫\n\n物流單號：${input.trackingNumber}${input.productName ? `\n商品：${input.productName}` : ""}\n狀態：已入庫，等待您安排集運`,
              actionUrl: siteUrl ? `${siteUrl}/dashboard/packages` : "https://run-piggy.com/dashboard/packages",
            });
            console.log(`[LINE Push Debug] sendLinePush result: ${pushResult}`);
          } else {
            console.log(`[LINE Push Debug] Skipping push: user ${input.userId} has no lineUserId`);
          }
        } catch (err) {
          logger.error("LINE Push", "Failed to send package_received push on create", err);
          console.error("[LINE Push Debug] Exception:", err);
        }
      } else {
        console.log(`[LINE Push Debug] Skipping push: status=${input.status}, userId=${input.userId} (condition not met)`);
      }

      return { success: true, id };
    }),

  update: adminProcedure
    .input(
      z.object({
        id: z.number(),
        warehouseId: warehouseIdSchema.optional(),
        userId: z.number().optional(),
        trackingNumber: z.string().optional(),
        productName: z.string().optional(),
        quantity: z.number().optional(),
        note: z.string().optional(),
        productUrl: z.string().optional(),
        modelNumber: z.string().optional(),
        spec: z.string().optional(),
        status: z.string().optional(),
        warehouseRemark: z.string().optional(),
        warehouseImages: z.array(z.string()).optional(),
        warehouseThumbnails: z.array(z.string()).optional(),
        arrivedBoxesJson: z.any().optional(),
        totalCalculatedFee: z.number().optional(),
        exceptionStatus: z.string().optional(),
        exceptionNote: z.string().optional(),
        billingCategory: z.string().min(1).max(64).optional(),
        ownerChangeReason: z.string().trim().min(1).max(500).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { id, warehouseId, ownerChangeReason, ...data } = input;
      if (data.productUrl) data.productUrl = normalizeUrl(data.productUrl);
      const pkgBefore = await getPackageById(id);
      if (!pkgBefore) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
      assertSourcePackagePatch(pkgBefore, { ...data, ...(warehouseId !== undefined ? { warehouseId } : {}) });
      const isOwnerCorrection = data.userId !== undefined && data.userId !== pkgBefore.userId;
      if (isOwnerCorrection) {
        if (!ownerChangeReason?.trim()) throw new TRPCError({ code: "BAD_REQUEST", message: "更正歸戶時必須填寫原因，並以會員編號或姓名搜尋確認會員" });
        const targetUser = await getUserById(data.userId!);
        if (!targetUser) throw new TRPCError({ code: "NOT_FOUND", message: "找不到指定會員，請以會員編號或姓名重新搜尋" });
      }
      if (data.billingCategory) await assertConfiguredBillingCategory(data.billingCategory);
      const wasNotReceived = pkgBefore?.status !== "RECEIVED";
      if (data.status === "RECEIVED" || data.status === "ARRIVED" || warehouseId !== undefined) {
        await updatePackageAtWarehouse(id, warehouseId, data, ctx.user);
      } else {
        await updateAdminPackageSourceSafe(id, data);
      }
      // 若更新了 billingCategory，同步更新所有分箱的 type
      if (data.billingCategory) {
        const boxes = await listPackageBoxes(id);
        for (const box of boxes) {
          await updatePackageBox(box.id, { type: data.billingCategory } as any);
        }
        if (boxes.length > 0) {
          await syncArrivedBoxesJson(id);
        }
      }
      await createActivityLog({
        action: "UPDATE_PACKAGE",
        targetId: String(id),
        details: JSON.stringify({ ...data, ownerChangeReason: isOwnerCorrection ? ownerChangeReason?.trim() : undefined }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      const notifyUserId = data.userId ?? pkgBefore?.userId;
      if (data.status === "RECEIVED" && wasNotReceived && notifyUserId && notifyUserId !== 0) {
        try {
          const user = await getUserById(notifyUserId);
          if (user?.lineUserId) {
            const trackingNo = pkgBefore?.trackingNumber || `#${id}`;
            const productName = pkgBefore?.productName || "";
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
          logger.error("LINE Push", "Failed to send package_received push", err);
        }
      }
      return { success: true };
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const pkg = await getPackageById(input.id);
      if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
      if (pkg.shipmentId)
        throw new TRPCError({ code: "BAD_REQUEST", message: "已加入集運單的包裹請先從集運單中移除" });
      await deletePackageSourceSafe(input.id);
      await createActivityLog({
        action: "DELETE_PACKAGE",
        targetId: String(input.id),
        details: JSON.stringify({
          trackingNumber: pkg.trackingNumber,
          status: pkg.status,
          userId: pkg.userId,
        }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true };
    }),

  batchUpdateStatus: adminProcedure
    .input(
      z.object({
        ids: z.array(z.number()).min(1).max(500),
        status: z.string(),
        warehouseId: warehouseIdSchema.optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const pkgs = await getPackagesByIds(input.ids);
      let updated = 0;
      const isWarehouseReceive = ["RECEIVED", "ARRIVED"].includes(input.status) || input.warehouseId !== undefined;
      if (isWarehouseReceive) await updatePackagesAtWarehouse(input.ids, input.warehouseId, { status: input.status }, ctx.user);
      for (const pkg of pkgs) {
        const wasNotReceived = pkg.status !== "RECEIVED";
        if (!isWarehouseReceive) await updateAdminPackageSourceSafe(pkg.id, { status: input.status });
        updated++;
        if (input.status === "RECEIVED" && wasNotReceived && pkg.userId) {
          try {
            const user = await getUserById(pkg.userId);
            if (user?.lineUserId) {
              const trackingNo = pkg.trackingNumber || `#${pkg.id}`;
              const productName = pkg.productName || "";
              const siteUrl = await getSiteUrl();
              await sendLinePush({
                lineUserId: user.lineUserId,
                event: "package_received",
                userId: pkg.userId,
                message: `📦 包裹已入庫\n\n物流單號：${trackingNo}${productName ? `\n商品：${productName}` : ""}\n狀態：已入庫，等待您安排集運`,
                actionUrl: siteUrl ? `${siteUrl}/dashboard/packages` : "https://run-piggy.com/dashboard/packages",
              });
            }
          } catch (err) {
            logger.error("LINE Push", "Failed to send package_received push", err);
          }
        }
      }
      await createActivityLog({
        action: "BATCH_UPDATE_PACKAGE_STATUS",
        targetId: String(input.ids.length) + "_packages",
        details: JSON.stringify({ ids: input.ids, count: updated, status: input.status }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true, updated };
    }),

  batchDelete: adminProcedure
    .input(z.object({ ids: z.array(z.number()).min(1).max(500) }))
    .mutation(async ({ ctx, input }) => {
      const pkgs = await getPackagesByIds(input.ids);
      let deleted = 0;
      const skipped: number[] = [];
      for (const pkg of pkgs) {
        if (pkg.shipmentId || hasPackageSource(pkg)) {
          skipped.push(pkg.id);
          continue;
        }
        await deletePackageSourceSafe(pkg.id);
        deleted++;
      }
      await createActivityLog({
        action: "BATCH_DELETE_PACKAGES",
        targetId: String(input.ids.length) + "_packages",
        details: JSON.stringify({ ids: input.ids, deleted, skipped: skipped.length }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true, deleted, skipped: skipped.length };
    }),

  boxes: router({
    list: adminProcedure
      .input(z.object({ packageId: z.number() }))
      .query(({ input }) => listPackageBoxes(input.packageId)),

    create: adminProcedure
      .input(
        z.object({
          packageId: z.number(),
          boxNumber: z.number().min(1).optional(),
          length: z.number().positive().optional(),
          width: z.number().positive().optional(),
          height: z.number().positive().optional(),
          weight: z.number().positive().optional(),
          type: z.string().max(64).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const existingBoxes = await listPackageBoxes(input.packageId);
        const boxNumber = input.boxNumber ?? existingBoxes.length + 1;
        const type = await resolveBoxType(input.packageId, input.type);
        const id = await createPackageBox({ ...input, boxNumber, type } as any);
        // 同步 arrivedBoxesJson（含 CBM 計算）
        await syncArrivedBoxesJson(input.packageId);
        await createActivityLog({
          action: "CREATE_BOX",
          targetId: String(input.packageId),
          details: JSON.stringify({ boxNumber }),
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true, id };
      }),

    update: adminProcedure
      .input(
        z.object({
          id: z.number(),
          packageId: z.number(), // 需要 packageId 才能同步 arrivedBoxesJson
          length: z.number().positive().optional(),
          width: z.number().positive().optional(),
          height: z.number().positive().optional(),
          weight: z.number().positive().optional(),
          type: z.string().max(64).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const { id, packageId, ...data } = input;
        const type = await resolveBoxType(packageId, data.type);
        await updatePackageBox(id, { ...data, type } as any);
        // 同步 arrivedBoxesJson（含 CBM 計算）
        await syncArrivedBoxesJson(packageId);
        await createActivityLog({
          action: "UPDATE_BOX",
          targetId: String(id),
          details: JSON.stringify(data),
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),

    delete: adminProcedure
      .input(z.object({ id: z.number(), packageId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deletePackageBox(input.id);
        // 同步 arrivedBoxesJson（含 CBM 計算）
        await syncArrivedBoxesJson(input.packageId);
        await createActivityLog({
          action: "DELETE_BOX",
          targetId: String(input.id),
          details: "",
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),
  }),

  reviewClaim: adminProcedure
    .input(
      z.object({
        packageId: z.number(),
        billingCategory: z.string().min(1).max(64),
        action: z.enum(["approve", "reject"]),
        rejectReason: z.string().max(500).optional(),
      }).superRefine((value, refinementCtx) => {
        if (value.action === "reject" && !value.rejectReason?.trim()) {
          refinementCtx.addIssue({ code: z.ZodIssueCode.custom, path: ["rejectReason"], message: "駁回時必須填寫要求客戶補充的原因" });
        }
      })
    )
    .mutation(async ({ ctx, input }) => {
      const pkg = await getPackageById(input.packageId);
      if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
      if (pkg.status !== "PENDING_REVIEW")
        throw new TRPCError({ code: "BAD_REQUEST", message: "此包裹不在待審核狀態" });
      if (input.action === "approve") {
        await assertConfiguredBillingCategory(input.billingCategory);
        await updateAdminPackageSourceSafe(input.packageId, {
          billingCategory: input.billingCategory,
          status: "ARRIVED",
          claimReviewStatus: "approved",
        });
        // 同步更新所有分箱的 type，確保計費邏輯使用正確費率
        const existingBoxes = await listPackageBoxes(input.packageId);
        for (const box of existingBoxes) {
          await updatePackageBox(box.id, { type: input.billingCategory } as any);
        }
        if (existingBoxes.length > 0) {
          await syncArrivedBoxesJson(input.packageId);
        }
        await createActivityLog({
          action: "APPROVE_CLAIM_REVIEW",
          targetId: String(input.packageId),
          details: JSON.stringify({ billingCategory: input.billingCategory }),
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        try {
          const user = await getUserById(pkg.userId);
          if (user?.lineUserId) {
            await sendLinePush({
              lineUserId: user.lineUserId,
              event: "claim_review_approved",
              userId: pkg.userId,
              message: `✅ 包裹認領審核通過\n\n物流單號：${pkg.trackingNumber}\n計費類型已確認，包裹已到倉，可安排集運單`,
              actionUrl: "/dashboard/packages",
            });
          }
        } catch {}
      } else {
        await updateAdminPackageSourceSafe(input.packageId, {
          status: "PENDING_INFO",
          claimReviewStatus: "rejected",
          exceptionNote: input.rejectReason?.trim(),
        });
        await createActivityLog({
          action: "REJECT_CLAIM_REVIEW",
          targetId: String(input.packageId),
          details: JSON.stringify({ reason: input.rejectReason }),
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        try {
          const user = await getUserById(pkg.userId);
          if (user?.lineUserId) {
            await sendLinePush({
              lineUserId: user.lineUserId,
              event: "claim_review_rejected",
              userId: pkg.userId,
              message: `⚠️ 包裹認領審核需修正\n\n物流單號：${pkg.trackingNumber}\n${input.rejectReason ? `原因：${input.rejectReason}\n` : ""}請重新補充商品資訊`,
              actionUrl: "/dashboard/packages",
            });
          }
        } catch {}
      }
      return { success: true };
    }),

    listPendingReview: adminProcedure.query(() => listPendingReviewPackages()),

  /**
   * 搜尋用戶（供指派歸戶下拉選單使用）
   * 支援依姓名、Email、會員編號搜尋，回傳最多 10 筆
   */
  searchUsers: adminProcedure
    .input(z.object({ keyword: z.string().min(1) }))
    .query(async ({ input }) => {
      const result = await listUsers({ page: 1, limit: 10, search: input.keyword });
      return result.data.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        memberNo: u.memberNo,
        lineUserId: u.lineUserId,
      }));
    }),

  /**
   * 指派包裹歸戶到指定用戶，並透過 LINE 通知用戶包裹已入庫
   * - 允許對任何狀態的包裹指派（包含 UNCLAIMED、RECEIVED 等）
   * - 指派後 status 自動設為 RECEIVED
   * - 若目標用戶有綁定 LINE，自動推播「包裹已入庫」通知
   */
  assignUser: adminProcedure
    .input(z.object({
      packageId: z.number(),
      userId: z.number(),
      warehouseId: warehouseIdSchema.optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const pkg = await getPackageById(input.packageId);
      if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
      if (pkg.shipmentId) throw new TRPCError({ code: "BAD_REQUEST", message: "包裹已加入集運單，無法直接重新歸戶" });
      assertSourcePackagePatch(pkg, { userId: input.userId });
      const targetUser = await getUserById(input.userId);
      if (!targetUser) throw new TRPCError({ code: "NOT_FOUND", message: "用戶不存在" });

      // 更新包裹的 userId 和 status
      await updatePackageAtWarehouse(input.packageId, input.warehouseId, {
        userId: input.userId,
        status: "RECEIVED",
      }, ctx.user);

      await createActivityLog({
        action: "ASSIGN_PACKAGE_USER",
        targetId: String(input.packageId),
        details: JSON.stringify({
          trackingNumber: pkg.trackingNumber,
          fromUserId: pkg.userId,
          toUserId: input.userId,
          toUserName: targetUser.name,
          toUserMemberNo: targetUser.memberNo,
        }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });

      // LINE 通知目標用戶
      if (targetUser.lineUserId) {
        try {
          const trackingNo = pkg.trackingNumber || `#${input.packageId}`;
          const productName = pkg.productName || "";
          const siteUrl = await getSiteUrl();
          await sendLinePush({
            lineUserId: targetUser.lineUserId,
            event: "package_received",
            userId: input.userId,
            message: `📦 包裹已入庫\n\n物流單號：${trackingNo}${productName ? `\n商品：${productName}` : ""}\n狀態：已入庫，等待您安排集運`,
            actionUrl: siteUrl ? `${siteUrl}/dashboard/packages` : "https://run-piggy.com/dashboard/packages",
          });
        } catch (err) {
          logger.error("LINE Push", "Failed to send package_received push on assignUser", err);
        }
      }

      return { success: true, lineNotified: !!targetUser.lineUserId };
    }),

  // 商品連結一覽：列出所有有填寫 productUrl 的包裹
  listWithUrl: adminProcedure
    .input(z.object({
      page: z.number().min(1).default(1),
      limit: z.number().min(1).max(100).default(50),
      search: z.string().optional(),
    }))
    .query(({ input }) => listPackagesWithUrl(input)),
});

/**
 * 同步 arrivedBoxesJson：從 package_boxes 表讀取所有分箱，
 * 重新計算並寫入 packages.arrivedBoxesJson，確保資料一致性。
 * 在 create 程序建立分箱後立即呼叫，避免管理員需要手動「編輯→儲存」才能看到分箱資訊。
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
  await updateAdminPackageSourceSafe(packageId, { arrivedBoxesJson });
}
