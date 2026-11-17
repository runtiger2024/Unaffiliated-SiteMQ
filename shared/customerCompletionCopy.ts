export const CUSTOMER_COMPLETION_REASONS: Readonly<Record<string, string>> = {
  SHIPMENT_ALREADY_COMPLETED: "已確認收貨完成。",
  REVISION_CONFLICT: "集運資料已更新，請重新載入後再確認。",
  DELIVERY_EVIDENCE_REQUIRED: "貨物尚未確認送達，請稍後重試或聯絡客服。",
  TAIWAN_LAST_MILE_REQUIRED: "台灣派送完成後才能確認收貨；自提不適用。",
  PAYMENT_EVIDENCE_REQUIRED: "付款尚待確認，請聯絡客服。",
  SOURCE_EVIDENCE_REQUIRED: "包裹資料尚待確認，請聯絡客服。",
};

export function customerCompletionReason(value: string | null | undefined): string {
  return value && Object.prototype.hasOwnProperty.call(CUSTOMER_COMPLETION_REASONS, value)
    ? CUSTOMER_COMPLETION_REASONS[value]
    : "目前尚無法確認收貨，請重新載入或聯絡客服。";
}

export function customerCompletionError(value: unknown): string {
  const message = value instanceof Error ? value.message : "";
  if (!message || /伺服器|證據|快照|本版|REVISION_|SOURCE_|EVIDENCE_|requestKey|expectedRevision|SQL|stack/i.test(message)) {
    return "收貨確認尚未完成，請重新載入確認結果或聯絡客服。";
  }
  return message;
}
