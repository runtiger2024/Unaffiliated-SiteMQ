import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import {
  createPackage, getPackageById, listPackagesByUser, updatePackage, deletePackage,
  searchUnclaimedPackages, claimPackage,
} from "../db";
import { nanoid } from "nanoid";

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
        productImages: z.array(z.string()).optional(),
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
        productUrl: input.productUrl,
        modelNumber: input.modelNumber,
        spec: input.spec,
        productImages: input.productImages,
        userId: ctx.user.id,
        status: "PENDING",
      });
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
        productImages: z.array(z.string()).optional(),
        note: z.string().max(500).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const pkg = await getPackageById(input.id);
      if (!pkg || pkg.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
      if (pkg.shipmentId) throw new TRPCError({ code: "BAD_REQUEST", message: "已加入集運單的包裹無法修改" });
      const { id, ...data } = input;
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
          productUrl: pkg.productUrl,
          modelNumber: pkg.modelNumber,
          spec: pkg.spec,
          userId: ctx.user.id,
          status: "PENDING",
        });
        ids.push(id);
      }
      return { ids, count: ids.length };
    }),

  claim: protectedProcedure
    .input(z.object({ packageId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const pkg = await getPackageById(input.packageId);
      if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
      if (pkg.userId !== 0) throw new TRPCError({ code: "BAD_REQUEST", message: "此包裹已被認領" });
      await claimPackage(input.packageId, ctx.user.id);
      return { success: true };
    }),
});
