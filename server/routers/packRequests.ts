import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { adminProcedure, protectedProcedure, router } from "../_core/trpc";
import {
  createPackRequest,
  listPackRequests,
  getPackRequestById,
  updatePackRequest,
  getUserPackRequests,
  createActivityLog,
  createNotification,
  getPackageById,
} from "../db";

export const packRequestsRouter = router({
  // User: Submit a merge pack request
  create: protectedProcedure
    .input(z.object({
      packageIds: z.array(z.number()).min(2, "至少選擇 2 個包裹"),
      note: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      // Validate all packages belong to this user and are in a valid status
      for (const pkgId of input.packageIds) {
        const pkg = await getPackageById(pkgId);
        if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: `包裹 ID:${pkgId} 不存在` });
        if (pkg.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "無權操作此包裹" });
        if (pkg.shipmentId) throw new TRPCError({ code: "BAD_REQUEST", message: `包裹 "${pkg.productName}" 已加入集運單，無法合併` });
        if (pkg.status !== "ARRIVED" && pkg.status !== "IN_TRANSIT") {
          throw new TRPCError({ code: "BAD_REQUEST", message: `包裹 "${pkg.productName}" 狀態不允許合併打包` });
        }
      }

      const id = await createPackRequest({
        userId: ctx.user.id,
        packageIds: input.packageIds,
        note: input.note,
      });

      await createActivityLog({
        action: "CREATE_PACK_REQUEST",
        targetId: String(id),
        details: `用戶提交合併打包申請，包含 ${input.packageIds.length} 個包裹`,
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });

      return { id };
    }),

  // User: List my pack requests
  myRequests: protectedProcedure
    .query(({ ctx }) => getUserPackRequests(ctx.user.id)),

  // User: Cancel a pending request
  cancel: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const req = await getPackRequestById(input.id);
      if (!req) throw new TRPCError({ code: "NOT_FOUND" });
      if (req.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
      if (req.status !== "pending") throw new TRPCError({ code: "BAD_REQUEST", message: "只能取消待處理的申請" });
      await updatePackRequest(input.id, { status: "cancelled" });
      return { success: true };
    }),

  // Admin: List all pack requests
  list: adminProcedure
    .input(z.object({
      page: z.number().default(1),
      limit: z.number().default(20),
      status: z.string().optional(),
    }))
    .query(({ input }) => listPackRequests(input)),

  // Admin: Get single pack request detail
  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const req = await getPackRequestById(input.id);
      if (!req) throw new TRPCError({ code: "NOT_FOUND" });
      // Fetch package details for each packageId
      const packageDetails = await Promise.all(
        (req.packageIds as number[]).map(async (pkgId) => {
          const pkg = await getPackageById(pkgId);
          return pkg;
        })
      );
      return { ...req, packages: packageDetails.filter(Boolean) };
    }),

  // Admin: Update pack request status
  updateStatus: adminProcedure
    .input(z.object({
      id: z.number(),
      status: z.enum(["approved", "processing", "completed", "rejected"]),
      adminNote: z.string().optional(),
      resultShipmentId: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const req = await getPackRequestById(input.id);
      if (!req) throw new TRPCError({ code: "NOT_FOUND" });

      // 狀態機驗證：只允許合法的狀態轉換
      const VALID_TRANSITIONS: Record<string, string[]> = {
        pending:    ["approved", "rejected"],
        approved:   ["processing", "completed", "rejected"],
        processing: ["completed", "rejected"],
        completed:  [],  // 終態狀態
        rejected:   [],  // 終態狀態
        cancelled:  [],  // 終態狀態
      };
      const allowed = VALID_TRANSITIONS[req.status] ?? [];
      if (!allowed.includes(input.status)) {
        const statusLabelsMap: Record<string, string> = {
          pending: "待處理", approved: "已核准", processing: "處理中",
          completed: "已完成", rejected: "已拒絕", cancelled: "已取消",
        };
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `無法從「${statusLabelsMap[req.status] || req.status}」轉換為「${statusLabelsMap[input.status] || input.status}」`,
        });
      }

      await updatePackRequest(input.id, {
        status: input.status,
        adminNote: input.adminNote,
        processedBy: ctx.user.id,
        processedAt: new Date(),
        resultShipmentId: input.resultShipmentId,
      });

      // Notify the user
      const statusLabels: Record<string, string> = {
        approved: "已核准",
        processing: "處理中",
        completed: "已完成",
        rejected: "已拒絕",
      };

      await createNotification({
        userId: req.userId,
        title: "合併打包申請更新",
        message: `您的合併打包申請 #${input.id} 狀態已更新為「${statusLabels[input.status]}」${input.adminNote ? `，備註：${input.adminNote}` : ""}`,
        type: "SYSTEM",
      });

      await createActivityLog({
        action: "UPDATE_PACK_REQUEST",
        targetId: String(input.id),
        details: `更新合併打包申請狀態為 ${input.status}`,
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });

      return { success: true };
    }),
});
