export const LINE_NOTIFICATION_EVENTS = [
  { key: 'status_pending', label: '已審核', group: '集運單狀態變更', admin: false },
  { key: 'status_ocean_express', label: '已轉海快', group: '集運單狀態變更', admin: false },
  { key: 'status_processing', label: '已裝櫃', group: '集運單狀態變更', admin: false },
  { key: 'status_customs_inspection', label: '海關查驗', group: '集運單狀態變更', admin: false },
  { key: 'status_shipped', label: '派送中', group: '集運單狀態變更', admin: false },
  { key: 'status_delivered', label: '已送達', group: '集運單狀態變更', admin: false },
  { key: 'status_cancelled', label: '已取消', group: '集運單狀態變更', admin: false },
  { key: 'status_returned', label: '已退回', group: '集運單狀態變更', admin: false },
  { key: 'status_pending_payment', label: '待付款', group: '集運單狀態變更', admin: false },
  { key: 'status_awaiting_review', label: '付款審核中', group: '集運單狀態變更', admin: false },
  { key: 'fee_adjusted', label: '集運單費用調整', group: '費用與儲值', admin: false },
  { key: 'deposit_approved', label: '儲值審核通過', group: '費用與儲值', admin: false },
  { key: 'deposit_rejected', label: '儲值審核拒絕', group: '費用與儲值', admin: false },
  { key: 'mall_order', label: '商城訂單通知', group: '商城訂單', admin: false },
  { key: 'package_received', label: '包裹入庫通知', group: '包裹與認領', admin: false },
  { key: 'claim_review_approved', label: '認領審核通過', group: '包裹與認領', admin: false },
  { key: 'claim_review_rejected', label: '認領審核拒絕', group: '包裹與認領', admin: false },
  { key: 'overdue_reminder', label: '逾期付款提醒', group: '付款提醒', admin: false },
  { key: 'new_shipment_admin', label: '新集運單建立', group: '管理員通知', admin: true },
  { key: 'topup_request_admin', label: '新儲值申請', group: '管理員通知', admin: true },
  { key: 'payment_proof_admin', label: '新付款憑證上傳', group: '管理員通知', admin: true },
  { key: 'claim_request_admin', label: '無主包裹認領申請', group: '管理員通知', admin: true },
  { key: 'package_received_admin', label: '包裹入庫通知（管理員）', group: '管理員通知', admin: true },
  { key: 'package_pre_alert_admin', label: '客戶預報包裹（管理員）', group: '管理員通知', admin: true },
] as const;
export type LineNotificationEvent = typeof LINE_NOTIFICATION_EVENTS[number]['key'];
export const LINE_NOTIFICATION_EVENT_LABELS: Record<string, string> = Object.fromEntries(LINE_NOTIFICATION_EVENTS.map(event => [event.key, event.label]));
export const isLineNotificationEvent = (key: string): key is LineNotificationEvent => LINE_NOTIFICATION_EVENTS.some(event => event.key === key);
export function lineNotificationGroups(admin: boolean) {
  const groups = new Map<string, { group: string; description: string; events: { key: string; label: string; description: string }[] }>();
  for (const event of LINE_NOTIFICATION_EVENTS.filter(event => event.admin === admin)) {
    if (!groups.has(event.group)) groups.set(event.group, { group: event.group, description: admin ? '沿既有事件通知已綁定 LINE 的管理員' : '沿既有事件通知已綁定 LINE 的會員', events: [] });
    groups.get(event.group)!.events.push({ key: event.key, label: event.label, description: event.key === 'payment_proof_admin' ? '會員上傳集運單付款憑證時通知管理員審核' : event.key === 'overdue_reminder' ? '沿既有逾期付款提醒設定執行' : event.label });
  }
  return [...groups.values()];
}
/** Preserve unknown historical keys without offering a new switch for them. */
export function readLinePushSettings(value: unknown): Record<string, boolean> {
  const raw = typeof value === 'string' ? JSON.parse(value) : value;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.values(raw).some(v => typeof v !== 'boolean')) throw Error('推播設定格式無效');
  return { ...Object.fromEntries(LINE_NOTIFICATION_EVENTS.map(event => [event.key, true])), ...raw };
}
export function toggleCurrentLineEvents(settings: Record<string, boolean>, enabled: boolean) {
  return { ...settings, ...Object.fromEntries(LINE_NOTIFICATION_EVENTS.map(event => [event.key, enabled])) };
}
