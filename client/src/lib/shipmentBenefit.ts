export type BenefitItem = { id: string; title: string; kind: 'VOUCHER' | 'SHIPPING_DISCOUNT'; status: 'AVAILABLE' | 'USED'; selectedForShipment: boolean };
export type BenefitQuote = { unit: 'TWD_CENTS'; shipmentId: number; revision: number; paymentId: number; inventoryId: string; title: string; eligibleMainCents: number; existingMainDiscountCents: number; totalDiscountCents: number; incrementalDiscountCents: number; grossCents: string; netCents: string; confirmationToken: string };
export type BenefitResult = Omit<BenefitQuote, 'confirmationToken'> & { operationKey: string; useId: string; replayed: boolean };
export type BenefitAPI = {
  inventory(input: { id: number }): Promise<unknown>;
  quote(input: { id: number; inventoryId: string }): Promise<unknown>;
  confirm(input: { id: number; inventoryId: string; expectedRevision: number; confirmationToken: string; operationKey: string }): Promise<unknown>;
  receipt(input: { id: number; key?: string }): Promise<unknown>;
};
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9-]{36}$/i.test(v);
const cents = (v: unknown): v is string => typeof v === 'string' && /^(0|[1-9]\d{0,13})$/.test(v);
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const invalid = (): never => { throw new Error('本人抵用券資料待確認，請只查原紀錄。'); };
export function benefitItems(raw: unknown): BenefitItem[] {
  if (!object(raw) || !Array.isArray(raw.items) || raw.items.length > 100) return invalid();
  const seen = new Set<string>();
  return raw.items.map(row => {
    if (!object(row) || !uuid(row.id) || seen.has(row.id) || typeof row.title !== 'string' || !row.title.trim() || row.title.length > 500 || !['VOUCHER', 'SHIPPING_DISCOUNT'].includes(String(row.kind)) || !['AVAILABLE', 'USED'].includes(String(row.status)) || typeof row.selectedForShipment !== 'boolean' || row.status === 'USED' && !row.selectedForShipment || row.benefit !== undefined && (!object(row.benefit) || row.benefit.scope !== undefined && row.benefit.scope !== 'shipment')) return invalid();
    seen.add(row.id); return { id: row.id, title: row.title, kind: row.kind as BenefitItem['kind'], status: row.status as BenefitItem['status'], selectedForShipment: row.selectedForShipment };
  });
}
export function benefitQuote(raw: unknown, id: number): BenefitQuote {
  if (!object(raw) || raw.unit !== 'TWD_CENTS' || raw.shipmentId !== id || !positive(raw.revision) || !positive(raw.paymentId) || !uuid(raw.inventoryId) || typeof raw.title !== 'string' || !raw.title.trim() || !['eligibleMainCents', 'existingMainDiscountCents', 'totalDiscountCents', 'incrementalDiscountCents'].every(k => Number.isSafeInteger(raw[k]) && Number(raw[k]) >= 0) || Number(raw.incrementalDiscountCents) <= 0 || Number(raw.totalDiscountCents) - Number(raw.existingMainDiscountCents) !== raw.incrementalDiscountCents || Number(raw.totalDiscountCents) > Number(raw.eligibleMainCents) || !cents(raw.grossCents) || !cents(raw.netCents) || BigInt(raw.grossCents) - BigInt(Number(raw.incrementalDiscountCents)) !== BigInt(raw.netCents) || typeof raw.confirmationToken !== 'string' || !/^[a-f0-9]{64}$/.test(raw.confirmationToken)) return invalid();
  return raw as BenefitQuote;
}
export function benefitResult(raw: unknown, id: number, original?: { key: string; quote: BenefitQuote }): BenefitResult {
  if (!object(raw) || typeof raw.operationKey !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(raw.operationKey) || !uuid(raw.useId) || typeof raw.replayed !== 'boolean') return invalid();
  benefitQuote({ ...raw, confirmationToken: '0'.repeat(64) }, id);
  if (original && (raw.operationKey !== original.key || raw.revision !== original.quote.revision + 1 || (['inventoryId', 'paymentId', 'title', 'eligibleMainCents', 'existingMainDiscountCents', 'totalDiscountCents', 'incrementalDiscountCents', 'grossCents', 'netCents'] as const).some(k => raw[k] !== original.quote[k]))) return invalid();
  return raw as BenefitResult;
}
export function benefitReceipt(raw: unknown, id: number, original?: { key: string; quote: BenefitQuote }): BenefitResult | null {
  if (object(raw) && raw.state === 'UNKNOWN' && Object.keys(raw).length === 1) return null;
  if (!object(raw) || raw.state !== 'CONFIRMED') return invalid();
  return benefitResult(raw.result, id, original);
}
