/**
 * 自動開立發票服務
 * 在儲值核准或集運單付款完成後自動觸發開立電子發票
 */
import { getSettingByKey, createInvoice, getUserById } from "../db";
import { issueInvoice } from "./amego";

/**
 * 讀取自動開立發票設定
 */
async function getAutoInvoiceSettings() {
  const [enabled, onTopup, onShipment, carrierType, taxType] = await Promise.all([
    getSettingByKey("auto_invoice_enabled"),
    getSettingByKey("auto_invoice_on_topup"),
    getSettingByKey("auto_invoice_on_shipment"),
    getSettingByKey("invoice_default_carrier_type"),
    getSettingByKey("invoice_default_tax_type"),
  ]);
  const parseBool = (v: any) => v === true || v === "true";
  return {
    enabled: parseBool(enabled?.value),
    onTopup: parseBool(onTopup?.value),
    onShipment: parseBool(onShipment?.value),
    carrierType: (carrierType?.value as string) || "1",
    taxType: Number(taxType?.value ?? 1),
  };
}

/**
 * 為錢包儲值自動開立發票
 * @param userId 用戶 ID
 * @param walletId 錢包 ID
 * @param transactionId 交易 ID（用於 orderId）
 * @param amount 儲值金額（含稅）
 */
export async function autoIssueTopupInvoice(params: {
  userId: number;
  walletId: number;
  transactionId: number;
  amount: number;
}) {
  const settings = await getAutoInvoiceSettings();
  if (!settings.enabled || !settings.onTopup) {
    console.log(`[AutoInvoice] Topup invoice skipped: enabled=${settings.enabled}, onTopup=${settings.onTopup}`);
    return null;
  }

  const user = await getUserById(params.userId);
  if (!user) {
    console.error(`[AutoInvoice] User not found: userId=${params.userId}`);
    return null;
  }

  const orderId = `TOPUP-${params.transactionId}-${Date.now()}`;
  const amount = Math.round(params.amount); // 確保整數

  // 載具設定：若使用者有手機條碼或自然人憑證，優先使用；否則用系統預設
  const carrierType = settings.carrierType;
  const carrierId = ""; // 系統預設載具不需要 ID（會員載具 type=1 不需要 carrierId）

  const invoiceParams = {
    orderId,
    buyerIdentifier: user.defaultTaxId || "0000000000",
    buyerName: user.defaultInvoiceTitle || user.name || "消費者",
    buyerEmail: user.email || undefined,
    carrierType: carrierType !== "0" ? carrierType : undefined, // 0=不使用載具（紙本）
    carrierId1: carrierId || undefined,
    carrierId2: carrierId || undefined,
    taxType: settings.taxType,
    mainRemark: `錢包儲值 - 交易編號 ${params.transactionId}`,
    items: [
      {
        description: "錢包儲值",
        quantity: 1,
        unitPrice: amount,
        amount: amount,
      },
    ],
  };

  try {
    console.log(`[AutoInvoice] Issuing topup invoice: orderId=${orderId}, userId=${params.userId}, amount=${amount}`);
    const result = await issueInvoice(invoiceParams);
    console.log(`[AutoInvoice] Topup invoice result: code=${result.code}, msg=${result.msg}, invoiceNumber=${result.invoice_number}`);

    // 計算稅額
    const hasBuyerBan = invoiceParams.buyerIdentifier && invoiceParams.buyerIdentifier !== "0000000000";
    const taxAmount = hasBuyerBan ? Math.round(amount / 1.05 * 0.05) : 0;
    const salesAmount = amount - taxAmount;

    const invoiceId = await createInvoice({
      orderId,
      userId: params.userId,
      shipmentId: null,
      invoiceNumber: result.code === 0 ? result.invoice_number : null,
      invoiceDate: result.code === 0 ? new Date(result.invoice_time * 1000) : null,
      randomNumber: result.code === 0 ? result.random_number : null,
      buyerIdentifier: invoiceParams.buyerIdentifier || "0000000000",
      buyerName: invoiceParams.buyerName || "消費者",
      buyerEmail: invoiceParams.buyerEmail || null,
      carrierType: invoiceParams.carrierType || null,
      carrierId: invoiceParams.carrierId1 || null,
      npoban: null,
      salesAmount: String(salesAmount),
      taxAmount: String(taxAmount),
      totalAmount: String(amount),
      items: invoiceParams.items,
      status: result.code === 0 ? "issued" : "error",
      amegoResponse: result,
      errorMessage: result.code !== 0 ? result.msg : null,
    });

    return { invoiceId, success: result.code === 0, invoiceNumber: result.invoice_number, message: result.msg };
  } catch (err: any) {
    console.error(`[AutoInvoice] Topup invoice failed: ${err.message}`);
    // 記錄失敗的發票（不阻斷主流程）
    try {
      await createInvoice({
        orderId,
        userId: params.userId,
        shipmentId: null,
        invoiceNumber: null,
        invoiceDate: null,
        randomNumber: null,
        buyerIdentifier: invoiceParams.buyerIdentifier || "0000000000",
        buyerName: invoiceParams.buyerName || "消費者",
        buyerEmail: invoiceParams.buyerEmail || null,
        carrierType: invoiceParams.carrierType || null,
        carrierId: null,
        npoban: null,
        salesAmount: "0",
        taxAmount: "0",
        totalAmount: String(amount),
        items: invoiceParams.items,
        status: "error",
        amegoResponse: null,
        errorMessage: err.message,
      });
    } catch (dbErr) {
      console.error("[AutoInvoice] Failed to save error invoice record:", dbErr);
    }
    return null;
  }
}

