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
  updatePackage,
  createShipment,
  getUserById,
  listRecipientsByUser,
} from "../db";
import { nanoid } from "nanoid";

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

      // 將包裹標記為 PACKING 狀態，防止在打包審核期間被重複操作
      for (const pkgId of input.packageIds) {
        await updatePackage(pkgId, { status: "PACKING" } as any);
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

      // 退回包裹至 ARRIVED 狀態
      const packageIds = req.packageIds as number[];
      for (const pkgId of packageIds) {
        await updatePackage(pkgId, { status: "ARRIVED" } as any);
      }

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

      const packageIds = req.packageIds as number[];
      let resultShipmentId = input.resultShipmentId;
      let shipmentNo: string | undefined;

      // ═══ 完成：自動建立集運單，將包裹綁定到集運單 ═══
      if (input.status === "completed") {
        // 取得用戶資訊以建立集運單
        const user = await getUserById(req.userId);
        if (!user) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "找不到申請人資訊" });

        // 嘗試取得用戶的預設收件人
        const recipients = await listRecipientsByUser(req.userId);
        const defaultRecipient = recipients.find((r: any) => r.isDefault) || recipients[0];

        // 建立集運單
        shipmentNo = `SH${Date.now().toString(36).toUpperCase()}${nanoid(4).toUpperCase()}`;
        const shipmentId = await createShipment({
          shipmentNo,
          recipientName: defaultRecipient?.name || user.name || "待填寫",
          phone: defaultRecipient?.phone || user.phone || "待填寫",
          shippingAddress: defaultRecipient?.address || user.defaultAddress || "待填寫",
          idNumber: defaultRecipient?.idNumber || "待填寫",
          note: `合併打包申請 #${req.id} 自動建立`,
          userId: req.userId,
          status: "AWAITING_REVIEW",
          packageCount: packageIds.length,
        });

        resultShipmentId = shipmentId;

        // 將所有包裹綁定到新集運單，狀態改為 IN_SHIPMENT
        for (const pkgId of packageIds) {
          await updatePackage(pkgId, { shipmentId, status: "IN_SHIPMENT" } as any);
        }
      }

      // ═══ 拒絕：將包裹退回客戶的「我的包裹」 ═══
      if (input.status === "rejected") {
        for (const pkgId of packageIds) {
          // 只退回狀態為 PACKING 的包裹（避免影響已被其他操作改變的包裹）
          const pkg = await getPackageById(pkgId);
          if (pkg && (pkg.status === "PACKING" || pkg.status === "IN_TRANSIT" || pkg.status === "ARRIVED")) {
            await updatePackage(pkgId, { status: "ARRIVED", shipmentId: null } as any);
          }
        }
      }

      // 更新打包申請記錄
      await updatePackRequest(input.id, {
        status: input.status,
        adminNote: input.adminNote,
        processedBy: ctx.user.id,
        processedAt: new Date(),
        resultShipmentId: resultShipmentId,
      });

      // 通知用戶
      const statusLabels: Record<string, string> = {
        approved: "已核准",
        processing: "處理中",
        completed: "已完成",
        rejected: "已拒絕",
      };

      let notificationMessage = `您的合併打包申請 #${input.id} 狀態已更新為「${statusLabels[input.status]}」`;
      if (input.status === "completed" && shipmentNo) {
        notificationMessage += `，已自動建立集運單 ${shipmentNo}，請至「集運單」頁面查看並補充收件資訊`;
      }
      if (input.status === "rejected") {
        notificationMessage += `，相關包裹已退回您的「我的包裹」`;
      }
      if (input.adminNote) {
        notificationMessage += `。備註：${input.adminNote}`;
      }

      await createNotification({
        userId: req.userId,
        title: input.status === "completed"
          ? "合併打包已完成 - 集運單已建立"
          : input.status === "rejected"
            ? "合併打包申請已拒絕 - 包裹已退回"
            : "合併打包申請更新",
        message: notificationMessage,
        type: "SYSTEM",
      });

      await createActivityLog({
        action: "UPDATE_PACK_REQUEST",
        targetId: String(input.id),
        details: input.status === "completed"
          ? `合併打包完成，建立集運單 ${shipmentNo}（ID:${resultShipmentId}），包含 ${packageIds.length} 個包裹`
          : input.status === "rejected"
            ? `拒絕合併打包申請，${packageIds.length} 個包裹已退回客戶`
            : `更新合併打包申請狀態為 ${input.status}`,
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });

      return {
        success: true,
        ...(resultShipmentId ? { shipmentId: resultShipmentId, shipmentNo } : {}),
      };
    }),
});
