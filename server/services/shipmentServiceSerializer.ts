import { serviceDisplayMoney, type ServiceSettingDisplay } from '../../shared/additionalServiceDisplay';
export function serializeShipmentServiceItem(row: ServiceSettingDisplay & { protection?: unknown }) {
  return { id: String(row.id), name: typeof row.name === 'string' && row.name.trim() ? row.name : '服務名稱未記錄，請聯繫客服',
    price: row.pricingBasis === 'BASIC_FREIGHT_PERCENTAGE' ? null : serviceDisplayMoney(row.price),
    description: typeof row.description === 'string' ? row.description : null, remark: typeof row.remark === 'string' ? row.remark : null,
    ...(typeof row.pricingBasis === 'string' ? { pricingBasis: row.pricingBasis } : {}), ...(row.protection ? { protection: row.protection } : {}) };
}
/** Only selection and customer note cross the REST writer boundary. Server resolves metadata/price. */
export function serializeShipmentServiceSelection(raw: unknown): Record<string, true | { selected: true; note: string }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([id, value]) => /^[1-9]\d*$/.test(id) && (value === true || value && typeof value === 'object' && (value as { selected?: unknown }).selected === true)).map(([id, value]) => [id, value === true ? true : { selected: true, note: typeof (value as { note?: unknown }).note === 'string' ? (value as { note: string }).note.slice(0, 500) : '' }]));
}
