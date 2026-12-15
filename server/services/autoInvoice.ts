/**
 * 自動開立電子發票服務
 *
 * 發票開立規則：
 * 1. 錢包儲值（DEPOSIT）核准後 → autoIssueTopupInvoice
 * 2. 集運單銀行轉帳付款核准後 → autoIssueShipmentInvoice
 * 3. 集運單錢包付款（即時扣款）→ 不開立（充值時已開立，避免重複）
 *
 * 載具規則：
 * - 有填統編（B2B）→ 發票歸公司，不設載具
 * - 無統編 + 無指定載具 → 自動以 email 作為會員載具（CarrierType=1）
 * - 無統編 + 有手機條碼 → CarrierType=3
 *
 * 設計原則：
 * - 所有函式均為 fire-and-forget，不拋出錯誤，避免影響主流程
 * - 冪等性保護：透過 orderId 唯一性避免重複開立
 * - parseBool 處理 PostgreSQL JSON 欄位返回 boolean 或 string 的情況
 */

import { getSettingByKey, getUserById, getShipmentById, createInvoice, getInvoiceByOrderId } from "../db";
import { issueInvoice, isAmegoSuccess } from "./amego";
import { logger } from "../utils/logger";
import { isV398SeaExpressSnapshot } from "./seaExpressSettlement";
import { issueV398SeaInvoice } from "./v398Invoice";
import { effectiveInvoiceEmail } from "./v414InvoiceEmail";

// ─── 解析布林設定值（處理 PostgreSQL JSON 欄位返回 boolean 或 string 的情況）───
function parseBool(val: unknown): boolean {
  return val === true || val === "true";
}

// ─── 讀取自動開立設定 ───
async function getAutoInvoiceConfig() {
  const [enabled, onTopup, onShipment, carrierType, taxType] = await Promise.all([
    getSettingByKey("auto_invoice_enabled"),
    getSettingByKey("auto_invoice_on_topup"),
    getSettingByKey("auto_invoice_on_shipment"),
    getSettingByKey("invoice_default_carrier_type"),
    getSettingByKey("invoice_default_tax_type"),
  ]);
  return {
    enabled: parseBool(enabled?.value),
    onTopup: parseBool(onTopup?.value),
    onShipment: parseBool(onShipment?.value),
    // carrierType "0" 表示不使用載具（紙本）
    carrierType: String(carrierType?.value ?? "1"),
    taxType: parseInt(String(taxType?.value ?? "1"), 10),
  };
}

// ─── 計算稅額（根據光茂 API 規格）───
function calcTaxAmounts(totalAmount: number, hasTaxId: boolean) {
  if (!hasTaxId) {
    // 不打統編（B2C）：SalesAmount = TotalAmount, TaxAmount = 0
    return { salesAmount: totalAmount, taxAmount: 0 };
  }
  // 打統編（B2B）：TaxAmount = TotalAmount - Round(TotalAmount / 1.05), SalesAmount = TotalAmount - TaxAmount
  const taxAmount = totalAmount - Math.round(totalAmount / 1.05);
  const salesAmount = totalAmount - taxAmount;
  return { salesAmount, taxAmount };
}

