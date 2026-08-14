import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { adminProcedure, protectedProcedure, router } from "../_core/trpc";
import {
  listPackageBoxes,
  createPackageBox,
  updatePackageBox,
  deletePackageBox,
  getPackageBoxesSummary,
  getPackageById,
  updatePackage,
  createActivityLog,
  getUserById,
  getUserAdminRoles,
} from "../db";
import { sendLinePush, getSiteUrl } from "../linePush";
import { ENV } from "../_core/env";

async function assertCanReadPackageBoxes(user: { id: number; role: string; email?: string | null }, packageId: number) {
  const pkg = await getPackageById(packageId);
  if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
  if (pkg.userId === user.id) return;
  const isAdmin = user.role === "admin" || (user.email && user.email === ENV.adminEmail) || (await getUserAdminRoles(user.id)).length > 0;
  if (!isAdmin) throw new TRPCError({ code: "FORBIDDEN", message: "無權限查看此包裹分箱資料" });
}

export const packageBoxesRouter = router({
  // List boxes for a package (both admin and user can view)
  list: protectedProcedure
    .input(z.object({ packageId: z.number() }))
    .query(async ({ ctx, input }) => {
      await assertCanReadPackageBoxes(ctx.user, input.packageId);
      return listPackageBoxes(input.packageId);
    }),

  // Get summary (total boxes, weight, cbm) for a package
  summary: protectedProcedure
    .input(z.object({ packageId: z.number() }))
    .query(async ({ ctx, input }) => {
      await assertCanReadPackageBoxes(ctx.user, input.packageId);
      return getPackageBoxesSummary(input.packageId);
    }),

  // Admin: Add a box to a package
  create: adminProcedure
    .input(z.object({
      packageId: z.number(),
      boxNumber: z.number().min(1).default(1),
      length: z.number().positive().optional(),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
      weight: z.number().positive().optional(),
      type: z.string().default("general"),
      remark: z.string().optional(),
      warehouseImages: z.array(z.string()).optional(), // 入庫照片（合並至包裹的 warehouseImages）
    }))
    .mutation(async ({ ctx, input }) => {
      const { warehouseImages: newImages, ...boxInput } = input;
      const id = await createPackageBox(boxInput);
      // Update package totals from boxes
      await syncPackageTotals(input.packageId);
      // Merge new warehouseImages into package's existing warehouseImages
      if (newImages && newImages.length > 0) {
        const pkg = await getPackageById(input.packageId);
        const existing: string[] = (pkg?.warehouseImages as string[] | null) ?? [];
        const merged = [...existing, ...newImages];
        await updatePackage(input.packageId, { warehouseImages: merged } as any);
      }
      await createActivityLog({
        action: "CREATE_PACKAGE_BOX",
        targetId: String(input.packageId),
        details: `新增分箱 #${input.boxNumber}：${input.length || 0}x${input.width || 0}x${input.height || 0}cm, ${input.weight || 0}kg${newImages?.length ? `, 上傳${newImages.length}張入庫照片` : ""}`,
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { id };
    }),

  // Admin: Update a box
  update: adminProcedure
    .input(z.object({
      id: z.number(),
      packageId: z.number(),
      boxNumber: z.number().min(1).optional(),
      length: z.number().positive().optional(),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
      weight: z.number().positive().optional(),
      type: z.string().optional(),
      remark: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const { id, packageId, ...data } = input;
      await updatePackageBox(id, data);
      await syncPackageTotals(packageId);
      await createActivityLog({
        action: "UPDATE_PACKAGE_BOX",
        targetId: String(packageId),
        details: `更新分箱 ID:${id}`,
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true };
    }),

  // Admin: Delete a box
  delete: adminProcedure
    .input(z.object({ id: z.number(), packageId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await deletePackageBox(input.id);
      await syncPackageTotals(input.packageId);
      await createActivityLog({
        action: "DELETE_PACKAGE_BOX",
        targetId: String(input.packageId),
        details: `刪除分箱 ID:${input.id}`,
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true };
    }),
});

// Sync package totals from its boxes
async function syncPackageTotals(packageId: number) {
  const pkgBefore = await getPackageById(packageId);
  const wasNotReceived = pkgBefore?.status !== "RECEIVED";

  const boxes = await listPackageBoxes(packageId);
  // Build arrivedBoxesJson from boxes
  const arrivedBoxesJson = boxes.map(b => ({
    boxNumber: b.boxNumber,
    length: b.length,
    width: b.width,
    height: b.height,
    weight: b.weight,
    cbm: b.cbm,
    type: b.type || "general",
  }));
  // Update package with box data and auto-set status to RECEIVED when boxes exist
  const updateData: Record<string, any> = { arrivedBoxesJson };
  if (boxes.length > 0) {
    updateData.status = "RECEIVED";
  }
  await updatePackage(packageId, updateData as any);

  // Send LINE push when package first becomes RECEIVED (入庫通知)
  if (boxes.length > 0 && wasNotReceived && pkgBefore?.userId) {
    try {
      const user = await getUserById(pkgBefore.userId);
      if (user?.lineUserId) {
        const trackingNo = pkgBefore.trackingNumber || `#${packageId}`;
        const productName = pkgBefore.productName || "";
        const siteUrl = await getSiteUrl();
        await sendLinePush({
          lineUserId: user.lineUserId,
          event: "package_received",
          userId: pkgBefore.userId,
          message: `📦 包裹已入庫\n\n物流單號：${trackingNo}${productName ? `\n商品：${productName}` : ""}\n狀態：已入庫，等待您安排集運`,
          actionUrl: siteUrl ? `${siteUrl}/dashboard/packages` : "https://run-piggy.com/dashboard/packages",
        });
      }
    } catch (err) {
      console.error("[LINE Push] Failed to send package_received push:", err);
    }
  }
}
