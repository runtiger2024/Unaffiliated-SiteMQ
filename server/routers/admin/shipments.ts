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
} from "../../db";
import { getShipmentPackagesByShipmentIds } from "../../db/shipments";
import { logger } from "../../utils/logger";
import {
  SHIPMENT_STATUS_MESSAGES,
  SHIPMENT_STATUS_LABELS,
} from "./shared";

export const shipmentsRouter = router({
  list: adminProcedure
    .input(
      z.object({
        page: z.number().min(1).default(1),
        limit: z.number().min(1).max(100).default(20),
        status: z.string().optional(),
        search: z.string().optional(),
        hasProof: z.boolean().optional(),
        onlinePayment: z.boolean().optional(),
      })
    )
    .query(({ input }) => listAllShipments(input)),

  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const shipment = await getShipmentById(input.id);
      if (!shipment) throw new TRPCError({ code: "NOT_FOUND" });
      const [pkgs, shipmentBoxes, owner] = await Promise.all([
        getShipmentPackages(input.id),
        listShipmentBoxes(input.id),
        getUserById(shipment.userId),
      ]);
      return {
        ...shipment,
        ...toAdminShipmentOwner({
          userId: shipment.userId,
          memberNo: owner?.memberNo,
          name: owner?.name,
          email: owner?.email,
        }),
        packages: pkgs,
        shipmentBoxes,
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
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { id, loadingDate, containerDate, ...data } = input;
      const updateData: any = { ...data };
      if (loadingDate) updateData.loadingDate = new Date(loadingDate);
      // 狀態變更為 PROCESSING 時，記錄裝櫃日期（優先使用指定日期，否則用當下時間）
      if (input.status === "PROCESSING") {
        updateData.containerDate = containerDate ? new Date(containerDate) : new Date();
      }

      const shipmentBefore = await getShipmentById(id);
      if (input.status === "OCEAN_EXPRESS" && shipmentBefore?.status !== "PENDING") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "僅已審核的集運單可轉入海快包裹" });
      }
      if (shipmentBefore?.status === "OCEAN_EXPRESS" && input.status && !["PROCESSING", "CANCELLED"].includes(input.status)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "轉海快包裹後須先裝櫃，或取消集運單" });
      }
      const feeChanged =
        input.totalCost !== undefined &&
        shipmentBefore &&
        Number(shipmentBefore.totalCost) !== input.totalCost;
      if (feeChanged && shipmentBefore && !shipmentBefore.originalFee) {
        updateData.originalFee = Number(shipmentBefore.totalCost || 0);
      }

      const shipment = await getShipmentById(id);
      if (shipment && input.status && SHIPMENT_STATUS_MESSAGES[input.status]) {
        await createNotification({
          userId: shipment.userId,
          title: "集運單狀態更新",
          message: `${SHIPMENT_STATUS_MESSAGES[input.status]}（${shipment.shipmentNo}）`,
          type: "SHIPMENT",
          link: "/dashboard/shipments",
        });
        try {
          const userRecord = await getUserById(shipment.userId);
          if (userRecord?.lineUserId) {
            const eventKey = `status_${input.status.toLowerCase()}` as any;
            const lineMsg = `【小跑豬家具專線】集運單狀態更新\n\n集運單編號：${shipment.shipmentNo}\n狀態：${SHIPMENT_STATUS_LABELS[input.status] || input.status}\n\n${SHIPMENT_STATUS_MESSAGES[input.status]}\n\n請登入系統查看詳情。`;
            await sendLinePush({ lineUserId: userRecord.lineUserId, message: lineMsg, event: eventKey, actionUrl: "/dashboard/shipments" });
          }
        } catch (lineErr) {
          logger.error("LINE Push", "Status change notification failed", lineErr);
        }
      }

      // 退回付款憑證時清除 paymentProof，讓客戶可以重新上傳
      if (input.status === "PENDING_PAYMENT" && shipmentBefore?.status === "AWAITING_REVIEW") {
        updateData.paymentProof = null;
        updateData.paymentProofUploadedAt = null;
      }
      await updateShipment(id, updateData);

      if (feeChanged && shipmentBefore) {
        const oldFee = Number(shipmentBefore.totalCost || 0);
        const newFee = input.totalCost!;
        const noteText = input.feeAdjustNote ? `（備註：${input.feeAdjustNote}）` : "";
        await createNotification({
          userId: shipmentBefore.userId,
          title: "集運單費用已調整",
          message: `您的集運單 ${shipmentBefore.shipmentNo} 費用已由 NT$${oldFee.toLocaleString()} 調整為 NT$${newFee.toLocaleString()}${noteText}`,
          type: "SHIPMENT",
          link: "/dashboard/shipments",
        });
        try {
          const userRecord = await getUserById(shipmentBefore.userId);
          if (userRecord?.lineUserId) {
            const lineMsg = `【小跑豬家具專線】集運單費用調整通知\n集運單：${shipmentBefore.shipmentNo}\n原始費用：NT$${oldFee.toLocaleString()}\n調整後費用：NT$${newFee.toLocaleString()}${noteText}\n請登入系統查看詳情。`;
            await sendLinePush({ lineUserId: userRecord.lineUserId, message: lineMsg, event: "fee_adjusted", actionUrl: "/dashboard/shipments" });
          }
        } catch (lineErr) {
          logger.error("LINE Push", "Fee adjustment notification failed", lineErr);
        }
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
      if (input.status === "DELIVERED" && shipment && shipmentBefore?.status !== "DELIVERED") {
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

  reject: adminProcedure
    .input(z.object({ id: z.number(), returnReason: z.string().min(1, "請填寫退回原因") }))
    .mutation(async ({ ctx, input }) => {
      const shipment = await getShipmentById(input.id);
      if (!shipment) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
      if (!["AWAITING_REVIEW", "PROCESSING", "PENDING"].includes(shipment.status)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "此狀態的集運單無法退回" });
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
      await updateShipment(input.id, {
        status: "RETURNED",
        returnReason: input.returnReason,
        adminNote: `退回原因: ${input.returnReason}`,
      } as any);
      const pkgs = await getShipmentPackages(input.id);
      for (const pkg of pkgs) {
        await updatePackage(pkg.id, { shipmentId: null, status: "RECEIVED" } as any);
      }
      await createNotification({
        userId: shipment.userId,
        title: "集運單已退回",
        message: `您的集運單 ${shipment.shipmentNo} 已被退回，原因：${input.returnReason}。包裹已退回您的包裹清單，費用已退還。`,
        type: "SHIPMENT",
      });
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

      const STATUS_MAP: Record<string, string> = {
        PENDING_PAYMENT: "待付款",
        AWAITING_REVIEW: "待審核",
        PENDING: "待處理",
        PROCESSING: "處理中",
        SHIPPED: "已出貨",
        DELIVERED: "已送達",
        CANCELLED: "已取消",
        RETURNED: "已退回",
      };

      const rows = data.map((s) => ({
        集運單號: s.shipmentNo ?? "",
        收件人: s.recipientName,
        電話: s.phone,
        地址: s.shippingAddress,
        身分證字號: s.idNumber,
        統一編號: s.taxId ?? "",
        發票抬頭: s.invoiceTitle ?? "",
        狀態: STATUS_MAP[s.status] ?? s.status,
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
    .input(z.object({ ids: z.array(z.number()).min(1).max(200) }))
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
        await updateShipment(id, { status: "PENDING" } as any);
        await createNotification({
          userId: shipment.userId,
          title: "集運單審核通過",
          message: `您的集運單已審核通過，正在安排處理（${shipment.shipmentNo}）`,
          type: "SHIPMENT",
        });
        const payMethod = (shipment as any).paymentMethod || "";
        if (payMethod !== "WALLET") {
          autoIssueShipmentInvoice({
            userId: shipment.userId,
            shipmentId: shipment.id,
            shipmentNo: (shipment as any).shipmentNo ?? "",
            amount: Math.abs(Number((shipment as any).totalCost || 0)),
            paymentMethod: payMethod,
          }).catch((err) =>
            logger.error("AutoInvoice", `batchApprove 自動開立失敗 id=${id}`, err)
          );
        }
        approved++;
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
        status: z.enum(["PENDING", "OCEAN_EXPRESS", "PROCESSING", "CUSTOMS_INSPECTION", "SHIPPED", "DELIVERED", "CANCELLED"]),
        containerDate: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      let updated = 0;
      const skipped: number[] = [];
      const shipments = await getShipmentsByIds(input.ids);
      const shipmentsById = new Map(shipments.map((shipment) => [shipment.id, shipment]));
      const users = await getUsersByIds(Array.from(new Set(shipments.map((shipment) => shipment.userId))));
      const usersById = new Map(users.map((user) => [user.id, user]));
      const tasks = input.ids.map(async (id) => {
        const shipment = shipmentsById.get(id);
        if (!shipment) {
          skipped.push(id);
          return;
        }
        if (input.status === "OCEAN_EXPRESS" && shipment.status !== "PENDING") {
          skipped.push(id);
          return;
        }
        if (shipment.status === "OCEAN_EXPRESS" && !["PROCESSING", "CANCELLED"].includes(input.status)) {
          skipped.push(id);
          return;
        }
        const batchUpdateData: any = { status: input.status };
        // 狀態變更為 PROCESSING 時，記錄裝櫃日期（優先使用指定日期，否則用當下時間）
        if (input.status === "PROCESSING") {
          batchUpdateData.containerDate = input.containerDate ? new Date(input.containerDate) : new Date();
        }
        await updateShipment(id, batchUpdateData);
        updated++;
        await createNotification({
          userId: shipment.userId,
          title: "集運單狀態更新",
          message: `${SHIPMENT_STATUS_MESSAGES[input.status] ?? input.status}（${shipment.shipmentNo}）`,
          type: "SHIPMENT",
          link: `/dashboard/shipments?shipmentId=${shipment.id}`,
        });
        const userRecord = usersById.get(shipment.userId);
        if (userRecord?.lineUserId) {
          const lineMsg = `【小跑豬家具專線】集運單狀態更新\n\n集運單編號：${shipment.shipmentNo}\n狀態：${SHIPMENT_STATUS_LABELS[input.status] || input.status}\n\n${SHIPMENT_STATUS_MESSAGES[input.status] ?? ""}\n\n請登入系統查看詳情。`;
          sendLinePush({
            lineUserId: userRecord.lineUserId,
            message: lineMsg,
            event: `status_${input.status.toLowerCase()}` as any,
            actionUrl: "/dashboard/shipments",
          }).catch((err) => logger.error("LINE Push", "Batch status notification failed", err));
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
