/**
 * server/routers/admin/shipments.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Admin procedures for shipment management:
 *   list, getById, getByIds, updateStatus, reject, delete, batchDelete,
 *   export, batchApprove, batchUpdateStatus, sendOverdueReminders
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { adminProcedure, router } from "../../_core/trpc";
import * as XLSX from "xlsx";
import { sendLinePush } from "../../linePush";
import { autoIssueShipmentInvoice } from "../../services/autoInvoice";
import { toAdminShipmentOwner } from "../../services/adminShipmentOwner";
import {
  listAllShipments,
  getShipmentById,
  getShipmentsByIds,
  getUsersByIds,
  updateShipment,
  deleteShipment,
  getShipmentPackages,
  exportAllShipments,
  getUserById,
  getOrCreateWallet,
  atomicAddBalance,
  atomicAddPoints,
  createTransaction,
  createNotification,
  createActivityLog,
  createReferralReward,
  getReferralShipmentRewardPointsTotal,
  getSettingByKey,
  updatePackage,
  listShipmentBoxes,
  listShipmentBoxesByShipmentIds,
  listShipmentStatusEvents,
  getPaymentByShipmentId,
} from "../../db";
import { getShipmentPackagesByShipmentIds } from "../../db/shipments";
import { logger } from "../../utils/logger";
import {
  SHIPMENT_STATUS_MESSAGES,
  SHIPMENT_STATUS_LABELS,
} from "./shared";
import { canTransitionShipmentStatus, cancellationBlockReason, isShipmentLifecycleStatus } from "../../services/shipmentLifecycle";
import { assertShipmentWarehouseBinding, enrichShipmentWarehouseIds } from "../../services/warehouses";
import { warehouseIdSchema } from "../../../shared/warehouse";

import { confirmShipmentComplete, getShipmentCompletion, type ShipmentTx } from "../../services/shipmentCompletion";
import { shipmentCompletionInputSchema } from "../../../shared/shipmentCompletion";
import { updateShipmentLocked } from "../../services/shipmentLifecycle";
import { withTransaction } from "../../db";
import type { InsertShipment } from "../../../drizzle/schema";

import { confirmSeaExpressPacking } from "../../services/confirmSeaExpressPacking";
import { confirmSeaExpressPackingSchema, assertSeaSettlementReady, readSeaSettlementContext } from "../../services/seaExpressSettlement";
import { approveSeaExpressShipment } from "../../services/seaExpressShipmentFinancial";

import { proofReviewSchema, proofKeySchema, paymentOperation } from "../../../shared/paymentProof";
import { writeShipmentProof, shipmentProofReview } from "../../services/shipmentPaymentProof";
import { paymentProofReceipt } from "../../services/paymentProofReceipt";
import { approveShipmentProof } from "../../services/shipmentProofApproval";
import { listAdminShipments } from "../../services/adminShipmentWaiting";
import { shipmentPublicReasonCodes } from "../../../shared/shipmentCustomerGuidance";

// Kept as a void-returning guard so legacy code remains type-checked while the
// endpoint is blocked at runtime in favour of auditable cancellation.
function rejectPermanentShipmentDeletion(): void {
  throw new TRPCError({ code: "BAD_REQUEST", message: "集運單已停用永久刪除；請使用「取消並釋放包裹」以保留物流、付款與客服稽核紀錄" });
}

export const shipmentsRouter = router({
  confirmSeaExpressPacking: adminProcedure.input(confirmSeaExpressPackingSchema)
    .mutation(({ ctx, input }) => confirmSeaExpressPacking(input, { id: ctx.user.id, email: ctx.user.email })),
  confirmComplete: adminProcedure.input(shipmentCompletionInputSchema)
    .mutation(({ ctx, input }) => confirmShipmentComplete(input, { id: ctx.user.id, role: "STAFF" })),
  completionInfo: adminProcedure.input(z.object({ shipmentId: z.number().int().positive() }).strict())
    .query(({ ctx, input }) => getShipmentCompletion(input, { id: ctx.user.id, role: "STAFF" })),
  proofReceipt: adminProcedure.input(z.object({id:z.number().int().positive(),key:proofKeySchema}).strict()).query(({ctx,input}) => paymentProofReceipt(ctx.user.id,{kind:"SHIPMENT",id:input.id},input.key,true)),
  paymentProgress: adminProcedure.input(z.object({ id: z.number().int().positive() }).strict()).query(({input}) => shipmentProofReview(input.id)),
  startProofReview: adminProcedure.input(proofReviewSchema.extend({ id: z.number().int().positive() })).mutation(async ({ctx,input}) => { const shipment = await getShipmentById(input.id); if (!shipment) throw new TRPCError({code:"NOT_FOUND"}); return writeShipmentProof(input, {role:"STAFF",id:ctx.user.id,userId:shipment.userId}, "REVIEW_STARTED"); }),
  list: adminProcedure
    .input(
      z.object({
        page: z.number().min(1).default(1),
        limit: z.number().min(1).max(100).default(20),
        status: z.string().optional(),
        search: z.string().optional(),
        hasProof: z.boolean().optional(),
        onlinePayment: z.boolean().optional(),
        sort:z.enum(["created_desc","waiting_oldest"]).default("created_desc"),
      })
    )
    .query(async ({ input }) => {
      const result = input.sort === "waiting_oldest" ? await listAdminShipments(input) : await listAllShipments(input);
      return { ...result, data: await enrichShipmentWarehouseIds(result.data) };
    }),

  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const shipment = await getShipmentById(input.id);
      if (!shipment) throw new TRPCError({ code: "NOT_FOUND" });
      const [pkgs, shipmentBoxes, owner, statusEvents] = await Promise.all([
        getShipmentPackages(input.id),
        listShipmentBoxes(input.id),
        getUserById(shipment.userId),
        listShipmentStatusEvents(input.id),
      ]);
      return {
        ...shipment,
        proofReview: await shipmentProofReview(input.id),
        ...toAdminShipmentOwner({
          userId: shipment.userId,
          memberNo: owner?.memberNo,
          name: owner?.name,
          email: owner?.email,
        }),
        packages: pkgs,
        shipmentBoxes,
        statusEvents,
      };
    }),

  getByIds: adminProcedure
    .input(z.object({ ids: z.array(z.number()).min(1).max(100) }))
      .query(async ({ input }) => {
        const shipmentsData = await getShipmentsByIds(input.ids);
        const packageRows = await getShipmentPackagesByShipmentIds(shipmentsData.map((shipment) => shipment.id));
        const shipmentBoxRows = await listShipmentBoxesByShipmentIds(shipmentsData.map((shipment) => shipment.id));
        const users = await getUsersByIds(Array.from(new Set(shipmentsData.map((shipment) => shipment.userId))));
        const usersById = new Map(users.map((user) => [user.id, user]));
        const packagesByShipmentId = new Map<number, typeof packageRows>();
        const boxesByShipmentId = new Map<number, typeof shipmentBoxRows>();
        for (const pkg of packageRows) {
          const current = packagesByShipmentId.get(pkg.shipmentId ?? -1) ?? [];
          current.push(pkg);
          packagesByShipmentId.set(pkg.shipmentId ?? -1, current);
        }
        for (const box of shipmentBoxRows) {
          const current = boxesByShipmentId.get(box.shipmentId) ?? [];
          current.push(box);
          boxesByShipmentId.set(box.shipmentId, current);
        }
        return shipmentsData.map((shipment) => ({
          ...shipment,
          ...toAdminShipmentOwner({
            userId: shipment.userId,
            memberNo: usersById.get(shipment.userId)?.memberNo,
            name: usersById.get(shipment.userId)?.name,
            email: usersById.get(shipment.userId)?.email,
          }),
          packages: packagesByShipmentId.get(shipment.id) ?? [],
          shipmentBoxes: boxesByShipmentId.get(shipment.id) ?? [],
        }));
      }),

  updateStatus: adminProcedure
    .input(
      z.object({
        id: z.number(),
        warehouseId: warehouseIdSchema.optional(),
        expectedRevision: z.number().int().positive().optional(),
        status: z.string().optional(),
        adminNote: z.string().optional(),
        totalCost: z.number().optional(),
        totalWeight: z.number().optional(),
        totalCbm: z.number().optional(),
        trackingNumberTW: z.string().optional(),
        loadingDate: z.string().optional(),
        containerDate: z.string().optional(),
        returnReason: z.string().optional(),
        feeAdjustNote: z.string().optional(),
        proofReview: proofReviewSchema.optional(),
        publicReasonCode:z.enum(shipmentPublicReasonCodes).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { id, warehouseId, expectedRevision, loadingDate, containerDate, proofReview, publicReasonCode, ...data } = input;
      const updateData: Partial<InsertShipment> = { ...data };
      if (loadingDate) updateData.loadingDate = new Date(loadingDate);
      // 狀態變更為 PROCESSING 時，記錄裝櫃日期（優先使用指定日期，否則用當下時間）
      if (input.status === "PROCESSING") {
        updateData.containerDate = containerDate ? new Date(containerDate) : new Date();
      }

      const shipmentBefore = await getShipmentById(id);
      if (!shipmentBefore) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
      if (input.status === "PENDING" && ["PENDING_PAYMENT", "AWAITING_REVIEW"].includes(shipmentBefore.status) || input.status === "PENDING_PAYMENT" && shipmentBefore.status === "AWAITING_REVIEW") {
        if (!proofReview || Object.entries(input).some(([key,value]) => value !== undefined && !["id","status","expectedRevision","proofReview"].includes(key))) throw new TRPCError({code:"PRECONDITION_FAILED",message:"核款與物流編輯請分開操作，並重新讀取憑證輪次"});
        if (expectedRevision !== undefined && expectedRevision !== proofReview.expectedRevision) throw new TRPCError({code:"CONFLICT",message:"資料已更新，請重新確認"});
        if (input.status === "PENDING_PAYMENT") return writeShipmentProof({id,...proofReview}, {role:"STAFF",id:ctx.user.id,userId:shipmentBefore.userId}, "REJECTED");
        const result = await approveShipmentProof({id,...proofReview}, {role:"STAFF",id:ctx.user.id,userId:shipmentBefore.userId});
        if (result.operation.applied) autoIssueShipmentInvoice({userId:shipmentBefore.userId,shipmentId:id,shipmentNo:shipmentBefore.shipmentNo ?? "",amount:Number(shipmentBefore.totalCost),paymentMethod:"BANK_TRANSFER",overrideTaxId:shipmentBefore.taxId ?? undefined,overrideInvoiceTitle:shipmentBefore.invoiceTitle ?? undefined}).catch(err => logger.error("AutoInvoice","核款成功後發票結果待確認",err));
        return result;
      }
      if (readSeaSettlementContext(shipmentBefore.breakdownJson)) {
        if (input.totalCost !== undefined || input.totalWeight !== undefined || input.totalCbm !== undefined) throw new TRPCError({ code: "BAD_REQUEST", message: "V398 海快費用與量測不可手動覆寫，請使用終包覆核；已付款快照不回算。" });
        if (input.status && !["PENDING_PAYMENT", "CANCELLED", "RETURNED"].includes(input.status)) assertSeaSettlementReady(shipmentBefore);

      }
      if ((input.status && ["PENDING", "OCEAN_EXPRESS", "PROCESSING", "CUSTOMS_INSPECTION", "SHIPPED", "DELIVERED"].includes(input.status)) || warehouseId !== undefined) await assertShipmentWarehouseBinding(shipmentBefore, warehouseId);
      if (input.status && input.status !== shipmentBefore.status) {
        if (!isShipmentLifecycleStatus(input.status) || !canTransitionShipmentStatus(shipmentBefore.status, input.status)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `無法將集運單由「${SHIPMENT_STATUS_LABELS[shipmentBefore.status] || shipmentBefore.status}」直接更新為「${SHIPMENT_STATUS_LABELS[input.status] || input.status}」`,
          });
        }
      }
      if (input.status === "OCEAN_EXPRESS" && shipmentBefore?.status !== "PENDING") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "僅已審核的集運單可轉入海快包裹" });
      }
      if (shipmentBefore?.status === "OCEAN_EXPRESS" && input.status && !["PROCESSING", "CANCELLED"].includes(input.status)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "轉海快包裹後須先裝櫃，或取消集運單" });
      }
      if (input.status === "CANCELLED") {
        const payment = await getPaymentByShipmentId(id);
        const blockReason = cancellationBlockReason({ ...shipmentBefore, paymentStatus: payment?.status });
        if (blockReason) throw new TRPCError({ code: "BAD_REQUEST", message: blockReason });
      }
      const feeChanged =
        input.totalCost !== undefined &&
        shipmentBefore &&
        Number(shipmentBefore.totalCost) !== input.totalCost;
      if (feeChanged && shipmentBefore && !shipmentBefore.originalFee) {
        updateData.originalFee = Number(shipmentBefore.totalCost || 0);
      }

      const shipment = shipmentBefore;

      // 退回付款憑證時清除 paymentProof，讓客戶可以重新上傳
      if (input.status === "PENDING_PAYMENT" && shipmentBefore?.status === "AWAITING_REVIEW") {
        updateData.paymentProof = null;
        updateData.paymentProofUploadedAt = null;
      }
      const write = await withTransaction(async (tx: ShipmentTx) => {
        const result = await updateShipmentLocked(tx, id, updateData, {
          expectedRevision: expectedRevision ?? shipmentBefore.revision,
          expectedStatus: shipmentBefore.status,
          actorUserId: ctx.user.id, source: "admin_update",
          reason: input.returnReason || input.adminNote || null, publicReasonCode,
        });
        return result;
      });

      if (feeChanged && shipmentBefore) {
        const oldFee = Number(shipmentBefore.totalCost || 0);
        const newFee = input.totalCost!;
        const noteText = input.feeAdjustNote ? `（備註：${input.feeAdjustNote}）` : "";
        await createNotification({
          userId: shipmentBefore.userId,
          title: "集運單費用已調整",
          message: `您的集運單 ${shipmentBefore.shipmentNo} 費用已由 NT$${oldFee.toLocaleString()} 調整為 NT$${newFee.toLocaleString()}${noteText}`,
          type: "SHIPMENT",
          link: `/dashboard/shipments?shipmentId=${shipmentBefore.id}`,
          lineEvent: "fee_adjusted",
          lineMessage: `【小跑豬家具專線】集運單費用調整通知\n\n集運單：${shipmentBefore.shipmentNo}\n原始費用：NT$${oldFee.toLocaleString()}\n調整後費用：NT$${newFee.toLocaleString()}${noteText}\n\n請登入系統查看詳情。`,
        });
        await createActivityLog({
          action: "ADJUST_SHIPMENT_FEE",
          targetId: String(id),
          details: JSON.stringify({
            shipmentNo: shipmentBefore.shipmentNo,
            oldFee,
            newFee,
            note: input.feeAdjustNote,
          }),
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
      }

      // When admin cancels a shipment, release packages back to RECEIVED
      if (input.status === "CANCELLED" && shipment) {
        const pkgs = await getShipmentPackages(id);
        for (const pkg of pkgs) {
          await updatePackage(pkg.id, { shipmentId: null, status: "RECEIVED" } as any);
        }
        if (shipment.totalCost && Number(shipment.totalCost) > 0) {
          const wallet = await getOrCreateWallet(shipment.userId);
          const refundNote =
            shipment.paymentProof === "WALLET_PAY"
              ? `管理員取消集運單退款: ${shipment.shipmentNo}`
              : `管理員取消集運單退款（轉帳退入錢包）: ${shipment.shipmentNo}`;
          await atomicAddBalance(wallet.id, String(shipment.totalCost));
          await createTransaction({
            walletId: wallet.id,
            type: "REFUND",
            amount: String(shipment.totalCost),
            balanceBefore: wallet.balance,
            balanceAfter: String(Number(wallet.balance) + Number(shipment.totalCost)),
            description: refundNote,
            status: "COMPLETED",
          });
        }
        const pointsUsed = parseFloat(shipment.pointsUsed as string) || 0;
        if (pointsUsed > 0) {
          const wallet = await getOrCreateWallet(shipment.userId);
          await atomicAddPoints(wallet.id, String(pointsUsed));
          await createTransaction({
            walletId: wallet.id,
            type: "POINTS_EARN",
            amount: "0",
            pointsChange: pointsUsed,
            balanceBefore: wallet.points,
            balanceAfter: String(Number(wallet.points) + pointsUsed),
            description: `管理員取消集運單退還積分: ${shipment.shipmentNo}`,
            status: "COMPLETED",
          });
        }
      }

      // Auto-issue invoice when status changes to PENDING (審核通過)
      if (input.status === "PENDING" && shipment && shipmentBefore?.status === "AWAITING_REVIEW") {
        const payMethod = (shipment as any).paymentMethod || "";
        if (payMethod !== "WALLET") {
          autoIssueShipmentInvoice({
            userId: shipment.userId,
            shipmentId: shipment.id,
            shipmentNo: (shipment as any).shipmentNo ?? "",
            amount: Math.abs(Number((shipment as any).totalCost || 0)),
            paymentMethod: payMethod,
          }).catch((err) =>
            logger.error("AutoInvoice", "SHIPMENT updateStatus PENDING 審核通過自動開立失敗", err)
          );
        }
      }

      // Referral reward when DELIVERED
      if (input.status === "DELIVERED" && shipment && write.statusChanged) {
        try {
          const shipmentUser = await getUserById(shipment.userId);
          if (shipmentUser?.referrerId) {
            const memberConfigSetting = await getSettingByKey("member_config");
            let memberConfig: any = {};
            if (memberConfigSetting?.value) {
              try {
                memberConfig =
                  typeof memberConfigSetting.value === "string"
                    ? JSON.parse(memberConfigSetting.value)
                    : memberConfigSetting.value;
              } catch {}
            }
            const pointsPerShipment = Number(memberConfig.pointsPerShipment) || 0;
            if (pointsPerShipment > 0) {
              const referrer = await getUserById(shipmentUser.referrerId);
              if (referrer) {
                const monthlyMax = Number(memberConfig.monthlyMaxPoints) || 0;
                let canGiveReward = true;
                if (monthlyMax > 0) {
                  const thisMonth = new Date();
                  const monthStart = new Date(thisMonth.getFullYear(), thisMonth.getMonth(), 1);
                  const totalThisMonth = await getReferralShipmentRewardPointsTotal(
                    referrer.id,
                    shipmentUser.id,
                    monthStart
                  );
                  if (totalThisMonth >= monthlyMax) canGiveReward = false;
                }
                if (canGiveReward) {
                  await createReferralReward({
                    referrerId: referrer.id,
                    referredId: shipmentUser.id,
                    rewardType: "shipment",
                    points: String(pointsPerShipment),
                    status: "credited",
                  });
                  const referrerWallet = await getOrCreateWallet(referrer.id);
                  const pointsBefore = referrerWallet.points;
                  await atomicAddPoints(referrerWallet.id, String(pointsPerShipment));
                  await createTransaction({
                    walletId: referrerWallet.id,
                    type: "POINTS_EARN",
                    amount: String(pointsPerShipment),
                    balanceBefore: pointsBefore,
                    balanceAfter: String(Number(pointsBefore) + pointsPerShipment),
                    description: `推薦好友集運完成獎勵 (${shipmentUser.name || shipmentUser.memberNo || ""} - ${shipment.shipmentNo})`,
                    status: "COMPLETED",
                  });
                  await createNotification({
                    userId: referrer.id,
                    title: "推薦好友集運獎勵",
                    message: `您推薦的好友 ${shipmentUser.name || ""} 集運單已送達，您獲得 ${pointsPerShipment} 積分獎勵！`,
                    type: "REWARD",
                    link: "/dashboard/referral",
                  });
                  if (referrer.lineUserId) {
                    sendLinePush({
                      lineUserId: referrer.lineUserId,
                      message: `【推薦好友集運獎勵】\n\n您推薦的好友 ${shipmentUser.name || ""} 集運單已送達！\n\n獎勵積分：+${pointsPerShipment} 點\n\n感謝您的推薦，繼續推薦好友可獲得更多獎勵！`,
                      event: "status_delivered",
                      userId: referrer.id,
                      actionUrl: "/dashboard/referral",
                    }).catch((err) =>
                      logger.error("LINE Push", "Referral reward push failed", err)
                    );
                  }
                }
              }
            }
          }
        } catch (referralErr) {
          logger.error("Referral", "DELIVERED reward trigger failed", referralErr);
        }
      }

      await createActivityLog({
        action: "UPDATE_SHIPMENT_STATUS",
        targetId: String(id),
        details: JSON.stringify(input),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true };
    }),

  batchCancel: adminProcedure
    .input(z.object({ ids: z.array(z.number()).min(1).max(50), reason: z.string().trim().min(1, "請填寫取消原因").max(500), publicReasonCode: z.literal("CUSTOMER_REQUEST_CANCEL").optional() }))
    .mutation(async ({ ctx, input }) => {
      const cancelled: number[] = [];
      const skipped: Array<{ id: number; code: string; reason: string }> = [];

      for (const id of Array.from(new Set(input.ids))) {
        const shipment = await getShipmentById(id);
        if (!shipment) {
          skipped.push({ id, code: "NOT_FOUND", reason: "找不到集運單" });
          continue;
        }
        const payment = await getPaymentByShipmentId(id);
        const blockReason = cancellationBlockReason({ ...shipment, paymentStatus: payment?.status });
        if (blockReason) {
          skipped.push({ id, code: "CANCEL_BLOCKED", reason: blockReason });
          continue;
        }

        const pointsUsed = parseFloat(shipment.pointsUsed as string) || 0;
        if (pointsUsed > 0) {
          const wallet = await getOrCreateWallet(shipment.userId);
          await atomicAddPoints(wallet.id, String(pointsUsed));
          await createTransaction({
            walletId: wallet.id,
            type: "POINTS_EARN",
            amount: "0",
            pointsChange: pointsUsed,
            balanceBefore: wallet.points,
            balanceAfter: String(Number(wallet.points) + pointsUsed),
            description: `管理端取消集運單退還積分: ${shipment.shipmentNo}`,
            status: "COMPLETED",
          });
        }
        await updateShipment(id, { status: "CANCELLED", adminNote: `取消原因: ${input.reason}` }, { expectedRevision: shipment.revision, expectedStatus: shipment.status, actorUserId: ctx.user.id, source: "admin_batch_cancel", ...(input.publicReasonCode !== undefined ? { publicReasonCode: input.publicReasonCode } : {}) });
        const pkgs = await getShipmentPackages(id);
        for (const pkg of pkgs) await updatePackage(pkg.id, { shipmentId: null, status: "RECEIVED" } as any);

        cancelled.push(id);
      }
      await createActivityLog({
        action: "BATCH_CANCEL_SHIPMENTS",
        targetId: input.ids.join(",").slice(0, 500),
        details: JSON.stringify({ reason: input.reason, cancelled, skipped }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { cancelled, skipped };
    }),

  reject: adminProcedure
    .input(z.object({ id: z.number(), returnReason: z.string().min(1, "請填寫退回原因"), publicReasonCode: z.literal("REVIEW_RETURNED").optional() }))
    .mutation(async ({ ctx, input }) => {
      const shipment = await getShipmentById(input.id);
      if (!shipment) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
      if (!["AWAITING_REVIEW", "PENDING"].includes(shipment.status)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "此狀態的集運單無法退回" });
      }
      const payment = await getPaymentByShipmentId(input.id);
      const returnBlockReason = cancellationBlockReason({ ...shipment, paymentStatus: payment?.status });
      if (returnBlockReason) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `集運單無法直接退回：${returnBlockReason}`,
        });
      }
      if (shipment.totalCost && Number(shipment.totalCost) > 0) {
        const wallet = await getOrCreateWallet(shipment.userId);
        const refundNote =
          shipment.paymentProof === "WALLET_PAY"
            ? `集運單退回退款: ${shipment.shipmentNo}`
            : `集運單退回退款（轉帳退入錢包）: ${shipment.shipmentNo}`;
        await atomicAddBalance(wallet.id, String(shipment.totalCost));
        await createTransaction({
          walletId: wallet.id,
          type: "REFUND",
          amount: String(shipment.totalCost),
          balanceBefore: wallet.balance,
          balanceAfter: String(Number(wallet.balance) + Number(shipment.totalCost)),
          description: refundNote,
          status: "COMPLETED",
        });
      }
      const pointsUsed = parseFloat(shipment.pointsUsed as string) || 0;
      if (pointsUsed > 0) {
        const wallet = await getOrCreateWallet(shipment.userId);
        await atomicAddPoints(wallet.id, String(pointsUsed));
        await createTransaction({
          walletId: wallet.id,
          type: "POINTS_EARN",
          amount: "0",
          pointsChange: pointsUsed,
          balanceBefore: wallet.points,
          balanceAfter: String(Number(wallet.points) + pointsUsed),
          description: `集運單退回退還積分: ${shipment.shipmentNo}`,
          status: "COMPLETED",
        });
      }
      await updateShipment(input.id, { status: "RETURNED", returnReason: input.returnReason, adminNote: `退回原因: ${input.returnReason}` }, { expectedRevision: shipment.revision, expectedStatus: shipment.status, actorUserId: ctx.user.id, source: "admin_return", ...(input.publicReasonCode !== undefined ? { publicReasonCode: input.publicReasonCode } : {}) });
      const pkgs = await getShipmentPackages(input.id);
      for (const pkg of pkgs) {
        await updatePackage(pkg.id, { shipmentId: null, status: "RECEIVED" } as any);
      }

      await createActivityLog({
        action: "REJECT_SHIPMENT",
        targetId: String(input.id),
        details: JSON.stringify({ reason: input.returnReason }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true };
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      rejectPermanentShipmentDeletion();
      const shipment = await getShipmentById(input.id);
      if (!shipment) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
      if (
        !["CANCELLED", "RETURNED", "PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"].includes(
          shipment.status
        )
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `無法刪除狀態為「${shipment.status}」的集運單，只能刪除已取消、已退回或付款前的集運單`,
        });
      }
      if (["PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"].includes(shipment.status)) {
        if (shipment.totalCost && Number(shipment.totalCost) > 0) {
          const wallet = await getOrCreateWallet(shipment.userId);
          const refundNote =
            shipment.paymentProof === "WALLET_PAY"
              ? `管理員刪除集運單退款: ${shipment.shipmentNo}`
              : `管理員刪除集運單退款（轉帳退入錢包）: ${shipment.shipmentNo}`;
          await atomicAddBalance(wallet.id, String(shipment.totalCost));
          await createTransaction({
            walletId: wallet.id,
            type: "REFUND",
            amount: String(shipment.totalCost),
            balanceBefore: wallet.balance,
            balanceAfter: String(Number(wallet.balance) + Number(shipment.totalCost)),
            description: refundNote,
            status: "COMPLETED",
          });
        }
        const pointsUsed = parseFloat(shipment.pointsUsed as string) || 0;
        if (pointsUsed > 0) {
          const wallet = await getOrCreateWallet(shipment.userId);
          await atomicAddPoints(wallet.id, String(pointsUsed));
          await createTransaction({
            walletId: wallet.id,
            type: "POINTS_EARN",
            amount: "0",
            pointsChange: pointsUsed,
            balanceBefore: wallet.points,
            balanceAfter: String(Number(wallet.points) + pointsUsed),
            description: `管理員刪除集運單退還積分: ${shipment.shipmentNo}`,
            status: "COMPLETED",
          });
        }
      }
      const pkgs = await getShipmentPackages(input.id);
      for (const pkg of pkgs) {
        await updatePackage(pkg.id, { shipmentId: null, status: "RECEIVED" } as any);
      }
      await deleteShipment(input.id);
      await createActivityLog({
        action: "DELETE_SHIPMENT",
        targetId: String(input.id),
        details: JSON.stringify({
          shipmentNo: shipment.shipmentNo,
          status: shipment.status,
          userId: shipment.userId,
        }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true };
    }),

  batchDelete: adminProcedure
    .input(z.object({ ids: z.array(z.number()).min(1).max(50) }))
    .mutation(async ({ ctx, input }) => {
      rejectPermanentShipmentDeletion();
      let deleted = 0;
      const skipped: number[] = [];
      for (const id of input.ids) {
        const shipment = await getShipmentById(id);
        if (!shipment) {
          skipped.push(id);
          continue;
        }
        if (
          !["CANCELLED", "RETURNED", "PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"].includes(
            shipment.status
          )
        ) {
          skipped.push(id);
          continue;
        }
        if (["PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"].includes(shipment.status)) {
          if (shipment.totalCost && Number(shipment.totalCost) > 0) {
            const wallet = await getOrCreateWallet(shipment.userId);
            const refundNote =
              shipment.paymentProof === "WALLET_PAY"
                ? `管理員刪除集運單退款: ${shipment.shipmentNo}`
                : `管理員刪除集運單退款（轉帳退入錢包）: ${shipment.shipmentNo}`;
            await atomicAddBalance(wallet.id, String(shipment.totalCost));
            await createTransaction({
              walletId: wallet.id,
              type: "REFUND",
              amount: String(shipment.totalCost),
              balanceBefore: wallet.balance,
              balanceAfter: String(Number(wallet.balance) + Number(shipment.totalCost)),
              description: refundNote,
              status: "COMPLETED",
            });
          }
          const pointsUsed = parseFloat(shipment.pointsUsed as string) || 0;
          if (pointsUsed > 0) {
            const wallet = await getOrCreateWallet(shipment.userId);
            await atomicAddPoints(wallet.id, String(pointsUsed));
            await createTransaction({
              walletId: wallet.id,
              type: "POINTS_EARN",
              amount: "0",
              pointsChange: pointsUsed,
              balanceBefore: wallet.points,
              balanceAfter: String(Number(wallet.points) + pointsUsed),
              description: `管理員刪除集運單退還積分: ${shipment.shipmentNo}`,
              status: "COMPLETED",
            });
          }
          const pkgs = await getShipmentPackages(id);
          for (const pkg of pkgs) {
            await updatePackage(pkg.id, { shipmentId: null, status: "RECEIVED" } as any);
          }
        }
        await deleteShipment(id);
        deleted++;
      }
      await createActivityLog({
        action: "BATCH_DELETE_SHIPMENTS",
        targetId: input.ids.join(",").slice(0, 500),
        details: JSON.stringify({ count: input.ids.length, deleted, skipped: skipped.length }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true, deleted, skipped: skipped.length };
    }),

  export: adminProcedure
    .input(
      z.object({
        status: z.string().optional(),
        search: z.string().optional(),
        dateFrom: z.string().optional(),
        dateTo: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const opts: any = {};
      if (input.status) opts.status = input.status;
      if (input.search) opts.search = input.search;
      if (input.dateFrom) opts.dateFrom = new Date(input.dateFrom);
      if (input.dateTo) opts.dateTo = new Date(input.dateTo);
      const data = await exportAllShipments(opts);

      const rows = data.map((s) => ({
        集運單號: s.shipmentNo ?? "",
        收件人: s.recipientName,
        電話: s.phone,
        地址: s.shippingAddress,
        身分證字號: s.idNumber,
        統一編號: s.taxId ?? "",
        發票抬頭: s.invoiceTitle ?? "",
        狀態: SHIPMENT_STATUS_LABELS[s.status] ?? s.status,
        集運費用: s.totalCost ?? 0,
        線上付款手續費: (s as any).paymentSurcharge ?? 0,
        實付金額: ((s.totalCost ?? 0) as number) + (Number((s as any).paymentSurcharge ?? 0)),
        "總重量(kg)": s.totalWeight ?? 0,
        "總材積(CBM)": s.totalCbm ?? 0,
        總才數: s.totalCai ?? 0,
        包裹數: s.packageCount ?? 0,
        國內物流單號: s.trackingNumberTW ?? "",
        運送方式: s.carrierType ?? "",
        配送地區: s.deliveryLocationName ?? "",
        配送費率: s.deliveryLocationRate ?? 0,
        付款方式: s.paymentMethod ?? "",
        使用積分: s.pointsUsed ?? "0",
        積分折抵: s.pointsDiscount ?? "0",
        發票號碼: s.invoiceNumber ?? "",
        發票日期: s.invoiceDate ? new Date(s.invoiceDate).toLocaleDateString("zh-TW") : "",
        裝貨日期: s.loadingDate ? new Date(s.loadingDate).toLocaleDateString("zh-TW") : "",
        備註: s.note ?? "",
        管理員備註: s.adminNote ?? "",
        建立時間: s.createdAt ? new Date(s.createdAt).toLocaleString("zh-TW") : "",
      }));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      ws["!cols"] = [
        { wch: 18 }, { wch: 10 }, { wch: 14 }, { wch: 30 }, { wch: 12 },
        { wch: 12 }, { wch: 16 }, { wch: 8 }, { wch: 12 }, { wch: 14 },
        { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 18 },
        { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 10 }, { wch: 8 },
        { wch: 8 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 20 },
        { wch: 20 }, { wch: 18 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, "集運單");
      const buf = XLSX.write(wb, { type: "base64", bookType: "xlsx" });

      await createActivityLog({
        action: "EXPORT_SHIPMENTS",
        targetId: "-",
        details: JSON.stringify({ count: rows.length, filters: input }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return {
        base64: buf,
        filename: `集運單匯出_${new Date().toISOString().slice(0, 10)}.xlsx`,
        count: rows.length,
      };
    }),

  batchApprove: adminProcedure
    .input(z.object({ ids: z.array(z.number()).min(1).max(200), proofs: z.array(proofReviewSchema.extend({ id: z.number().int().positive() })).max(200).optional() }))
    .mutation(async ({ ctx, input }) => {
      let approved = 0,
        skipped = 0;
      const shipments = await getShipmentsByIds(input.ids);
      const shipmentsById = new Map(shipments.map((shipment) => [shipment.id, shipment]));
      for (const id of input.ids) {
        const shipment = shipmentsById.get(id);
        if (!shipment || shipment.status !== "AWAITING_REVIEW") {
          skipped++;
          continue;
        }
        const proof = input.proofs?.find(p => p.id === id);
        if (!proof) { skipped++; continue; }
        const result = await approveShipmentProof(proof, { role: "STAFF", id: ctx.user.id, userId: shipment.userId });
        if (result.operation.applied) {
          autoIssueShipmentInvoice({ userId:shipment.userId,shipmentId:id,shipmentNo:shipment.shipmentNo ?? "",amount:Number(shipment.totalCost),paymentMethod:"BANK_TRANSFER",overrideTaxId:shipment.taxId ?? undefined,overrideInvoiceTitle:shipment.invoiceTitle ?? undefined }).catch(err => logger.error("AutoInvoice","核款成功後發票結果待確認",err));
          approved++;
        } else skipped++;

      }
      await createActivityLog({
        action: "BATCH_APPROVE_SHIPMENTS",
        targetId: input.ids.join(",").slice(0, 500),
        details: JSON.stringify({ count: input.ids.length, approved, skipped }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true, approved, skipped };
    }),

  batchUpdateStatus: adminProcedure
    .input(
      z.object({
        ids: z.array(z.number()).min(1).max(200),
        status: z.enum(["PENDING", "OCEAN_EXPRESS", "PROCESSING", "CUSTOMS_INSPECTION", "SHIPPED", "DELIVERED"]),
        warehouseId: warehouseIdSchema.optional(),
        containerDate: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      let updated = 0;
      const skipped: number[] = [];
      const shipments = await getShipmentsByIds(input.ids);
      const shipmentsById = new Map(shipments.map((shipment) => [shipment.id, shipment]));
      const tasks = input.ids.map(async (id) => {
        const shipment = shipmentsById.get(id);
        if (!shipment) {
          skipped.push(id);
          return;
        }
        if (!canTransitionShipmentStatus(shipment.status, input.status)) {
          skipped.push(id);
          return;
        }
        if (input.status === "PENDING" && ["PENDING_PAYMENT", "AWAITING_REVIEW"].includes(shipment.status)) { skipped.push(id); return; }
        assertSeaSettlementReady(shipment);
        await assertShipmentWarehouseBinding(shipment, input.warehouseId);
        const batchUpdateData: Partial<InsertShipment> = { status: input.status };
        // 狀態變更為 PROCESSING 時，記錄裝櫃日期（優先使用指定日期，否則用當下時間）
        if (input.status === "PROCESSING") {
          batchUpdateData.containerDate = input.containerDate ? new Date(input.containerDate) : new Date();
        }
        try {
          await withTransaction(async (tx: ShipmentTx) => {
            await updateShipmentLocked(tx, id, batchUpdateData, { expectedRevision: shipment.revision, expectedStatus: shipment.status, actorUserId: ctx.user.id, source: "admin_batch_update", reason: "管理端批量更新狀態" });
          });
          updated++;
        } catch (e) {
          if (e instanceof TRPCError && e.code === "CONFLICT") { skipped.push(id); return; }
          throw e;
        }
      });
      await Promise.all(tasks);
      await createActivityLog({
        action: "BATCH_UPDATE_SHIPMENT_STATUS",
        targetId: input.ids.join(",").slice(0, 500),
        details: JSON.stringify({ count: input.ids.length, status: input.status, updated, skipped: skipped.length }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true, updated, skipped: skipped.length };
    }),

  sendOverdueReminders: adminProcedure
    .input(z.object({ overdueDays: z.number().min(1).max(30).default(3) }))
    .mutation(async ({ ctx, input }) => {
      const channelToken = await getSettingByKey("line_channel_access_token");
      if (!channelToken?.value)
        throw new TRPCError({ code: "BAD_REQUEST", message: "LINE Channel Access Token 尚未設定" });
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - input.overdueDays);
      const overdueShipments = await listAllShipments({ page: 1, limit: 500, status: "PENDING_PAYMENT" });
      const overdue = overdueShipments.data.filter(
        (s: any) => new Date(s.updatedAt) < cutoffDate
      );
      const users = await getUsersByIds(Array.from(new Set(overdue.map((shipment: any) => shipment.userId))));
      const usersById = new Map(users.map((user) => [user.id, user]));
      let sent = 0,
        failed = 0;
      const results = await Promise.allSettled(
        overdue.map(async (s: any) => {
          const userRecord = usersById.get(s.userId);
          if (!userRecord?.lineUserId) throw new Error("no_line");
          const delivered = await sendLinePush({
            lineUserId: userRecord.lineUserId,
            userId: userRecord.id,
            event: "overdue_reminder",
            actionUrl: "/dashboard/shipments",
            message: `【小跑豬家具專線】付款提醒\n您的集運單 ${s.shipmentNo} 已等候付款 ${input.overdueDays} 天，請盡早上傳付款憑證以完成審核。\n如有問題請聯繫客服，謝謝。`,
          });
          if (!delivered) throw new Error("line_push_not_delivered");
        })
      );
      for (const r of results) {
        if (r.status === "fulfilled") sent++;
        else failed++;
      }
      await createActivityLog({
        action: "SEND_OVERDUE_REMINDERS",
        targetId: "-",
        details: JSON.stringify({ overdueDays: input.overdueDays, total: overdue.length, sent, failed }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true, total: overdue.length, sent, failed };
    }),
});