// ─── 自動開立錢包儲值發票 ───
export async function autoIssueTopupInvoice(opts: {
  userId: number;
  amount: number;
  /** 唯一訂單 ID，通常為 "TOPUP-{transactionId}" 或 "TOPUP-TRANSFER-{transferId}" */
  orderId: string;
  /** 覆寫統編（儲值申請時填寫的），優先於會員預設 */
  overrideTaxId?: string;
  /** 覆寫發票抬頭（儲值申請時填寫的），優先於會員預設 */
  overrideInvoiceTitle?: string;
}) {
  try {
    const config = await getAutoInvoiceConfig();
    if (!config.enabled || !config.onTopup) {
      logger.info("AutoInvoice", `錢包儲值自動開立已停用，跳過 orderId=${opts.orderId}`);
      return null;
    }

    // 冪等性檢查：避免重複開立
    const existing = await getInvoiceByOrderId(opts.orderId);
    if (existing) {
      logger.info("AutoInvoice", `發票已存在，跳過 orderId=${opts.orderId}`);
      return existing;
    }

    const user = await getUserById(opts.userId);
    if (!user) throw new Error(`找不到使用者 userId=${opts.userId}`);

    // 優先使用本次申請填寫的統編/抬頭，其次使用會員預設值
    const taxId = opts.overrideTaxId || user.defaultTaxId || "";
    const invoiceTitle = opts.overrideInvoiceTitle || user.defaultInvoiceTitle || user.name || "消費者";
    const buyerEmail = effectiveInvoiceEmail(user) || "";

    const buyerIdentifier = taxId || "0000000000";
    const buyerName = invoiceTitle;
    const amount = Math.round(opts.amount);
    const hasTaxId = !!taxId && taxId !== "0000000000";
    const { salesAmount, taxAmount } = calcTaxAmounts(amount, hasTaxId);

    // 呼叫光茂 API 開立發票
    // 無統編時，amego.ts 會自動以 email 作為會員載具（CarrierType=1）
    const result = await issueInvoice({
      orderId: opts.orderId,
      buyerIdentifier,
      buyerName,
      buyerEmail,
      // 有統編時不設載具；無統編時 amego.ts 自動設 email 載具
      carrierType: hasTaxId ? undefined : (config.carrierType !== "0" ? config.carrierType : undefined),
      taxType: config.taxType,
      items: [{
        description: "錢包儲值",
        quantity: 1,
        unitPrice: amount,
        amount,
      }],
    });

    // 使用統一的成功判斷函式
    const isSuccess = isAmegoSuccess(result);

    // 儲存發票記錄至資料庫
    await createInvoice({
      orderId: opts.orderId,
      userId: opts.userId,
      invoiceNumber: isSuccess ? (result?.invoice_number ?? null) : null,
      invoiceDate: isSuccess ? new Date() : null,
      randomNumber: isSuccess ? (result?.random_number ?? null) : null,
      buyerIdentifier,
      buyerName,
      buyerEmail,
      carrierType: hasTaxId ? null : (config.carrierType !== "0" ? config.carrierType : null),
      salesAmount: String(salesAmount),
      taxAmount: String(taxAmount),
      totalAmount: String(amount),
      items: [{ description: "錢包儲值", quantity: 1, unitPrice: amount, amount }],
      status: isSuccess ? "issued" : "error",
      amegoResponse: result,
      errorMessage: isSuccess ? null : (result?.msg || JSON.stringify(result)),
    });

    if (isSuccess) {
      logger.info("AutoInvoice", `錢包儲值發票開立成功 orderId=${opts.orderId} invoiceNumber=${result?.invoice_number}`);
    } else {
      logger.error("AutoInvoice", `錢包儲值發票開立失敗 orderId=${opts.orderId} code=${result?.code} msg=${result?.msg}`);
    }

    return result;
  } catch (err) {
    // 不拋出錯誤，避免影響主流程（儲值核准）
    logger.error("AutoInvoice", `錢包儲值發票開立異常 orderId=${opts.orderId}`, err);
    // 嘗試記錄錯誤到資料庫（best-effort）
    try {
      const existing = await getInvoiceByOrderId(opts.orderId);
      if (!existing) {
        await createInvoice({
          orderId: opts.orderId,
          userId: opts.userId,
          salesAmount: "0",
          taxAmount: "0",
          totalAmount: String(Math.round(opts.amount)),
          items: [{ description: "錢包儲值", quantity: 1, unitPrice: Math.round(opts.amount), amount: Math.round(opts.amount) }],
          status: "error",
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    } catch { /* ignore */ }
    return null;
  }
}

// ─── 自動開立集運單發票 ───
export async function autoIssueShipmentInvoice(opts: {
  userId: number;
  shipmentId: number;
  shipmentNo: string;
  amount: number;
  /** 付款方式：WALLET 付款不開立（充值時已開立）*/
  paymentMethod?: string;
  /** 覆寫統編（集運單上填寫的），優先於會員預設 */
  overrideTaxId?: string;
  /** 覆寫發票抬頭（集運單上填寫的），優先於會員預設 */
  overrideInvoiceTitle?: string;
}) {
  let legacyFailureRecordingAllowed = false;
  try {
    // 錢包付款不開立集運單發票（充值時已開立，避免重複）
    if (opts.paymentMethod === "WALLET") {
      logger.info("AutoInvoice", `錢包付款集運單不重複開立發票 shipmentNo=${opts.shipmentNo}`);
      return null;
    }

    // Unlocked read routes only. Every V398 reservation/finish independently
    // re-locks the parent and validates the complete frozen measurement.
    const shipment = await getShipmentById(opts.shipmentId);
    const seaExpress = isV398SeaExpressSnapshot(shipment?.breakdownJson);
    legacyFailureRecordingAllowed = !seaExpress;
    const config = await getAutoInvoiceConfig();
    if (!config.enabled || !config.onShipment) {
      logger.info("AutoInvoice", `集運單自動開立已停用，跳過 shipmentNo=${opts.shipmentNo}`);
      return null;
    }

    const orderId = `SH-${opts.shipmentNo}`;

    if (seaExpress) {
      const user = await getUserById(opts.userId);
      if (!user || user.id !== opts.userId) throw new Error("SEA_AUTO_INVOICE_USER_REQUIRED");
      const existing = await getInvoiceByOrderId(orderId);
      const taxId = opts.overrideTaxId || shipment?.taxId?.trim() || user.defaultTaxId || "";
      const invoiceTitle = opts.overrideInvoiceTitle || shipment?.invoiceTitle?.trim() || user.defaultInvoiceTitle || user.name || "消費者";
      const hasTaxId = !!taxId && taxId !== "0000000000";
      const sea = await issueV398SeaInvoice({
        relatedType: "shipment", relatedId: opts.shipmentId, orderId,
        // opts.amount identifies the original payment, not cash-offset invoice
        // payable. The sea guard derives and locks actual paid amount itself.
        existingInvoiceId: existing?.id,
        // Replay/retry keeps the original persisted buyer/carrier payload.
        ...(existing ? {} : {
          buyerIdentifier: taxId || "0000000000", buyerName: invoiceTitle,
          buyerEmail: effectiveInvoiceEmail(user) || undefined,
          carrierType: hasTaxId || config.carrierType === "0" ? undefined : config.carrierType,
        }),
      }, { role: "MEMBER", id: opts.userId });
      if (!sea.handled) throw new Error("SEA_AUTO_INVOICE_MARKER_CHANGED");
      return sea.value.invoice;
    }

    // 冪等性檢查：避免重複開立
    const existing = await getInvoiceByOrderId(orderId);
    if (existing) {
      logger.info("AutoInvoice", `集運單發票已存在，跳過 orderId=${orderId}`);
      return existing;
    }

    const user = await getUserById(opts.userId);
    if (!user) throw new Error(`找不到使用者 userId=${opts.userId}`);

    // 優先使用明確覆寫，再讀取本次集運單資料；舊訂單才回落會員預設值。
    // 因此企業可於單筆結帳指定統編，不會被日後修改的會員預設資料覆蓋。
    const shipmentTaxId = typeof shipment?.taxId === "string" ? shipment.taxId.trim() : "";
    const shipmentInvoiceTitle = typeof shipment?.invoiceTitle === "string" ? shipment.invoiceTitle.trim() : "";
    const taxId = opts.overrideTaxId || shipmentTaxId || user.defaultTaxId || "";
    const invoiceTitle = opts.overrideInvoiceTitle || shipmentInvoiceTitle || user.defaultInvoiceTitle || user.name || "消費者";
    const buyerEmail = effectiveInvoiceEmail(user) || "";

    const buyerIdentifier = taxId || "0000000000";
    const buyerName = invoiceTitle;
    // Failures below belong to the guarded original intent, never a guessed
    // rounded/error invoice written from a caller's payment.amount.
    legacyFailureRecordingAllowed=false;
    const {issueOriginalShipmentInvoice,readOriginalShipmentInvoiceAmount}=await import('./originalShipmentInvoice');
    const actualAmount=await readOriginalShipmentInvoiceAmount(opts.shipmentId,opts.userId);
    if(actualAmount===null){
      logger.info("AutoInvoice",`本單折抵後實付為零，不派送發票 shipmentNo=${opts.shipmentNo}`);
      return null;
    }
    // Keep exact cents in the domain. The existing provider path has no proven
    // fractional-total support; block instead of silently rounding a real payment.
    if(!actualAmount.endsWith('.00'))throw new Error('FINANCE_REQUIRED: 實付含小數，發票供應商精度待確認，不得四捨五入');
    const amount = Number(actualAmount);
    const hasTaxId = !!taxId && taxId !== "0000000000";
    const { salesAmount, taxAmount } = calcTaxAmounts(amount, hasTaxId);

    let result:any;
    const saved=await issueOriginalShipmentInvoice({orderId,userId:opts.userId,shipmentId:opts.shipmentId,buyerIdentifier,buyerName,buyerEmail,carrierType:hasTaxId?null:(config.carrierType!=='0'?config.carrierType:null),salesAmount:String(salesAmount),taxAmount:String(taxAmount),totalAmount:String(amount),items:[{description:'理貨費',quantity:1,unitPrice:amount,amount}]},async()=>{
      result = await issueInvoice({
      orderId,
      buyerIdentifier,
      buyerName,
      buyerEmail,
      // 有統編時不設載具；無統編時 amego.ts 自動設 email 載具
      carrierType: hasTaxId ? undefined : (config.carrierType !== "0" ? config.carrierType : undefined),
      taxType: config.taxType,
      items: [{
        description: "理貨費",
        quantity: 1,
        unitPrice: amount,
        amount,
      }],
    });
      const accepted=isAmegoSuccess(result);
      return {status:accepted?'issued':'error',invoiceNumber:accepted?(result?.invoice_number??null):null,invoiceDate:accepted?new Date():null,randomNumber:accepted?(result?.random_number??null):null,amegoResponse:result,errorMessage:accepted?null:(result?.msg||'ORIGINAL_INVOICE_RESULT_UNKNOWN')};
    });
    const isSuccess=saved.status==='issued';

    if (isSuccess) {
      logger.info("AutoInvoice", `集運單發票開立成功 orderId=${orderId} invoiceNumber=${result?.invoice_number}`);
    } else {
      logger.error("AutoInvoice", `集運單發票開立失敗 orderId=${orderId} code=${result?.code} msg=${result?.msg}`);
    }

    return result;
  } catch (err) {
    // 不拋出錯誤，避免影響主流程
    logger.error("AutoInvoice", `集運單發票開立異常 shipmentNo=${opts.shipmentNo}`, err);
    // V398 intent failures (or an unreadable routing row) may not write a
    // legacy zero/error invoice. Its persistent reservation owns recovery.
    if (!legacyFailureRecordingAllowed) return null;
    // 嘗試記錄錯誤到資料庫（best-effort）
    try {
      const orderId = `SH-${opts.shipmentNo}`;
      const existing = await getInvoiceByOrderId(orderId);
      if (!existing) {
        await createInvoice({
          orderId,
          userId: opts.userId,
          shipmentId: opts.shipmentId,
          salesAmount: "0",
          taxAmount: "0",
          totalAmount: String(Math.round(opts.amount)),
          items: [{ description: "理貨費", quantity: 1, unitPrice: Math.round(opts.amount), amount: Math.round(opts.amount) }],
          status: "error",
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    } catch { /* ignore */ }
    return null;
  }
}
