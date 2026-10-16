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
  createPackage, getPackageById, listPackagesByUser, updatePackage, deletePackage,
  searchUnclaimedPackages, claimPackage, getAdminUsersWithLine,
} from "../db";
import { nanoid } from "nanoid";
import { sendLinePush, getSiteUrl } from "../linePush";

export const packagesRouter = router({
  list: protectedProcedure
    .input(z.object({ status: z.string().optional(), page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), noShipment: z.boolean().optional() }))
    .query(({ ctx, input }) => listPackagesByUser(ctx.user.id, input)),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const pkg = await getPackageById(input.id);
      if (!pkg || pkg.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
      return pkg;
    }),

  create: protectedProcedure
    .input(
      z.object({
        trackingNumber: z.string().max(128).default(""),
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
      const trackingNo = input.trackingNumber?.trim() || `PRE-${nanoid(10)}`;
      const id = await createPackage({
        trackingNumber: trackingNo,
        productName: input.productName ?? "未命名商品",
        quantity: input.quantity,
        note: input.remark,
        productUrl: normalizeUrl(input.productUrl),
        modelNumber: input.modelNumber,
        spec: input.spec,
        productImages: input.productImages,
        userId: ctx.user.id,
        status: "PENDING",
      });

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

      return { id };
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        trackingNumber: z.string().max(128).optional(),
        productName: z.string().max(256).optional(),
        productUrl: z.string().max(512).optional(),
        quantity: z.number().int().min(1).optional(),
        modelNumber: z.string().max(128).optional(),
        spec: z.string().max(256).optional(),
        productImages: z.array(z.string().url("商品照片網址格式無效")).min(1, "至少需要 1 張商品照片").max(5, "商品照片最多 5 張").optional(),
        note: z.string().max(500).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const pkg = await getPackageById(input.id);
      if (!pkg || pkg.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
      if (pkg.shipmentId) throw new TRPCError({ code: "BAD_REQUEST", message: "已加入集運單的包裹無法修改" });
      const { id, ...data } = input;
      if (pkg.status !== "PENDING" && pkg.status !== "RECEIVED") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "此包裹目前無法由會員修改" });
      }
      if (pkg.status === "RECEIVED") {
        const receivedAllowedFields = new Set(["productUrl", "productImages"]);
        if (Object.keys(data).some((key) => !receivedAllowedFields.has(key))) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "已入庫包裹僅可補交商品照片與商品連結" });
        }
        if (!data.productImages?.length) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "已入庫包裹補交時至少需要保留 1 張商品照片" });
        }
      }
      if (data.productUrl) data.productUrl = normalizeUrl(data.productUrl);
      await updatePackage(id, data as any);
      return { success: true };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const pkg = await getPackageById(input.id);
      if (!pkg || pkg.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
      if (pkg.shipmentId) throw new TRPCError({ code: "BAD_REQUEST", message: "已加入集運單的包裹無法刪除" });
      if (pkg.status !== "PENDING") throw new TRPCError({ code: "FORBIDDEN", message: "僅待入庫狀態的包裹可由客戶刪除，其他狀態請聯繫管理員處理" });
      await deletePackage(input.id);
      return { success: true };
    }),

  searchUnclaimed: protectedProcedure
    .input(z.object({ trackingNumber: z.string().min(1).max(128) }))
    .query(({ input }) => searchUnclaimedPackages(input.trackingNumber)),

  batchCreate: protectedProcedure
    .input(
      z.object({
        packages: z.array(
          z.object({
            trackingNumber: z.string().max(128).default(""),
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
      const ids: number[] = [];
      for (const pkg of input.packages) {
        const trackingNo = pkg.trackingNumber?.trim() || `PRE-${nanoid(10)}`;
        const id = await createPackage({
          trackingNumber: trackingNo,
          productName: pkg.productName ?? "未命名商品",
          quantity: pkg.quantity,
          note: pkg.remark,
          productUrl: normalizeUrl(pkg.productUrl),
          modelNumber: pkg.modelNumber,
          spec: pkg.spec,
          productImages: pkg.productImages,
          userId: ctx.user.id,
          status: "PENDING",
        });
        ids.push(id);
      }
      return { ids, count: ids.length };
    }),

  claim: protectedProcedure
    .input(z.object({ packageId: z.number(), origin: z.string().optional() }))
    .mutation(async ({ ctx, input }) => {
      const pkg = await getPackageById(input.packageId);
      if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
      if (pkg.userId !== 0) throw new TRPCError({ code: "BAD_REQUEST", message: "此包裹已被認領" });
      // 條件式更新同時取得所有權；避免兩位客戶併發認領時，後到請求被誤報為成功。
      const claimed = await claimPackage(input.packageId, ctx.user.id);
      if (!claimed) {
        throw new TRPCError({ code: "CONFLICT", message: "此包裹剛被其他會員認領，請重新搜尋" });
      }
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
              message: adminMsg,
              actionUrl: `${siteBaseUrl}/admin/unclaimed`,
            }).catch(err => console.error("[LINE Push] Admin claim notify failed:", err));
          }
        }
      } catch (err) {
        console.error("[LINE Push] Admin claim notify error:", err);
      }
      return { success: true };
    }),

  submitClaimInfo: protectedProcedure
    .input(z.object({
      packageId: z.number(),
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
      if (pkg.status !== "PENDING_INFO") throw new TRPCError({ code: "BAD_REQUEST", message: "此包裹無需補充資訊" });
      const productUrl = normalizeUrl(input.productUrl);
      if (!input.productImages?.length && !productUrl) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "請至少提供 1 張商品照片或商品連結，供報關與計價確認" });
      }
      await updatePackage(input.packageId, {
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
        exceptionNote: null,
      });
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
              message: adminMsg,
              actionUrl: `${siteBaseForInfo}/admin/unclaimed`,
            }).catch(err => console.error("[LINE Push] Admin claim info notify failed:", err));
          }
        }
      } catch (err) {
        console.error("[LINE Push] Admin claim info notify error:", err);
      }
      return { success: true };
    }),
});
