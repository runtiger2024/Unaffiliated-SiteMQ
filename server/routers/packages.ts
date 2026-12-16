import { z } from "zod";

/** Ensure a URL has an http/https protocol prefix before persisting to DB. */
function normalizeUrl(url: string | null | undefined): string | undefined {
  if (!url) return url ?? undefined;
  if (/^https?:\/\//i.test(url)) return url;
  return `https://${url}`;
}
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import {
  getPackageById, listPackagesByUser,
  searchUnclaimedPackages, claimPackage, getAdminUsersWithLine,
} from "../db";
import { nanoid } from "nanoid";
import { sendLinePush, getSiteUrl } from "../linePush";
import { enrichPackageWarehouseIdentity } from "../services/warehouseIcons";
import { getDb } from "../db";
import { createPackagesWithWarehouse } from "../services/warehouses";
import { warehouseIdSchema } from "../../shared/warehouse";
import { deletePackageSourceSafe, hasPackageSource, updateMemberClaimInfoSourceSafe, updateMemberPackageSourceSafe } from "../services/packageSourceSafety";

import { operationKeySchema,claimRequestIdSchema,revisionSchema,offsetIsoSchema,packageSearchFields,assertDateRange,customerPackage } from '../../shared/packageSupplement';
import { canonicalRequestHash,getOperationResult } from '../services/operationReceipts';
import { recordFirstPrealert } from '../services/memberOnboarding';
import { requestMemberClaim, submitMemberClaim } from '../services/claimQueue';
export const packagesRouter = router({
  list: protectedProcedure
    .input(z.object({ status: z.string().optional(), page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), noShipment: z.boolean().optional(), quickFilter: z.enum(["pending_info", "ready_to_ship", "pending_receipt", "received"]).optional(),...packageSearchFields }).refine(assertDateRange,"日期範圍無效"))
    .query(async ({ ctx, input }) => {const result=await listPackagesByUser(ctx.user.id,input);return {...result,data:await enrichPackageWarehouseIdentity(await getDb(), result.data.map(customerPackage))};}),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const pkg = await getPackageById(input.id);
      if (!pkg || pkg.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
      const [result] = await enrichPackageWarehouseIdentity(await getDb(), [customerPackage(pkg)]);
      return { ...result, shelfLocation: pkg.shelfLocation };
    }),

  create: protectedProcedure
    .input(
      z.object({
        operationKey:operationKeySchema.optional(),
        trackingNumber: z.string().max(128).default(""),
        warehouseId: warehouseIdSchema.optional(),
        productName: z.string().max(256).optional(),
        productUrl: z.string().max(512).optional(),
        quantity: z.number().int().min(1).default(1),
        modelNumber: z.string().max(128).optional(),
        spec: z.string().max(256).optional(),
        productImages: z.array(z.string().url("商品照片網址格式無效")).min(1, "預報包裹至少需要 1 張商品照片，供報關與確認計價類別").max(5, "商品照片最多 5 張"),
        remark: z.string().max(500).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if(!input.operationKey)throw new TRPCError({code:'PRECONDITION_REQUIRED',message:'請更新應用程式後重新操作'});
      const {operationKey,...payload}=input;
      const operation={actorId:ctx.user.id,kind:'package_create' as const,key:operationKey,hash:canonicalRequestHash(payload),replayed:false};
      const trackingNo = input.trackingNumber?.trim() || `PRE-${nanoid(10)}`;
      const [id] = await createPackagesWithWarehouse([{
        trackingNumber: trackingNo,
        warehouseId: input.warehouseId,
        productName: input.productName ?? "未命名商品",
        quantity: input.quantity,
        note: input.remark,
        productUrl: normalizeUrl(input.productUrl),
        modelNumber: input.modelNumber,
        spec: input.spec,
        productImages: input.productImages,
        userId: ctx.user.id,
        status: "PENDING",
      }],operation);
      if(operation.replayed)return {id,replayed:true};
      try{await recordFirstPrealert(ctx.user.id);}catch{}
      // 推播通知管理員：客戶預報包裹
      try {
        const admins = await getAdminUsersWithLine();
        const productName = input.productName ?? "未命名商品";
        const msg = [
          `📋 客戶預報包裹`,
          `會員：${ctx.user.name ?? ctx.user.email ?? `ID:${ctx.user.id}`}`,
          `商品：${productName}`,
          `物流單號：${trackingNo}`,
          `數量：${input.quantity ?? 1}`,
        ].join("\n");
        await Promise.all(
          admins.map((admin) =>
            sendLinePush({
              lineUserId: admin.lineUserId,
              message: msg,
              event: "package_pre_alert_admin",
              userId: ctx.user.id,
              actionUrl: "/admin/packages",
            })
          )
        );
      } catch (e) {
        console.error("[packages.create] LINE push failed:", e);
      }

      return { id,replayed:false };
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        operationKey:operationKeySchema.optional(), expectedUpdatedAt:offsetIsoSchema.optional(),
        trackingNumber: z.string().max(128).optional(),
        productName: z.string().max(256).optional(),
        productUrl: z.string().max(512).optional(),
        quantity: z.number().int().min(1).optional(),
        modelNumber: z.string().max(128).optional(),
        spec: z.string().max(256).optional(),
        productImages: z.array(z.string().url("商品照片網址格式無效")).max(5, "商品照片最多 5 張").optional(),
        note: z.string().max(500).optional(),
      }).strict()
    )
    .mutation(async ({ ctx, input }) => {
      const { id, operationKey,expectedUpdatedAt,...data } = input;
      if(!operationKey||!expectedUpdatedAt)throw new TRPCError({code:'PRECONDITION_REQUIRED',message:'請更新應用程式後重新操作'});
      if (data.productUrl) data.productUrl = normalizeUrl(data.productUrl);
      const result=await updateMemberPackageSourceSafe(id, ctx.user.id, data,{key:operationKey,expectedUpdatedAt,hash:canonicalRequestHash({id,...data,expectedUpdatedAt})});
      return { success: true,...result };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await deletePackageSourceSafe(input.id, ctx.user.id);
      return { success: true };
    }),

  searchUnclaimed: protectedProcedure
    .input(z.object({ trackingNumber: z.string().min(1).max(128) }))
    .query(({ input }) => searchUnclaimedPackages(input.trackingNumber)),

  batchCreate: protectedProcedure
    .input(
      z.object({
        operationKey:operationKeySchema.optional(),
        packages: z.array(
          z.object({
            trackingNumber: z.string().max(128).default(""),
            warehouseId: warehouseIdSchema.optional(),
            productName: z.string().max(256).optional(),
            productUrl: z.string().max(512).optional(),
            quantity: z.number().int().min(1).default(1),
            modelNumber: z.string().max(128).optional(),
            spec: z.string().max(256).optional(),
            productImages: z.array(z.string().url("商品照片網址格式無效")).min(1, "每筆預報包裹至少需要 1 張商品照片").max(5, "商品照片最多 5 張"),
            remark: z.string().max(500).optional(),
          })
        ).min(1).max(20),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if(!input.operationKey)throw new TRPCError({code:'PRECONDITION_REQUIRED',message:'請更新應用程式後重新操作'});
      const operation={actorId:ctx.user.id,kind:'package_batch_create' as const,key:input.operationKey,hash:canonicalRequestHash(input.packages),replayed:false};
      const ids = await createPackagesWithWarehouse(input.packages.map((pkg) => {
        const trackingNo = pkg.trackingNumber?.trim() || `PRE-${nanoid(10)}`;
        return {
          trackingNumber: trackingNo,
          warehouseId: pkg.warehouseId,
          productName: pkg.productName ?? "未命名商品",
          quantity: pkg.quantity,
          note: pkg.remark,
          productUrl: normalizeUrl(pkg.productUrl),
          modelNumber: pkg.modelNumber,
          spec: pkg.spec,
          productImages: pkg.productImages,
          userId: ctx.user.id,
          status: "PENDING",
        };
      }),operation);
      if(!operation.replayed){try{await recordFirstPrealert(ctx.user.id);}catch{}}
      return { ids, count: ids.length,replayed:operation.replayed };
    }),

  claim: protectedProcedure
    .input(z.object({ packageId: z.number().int().positive(), requestId: claimRequestIdSchema.optional(), expectedRevision: revisionSchema.optional(), origin: z.string().optional() }))
    .mutation(async ({ ctx, input }) => {
      const pkg = await getPackageById(input.packageId);
      if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
      if (!input.requestId || input.expectedRevision === undefined) throw new TRPCError({ code: "PRECONDITION_REQUIRED", message: "請更新應用程式後重新操作" });
      const claimed = await requestMemberClaim(ctx.user.id, { packageId: input.packageId, requestId: input.requestId, expectedRevision: input.expectedRevision });
      if (claimed.replayed) return claimed;
      // Notify admins via LINE push
      try {
        const adminUsers = await getAdminUsersWithLine();
        if (adminUsers.length > 0) {
          const customerName = ctx.user.name || ctx.user.openId || "未知會員";
          const adminMsg = [
            `📦 無主包裹認領申請`,
            `追蹤號：${(pkg as any).trackingNumber || input.packageId}`,
            `客戶：${customerName}`,
            `商品：${(pkg as any).productName || "未知"}`,
          ].join("\n");
          const siteBaseUrl = await getSiteUrl();
          for (const admin of adminUsers) {
            sendLinePush({
              lineUserId: admin.lineUserId,
              event: "claim_request_admin",
              userId: admin.id,
              packageId: input.packageId,
              claimActivityId: claimed.activityId,
              message: adminMsg,
              actionUrl: `${siteBaseUrl}/admin/unclaimed`,
            }).catch(err => console.error("[LINE Push] Admin claim notify failed:", err));
          }
        }
      } catch (err) {
        console.error("[LINE Push] Admin claim notify error:", err);
      }
      return claimed;
    }),

  submitClaimInfo: protectedProcedure
    .input(z.object({
      packageId: z.number(),
      requestId:claimRequestIdSchema.optional(),expectedRevision:revisionSchema.optional(),
      productName: z.string().min(1).max(256),
      quantity: z.number().int().min(1),
      productUrl: z.string().max(512).optional(),
      modelNumber: z.string().max(128).optional(),
      spec: z.string().max(512).optional(),
      productImages: z.array(z.string().url("商品照片網址格式無效")).max(5, "商品照片最多 5 張").optional(),
      billingCategory: z.enum(["general", "special_a", "special_b", "special_c", "special_equipment"]),
      note: z.string().max(500).optional(),
      origin: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const pkg = await getPackageById(input.packageId);
      if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
      if (pkg.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "無權限操作此包裹" });
      if(!input.requestId||input.expectedRevision===undefined)throw new TRPCError({code:"PRECONDITION_REQUIRED",message:"請更新應用程式後重新操作"});
      if (hasPackageSource(pkg)) throw new TRPCError({ code: "BAD_REQUEST", message: "採購包裹商品資料請聯絡客服確認" });
      const productUrl = normalizeUrl(input.productUrl);
      if (!input.productImages?.length && !productUrl) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "請至少提供 1 張商品照片或商品連結，供報關與計價確認" });
      }
      const result=await submitMemberClaim(input.packageId, ctx.user.id, {
        productName: input.productName,
        quantity: input.quantity,
        productUrl,
        modelNumber: input.modelNumber,
        spec: input.spec,
        productImages: input.productImages,
        billingCategory: input.billingCategory,
        note: input.note,
        status: "PENDING_REVIEW",
        claimReviewStatus: "pending_review",
      },{requestId:input.requestId,expectedRevision:input.expectedRevision,hash:canonicalRequestHash({...input,origin:undefined})});
      if(result.replayed)return result;
      // Notify admins via LINE push (info submitted, ready for review)
      try {
        const adminUsers = await getAdminUsersWithLine();
        if (adminUsers.length > 0) {
          const customerName = ctx.user.name || ctx.user.openId || "未知會員";
          const billingCategoryMap: Record<string, string> = {
            general: "一般傢俱",
            special_a: "特殊傢俱A",
            special_b: "特殊傢俱B",
            special_c: "特殊傢俱C (電器類)",
            special_equipment: "特殊設備（機械類）",
          };
          const adminMsg = [
            `📦 無主包裹認領資訊已提交`,
            `追蹤號：${(pkg as any).trackingNumber || input.packageId}`,
            `客戶：${customerName}`,
            `商品：${input.productName}`,
            `計費類型：${billingCategoryMap[input.billingCategory] || input.billingCategory}`,
          ].join("\n");
          const siteBaseForInfo = await getSiteUrl();
          for (const admin of adminUsers) {
            sendLinePush({
              lineUserId: admin.lineUserId,
              event: "claim_request_admin",
              userId: admin.id,
              packageId: input.packageId,
              claimActivityId: "activityId" in result && typeof result.activityId === "number" ? result.activityId : undefined,
              message: adminMsg,
              actionUrl: `${siteBaseForInfo}/admin/unclaimed`,
            }).catch(err => console.error("[LINE Push] Admin claim info notify failed:", err));
          }
        }
      } catch (err) {
        console.error("[LINE Push] Admin claim info notify error:", err);
      }
      return result;
    }),
  claimInfoReceipt:protectedProcedure.input(z.object({packageId:z.number().int().positive(),requestId:claimRequestIdSchema}).strict()).query(({ctx,input})=>getOperationResult(ctx.user.id,{kind:"package_claim_info",key:input.requestId,packageId:input.packageId})),
});