/**
 * 為集運單付款自動開立發票
 * @param userId 用戶 ID
 * @param shipmentId 集運單 ID
 * @param shipmentNo 集運單號
 * @param amount 付款金額（含稅）
 * @param taxId 統一編號（可選）
 * @param invoiceTitle 發票抬頭（可選）
 */
export async function autoIssueShipmentInvoice(params: {
  userId: number;
  shipmentId: number;
  shipmentNo: string;
  amount: number;
  taxId?: string | null;
  invoiceTitle?: string | null;
  buyerEmail?: string | null;
}) {
  const settings = await getAutoInvoiceSettings();
  if (!settings.enabled || !settings.onShipment) {
    console.log(`[AutoInvoice] Shipment invoice skipped: enabled=${settings.enabled}, onShipment=${settings.onShipment}`);
    return null;
  }

  const user = await getUserById(params.userId);
  if (!user) {
    console.error(`[AutoInvoice] User not found: userId=${params.userId}`);
    return null;
  }

  const orderId = `SHIP-${params.shipmentNo}-${Date.now()}`;
  const amount = Math.round(params.amount);

  // 優先使用集運單上的發票資訊，其次用使用者預設
  const buyerIdentifier = params.taxId || user.defaultTaxId || "0000000000";
  const buyerName = params.invoiceTitle || user.defaultInvoiceTitle || user.name || "消費者";
  const buyerEmail = params.buyerEmail || user.email || undefined;
  const carrierType = settings.carrierType;

  const invoiceParams = {
    orderId,
    buyerIdentifier,
    buyerName,
    buyerEmail,
    carrierType: carrierType !== "0" ? carrierType : undefined,
    carrierId1: undefined,
    carrierId2: undefined,
    taxType: settings.taxType,
    mainRemark: `集運單付款 - ${params.shipmentNo}`,
    items: [
      {
        description: `集運服務 - ${params.shipmentNo}`,
        quantity: 1,
        unitPrice: amount,
        amount: amount,
      },
    ],
  };

  try {
    console.log(`[AutoInvoice] Issuing shipment invoice: orderId=${orderId}, shipmentId=${params.shipmentId}, amount=${amount}`);
    const result = await issueInvoice(invoiceParams);
    console.log(`[AutoInvoice] Shipment invoice result: code=${result.code}, msg=${result.msg}, invoiceNumber=${result.invoice_number}`);

    const hasBuyerBan = buyerIdentifier && buyerIdentifier !== "0000000000";
    const taxAmount = hasBuyerBan ? Math.round(amount / 1.05 * 0.05) : 0;
    const salesAmount = amount - taxAmount;

    const invoiceId = await createInvoice({
      orderId,
      userId: params.userId,
      shipmentId: params.shipmentId,
      invoiceNumber: result.code === 0 ? result.invoice_number : null,
      invoiceDate: result.code === 0 ? new Date(result.invoice_time * 1000) : null,
      randomNumber: result.code === 0 ? result.random_number : null,
      buyerIdentifier: buyerIdentifier || "0000000000",
      buyerName: buyerName || "消費者",
      buyerEmail: buyerEmail || null,
      carrierType: invoiceParams.carrierType || null,
      carrierId: null,
      npoban: null,
      salesAmount: String(salesAmount),
      taxAmount: String(taxAmount),
      totalAmount: String(amount),
      items: invoiceParams.items,
      status: result.code === 0 ? "issued" : "error",
      amegoResponse: result,
      errorMessage: result.code !== 0 ? result.msg : null,
    });

    return { invoiceId, success: result.code === 0, invoiceNumber: result.invoice_number, message: result.msg };
  } catch (err: any) {
    console.error(`[AutoInvoice] Shipment invoice failed: ${err.message}`);
    try {
      await createInvoice({
        orderId,
        userId: params.userId,
        shipmentId: params.shipmentId,
        invoiceNumber: null,
        invoiceDate: null,
        randomNumber: null,
        buyerIdentifier: buyerIdentifier || "0000000000",
        buyerName: buyerName || "消費者",
        buyerEmail: buyerEmail || null,
        carrierType: invoiceParams.carrierType || null,
        carrierId: null,
        npoban: null,
        salesAmount: "0",
        taxAmount: "0",
        totalAmount: String(amount),
        items: invoiceParams.items,
        status: "error",
        amegoResponse: null,
        errorMessage: err.message,
      });
    } catch (dbErr) {
      console.error("[AutoInvoice] Failed to save error invoice record:", dbErr);
    }
    return null;
  }
}
