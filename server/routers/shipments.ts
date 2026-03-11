import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import {
  createShipment, getShipmentById, listShipmentsByUser, updateShipment,
  getShipmentPackages, updatePackage, listRecipientsByUser,
} from "../db";
import { nanoid } from "nanoid";

export const shipmentsRouter = router({
  list: protectedProcedure
    .input(z.object({ status: z.string().optional(), page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20) }))
    .query(({ ctx, input }) => listShipmentsByUser(ctx.user.id, input)),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const shipment = await getShipmentById(input.id);
      if (!shipment || shipment.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
      const packages = await getShipmentPackages(input.id);
      return { ...shipment, packages };
    }),

  create: protectedProcedure
    .input(
      z.object({
        recipientName: z.string().min(1).max(128),
        phone: z.string().min(1).max(32),
        shippingAddress: z.string().min(1),
        idNumber: z.string().min(1).max(32),
        taxId: z.string().max(32).optional(),
        invoiceTitle: z.string().max(128).optional(),
        note: z.string().max(500).optional(),
        carrierType: z.string().max(32).optional(),
        additionalServices: z.record(z.string(), z.any()).optional(),
        deliveryLocationRate: z.number().optional(),
        deliveryLocationName: z.string().max(64).optional(),
        paymentMethod: z.enum(["TRANSFER", "WALLET"]).optional(),
        packageIds: z.array(z.number()).min(1),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { packageIds, paymentMethod, ...shipmentData } = input;
      const shipmentNo = `SH${Date.now().toString(36).toUpperCase()}${nanoid(4).toUpperCase()}`;
      const id = await createShipment({
        ...shipmentData,
        shipmentNo,
        userId: ctx.user.id,
        status: "AWAITING_REVIEW",
        carrierType: input.carrierType ?? "專車派送",
        additionalServices: input.additionalServices,
        deliveryLocationRate: input.deliveryLocationRate,
        deliveryLocationName: input.deliveryLocationName,
        packageCount: packageIds.length,
      });
      // 將包裹綁定到集運單
      for (const pkgId of packageIds) {
        await updatePackage(pkgId, { shipmentId: id, status: "IN_SHIPMENT" } as any);
      }
      return { id, shipmentNo };
    }),

  cancel: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const shipment = await getShipmentById(input.id);
      if (!shipment || shipment.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
      if (!["AWAITING_REVIEW", "PENDING"].includes(shipment.status)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "此狀態的集運單無法取消" });
      }
      await updateShipment(input.id, { status: "CANCELLED" } as any);
      // 釋放包裹
      const pkgs = await getShipmentPackages(input.id);
      for (const pkg of pkgs) {
        await updatePackage(pkg.id, { shipmentId: null, status: "ARRIVED" } as any);
      }
      return { success: true };
    }),
});
