export type InvoiceWork = 'review' | 'issue' | 'void' | 'allowance' | 'face' | 'order' | 'history';

/** Only selects the existing writer's presentation; the server remains authoritative. */
export function invoiceAdjustmentRestriction(data: {
  business: string; status: string; invoiceNumber: string | null;
  originalFace: { orderKey: string }; allowedActions: readonly string[];
}) {
  if (data.business === 'MALL' || /^MALL-/i.test(data.originalFace.orderKey)) return '商城作廢與折讓請由原商城訂單處理，不能使用一般手填票面。';
  if (data.business === 'SHIPMENT' || /^SH-/i.test(data.originalFace.orderKey)) return '集運單作廢與折讓請由原集運單受控入口核對；海快案件不在此開放調整。';
  if (!data.invoiceNumber || data.status !== 'issued') return '須先確認原發票已開立；結果待確認、已作廢或已折讓的案件不在此重送。';
  if (!data.allowedActions.includes('VIEW_ORIGINAL')) return '目前未提供可查看原票的條件，請先重新讀取或交接核對。';
  return null;
}

export function legacyInvoiceDraftDirty(action: 'issue' | 'void' | 'allowance', values: {
  issueForm: Record<string, string>; reason: string; items: readonly { description: string; quantity: number; unitPrice: number; amount: number }[];
  initialItems: readonly { description: string; quantity: number; unitPrice: number; amount: number }[];
}) {
  if (action === 'issue') return Object.values(values.issueForm).some(value => value !== '');
  return values.reason !== '' || (action === 'allowance' && JSON.stringify(values.items) !== JSON.stringify(values.initialItems));
}
