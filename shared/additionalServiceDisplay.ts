/** Read-only display projection. Never use these rows to calculate a quote or payable. */
export type AdditionalServiceDisplay = {
  id: string; name: string; description: string | null; remark: string | null; note: string | null;
  price: number | null; pricingBasis?: string; displaySource: 'snapshot' | 'legacy_settings' | 'missing';
};
export type ServiceSettingDisplay = { id: number | string; name?: unknown; description?: unknown; remark?: unknown; price?: unknown; pricingBasis?: unknown };
const text = (v: unknown): string | null => typeof v === 'string' && v.trim() ? v.trim() : null;
const object = (v: unknown): Record<string, unknown> | null => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
export function serviceDisplayMoney(v: unknown): number | null {
  if (!(typeof v === 'number' || typeof v === 'string' && v.trim() && /^\d+(?:\.\d+)?$/.test(v.trim()))) return null;
  const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null;
}
export function selectedAdditionalServices(raw: unknown): Array<{ id: string; value: Record<string, unknown> | null }> {
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { return []; } }
  const entries: Array<[string, unknown]> = Array.isArray(raw)
    ? raw.map(value => [String(object(value)?.id ?? object(value)?.serviceItemId ?? value), value])
    : Object.entries(object(raw) ?? {});
  const seen = new Set<string>();
  return entries.flatMap(([key, value]) => {
    const row = object(value), id = String(row?.id ?? row?.serviceItemId ?? key);
    if (value === false || value === null || row?.selected === false || seen.has(id)) return [];
    if (!row && value !== true && !(Array.isArray(raw) && /^(?:[1-9]\d*)$/.test(id))) return [];
    seen.add(id); return [{ id, value: row }];
  });
}
export function additionalServicesNeedSettings(raw: unknown): string[] {
  return selectedAdditionalServices(raw).filter(({ value }) => !text(value?.name) || /^\d+$/.test(text(value?.name) ?? '')).map(v => v.id).filter(id => /^[1-9]\d*$/.test(id));
}
export function additionalServiceDisplay(raw: unknown, settings: readonly ServiceSettingDisplay[] = []): AdditionalServiceDisplay[] {
  return selectedAdditionalServices(raw).map(({ id, value }) => {
    const name = text(value?.name), snapshot = !!name && !/^\d+$/.test(name);
    const fallback = snapshot ? undefined : settings.find(item => String(item.id) === id);
    const fallbackName = text(fallback?.name);
    const source = snapshot ? 'snapshot' : fallbackName && !/^\d+$/.test(fallbackName) ? 'legacy_settings' : 'missing';
    return { id, name: snapshot ? name! : source === 'legacy_settings' ? fallbackName! : '附加服務資料未完整保存，請聯繫客服',
      // A partial historical snapshot is not silently completed with today's terms.
      description: text(snapshot || value && 'description' in value ? value?.description : fallback?.description),
      remark: text(snapshot || value && 'remark' in value ? value?.remark : fallback?.remark),
      note: text(value?.note), price: source === 'missing' ? null : serviceDisplayMoney(value && 'price' in value ? value.price : value?.amount),
      ...(text(value?.pricingBasis) ? { pricingBasis: text(value?.pricingBasis)! } : {}), displaySource: source };
  });
}
/** Recipient is derived ONLY from an explicit customer-facing payment instruction, never a description/name. */
export function explicitServiceRecipient(remark: unknown): '司機' | '師傅' | null {
  const value = text(remark); if (!value) return null;
  if (/(?:直接|自行|現場)(?:支付|付款|付給|交付|付)(?:給|予|向)?(?:配送)?司機|(?:請|須|需)(?:直接)?(?:支付|付給|付)(?:給)?司機/.test(value)) return '司機';
  if (/(?:直接|自行|現場)(?:支付|付款|付給|交付|付)(?:給|予|向)?(?:組裝)?師傅|(?:請|須|需)(?:直接)?(?:支付|付給|付)(?:給)?師傅/.test(value)) return '師傅';
  return null;
}
export function additionalServicePriceText(service: Pick<AdditionalServiceDisplay, 'price' | 'remark' | 'displaySource' | 'pricingBasis'>): string {
  const recipient = explicitServiceRecipient(service.remark);
  if (recipient) return `直接支付${recipient}${/(?:非|不是|不由|不經|並非)平台|平台(?:不收|未收)/.test(service.remark ?? '') ? '，非平台收取' : '（依服務備註）'}`;
  if (service.pricingBasis === 'BASIC_FREIGHT_PERCENTAGE' && service.price === null) return '保障費待確認（不是零元）';
  if (service.price === null) return '金額未記錄／待確認，請聯繫客服';
  return service.price === 0 ? '免費（平台服務費 NT$ 0）' : `NT$ ${service.price.toLocaleString('zh-TW')}`;
}
export const LEGACY_SERVICE_NOTICE = '舊單未保存完整服務快照；名稱與提示依原服務設定顯示，非當時條款。歷史費用不重新計算。';
export function serviceSettingPriceText(service: ServiceSettingDisplay): string {
  return additionalServicePriceText({ price: serviceDisplayMoney(service.price), remark: text(service.remark), displaySource: 'snapshot', pricingBasis: text(service.pricingBasis) ?? undefined });
}
