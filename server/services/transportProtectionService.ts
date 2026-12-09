import { TRPCError } from '@trpc/server';
import { eq, inArray, asc, sql } from 'drizzle-orm';
import { getSettingByKey, listServiceItems } from '../db';
import { systemSettings, shipmentServiceItems } from '../../drizzle/schema';
import { readNewClientFeatures } from '../../shared/newClientFeatures';
import { TRANSPORT_PROTECTION_SETTING, readTransportProtectionConfig, reservedProtectionServiceId, type TransportProtectionConfig, type TransportProtectionSelection } from '../../shared/transportProtectionService';
import type { WarehouseDb } from './warehouses';
export type ShipmentAdditionalService = { id: string; name: string; price: number; description?: string | null; remark?: string | null; transportProtection?: TransportProtectionSelection };
export type ProtectionServiceContext = { config: TransportProtectionConfig | null; reservedId: number | null; enabled: boolean };
export async function readProtectionServiceContext(): Promise<ProtectionServiceContext> {
  const [stored, flags] = await Promise.all([getSettingByKey(TRANSPORT_PROTECTION_SETTING), getSettingByKey('feature_config')]);
  return { config: readTransportProtectionConfig(stored), reservedId: reservedProtectionServiceId(stored), enabled: readNewClientFeatures(flags).transportProtectionServiceEnabled };
}
export function resolveShipmentAdditionalServices(ids: readonly string[], items: readonly { id: number; name: string; price: unknown; description?: string | null; remark?: string | null; isActive?: boolean }[], context: ProtectionServiceContext): ShipmentAdditionalService[] {
  if (ids.length > 50 || new Set(ids).size !== ids.length || ids.some(id => !/^[1-9]\d*$/.test(id))) throw new TRPCError({ code: 'BAD_REQUEST', message: '附加服務選取無效，請重新選擇' });
  return ids.map(id => {
    const item = items.find(row => String(row.id) === id);
    if (!item || item.isActive !== true) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: '附加服務已停用或變更，請重新選擇' });
    if (item.id === context.reservedId) {
      if (!context.enabled || !context.config || context.config.serviceItemId !== item.id) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: '運輸保障尚未開放，請取消勾選後重新預覽' });
      return { id, name: item.name, price: 0, transportProtection: { kind: 'TRANSPORT_PROTECTION_V1', config: context.config } };
    }
    const price = Number(item.price);
    if (!Number.isFinite(price) || price < 0) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: '附加服務費用待確認' });
    return { id, name: item.name, price, description: item.description ?? null, remark: item.remark ?? null };
  });
}
export function assertExpectedProtectionConfig(selected: readonly ShipmentAdditionalService[], expected: unknown): void {
  const protections = selected.filter(service => service.transportProtection);
  if (!protections.length) return;
  const config = readTransportProtectionConfig(expected);
  if (protections.length !== 1 || !config || JSON.stringify(config) !== JSON.stringify(protections[0].transportProtection?.config)) throw new TRPCError({ code: 'CONFLICT', message: '保障比例或賠付標準已變更，請重新預覽' });
}
export async function memberShipmentServiceItems() {
  const [items, context] = await Promise.all([listServiceItems(), readProtectionServiceContext()]);
  return items.filter(item => item.id !== context.reservedId || context.enabled && !!context.config).map(item => item.id === context.reservedId && context.config
    ? { ...item, price: null, pricingBasis: 'BASIC_FREIGHT_PERCENTAGE' as const, protection: context.config, description: `純基本運費的 ${context.config.rateBps / 100}%；保障費四捨五入至元`, remark: context.config.termsText }
    : { ...item, pricingBasis: 'FIXED' as const, protection: null });
}
export function cleanShipmentAdditionalServices(raw: Record<string, unknown> | undefined, resolved: readonly ShipmentAdditionalService[], protectionAmount: number | null = null) {
  return Object.fromEntries(resolved.map(service => {
    const value = raw?.[service.id];
    const note = value && typeof value === 'object' && typeof (value as { note?: unknown }).note === 'string' ? String((value as { note: string }).note).slice(0, 500) : '';
    // Never spread client price/name/rate/base/snapshot fields into the saved record.
    return [service.id, { selected: true, note, id: service.id, name: service.name, description: service.description ?? null,
      remark: service.transportProtection?.config.termsText ?? service.remark ?? null,
      price: service.transportProtection ? protectionAmount : service.price,
      pricingBasis: service.transportProtection ? 'BASIC_FREIGHT_PERCENTAGE' : 'FIXED' }];
  }));
}
export async function assertLockedProtectionSelection(tx: WarehouseDb, selected: readonly ShipmentAdditionalService[]): Promise<void> {
  const protectedItems = selected.filter(item => item.transportProtection);
  if (!protectedItems.length) return;
  if (protectedItems.length !== 1) throw new TRPCError({ code: 'CONFLICT', message: '運輸保障不可重複計費' });
  const service = protectedItems[0];
  await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(hashtext(${TRANSPORT_PROTECTION_SETTING}))`);
  const settings = await tx.select().from(systemSettings).where(inArray(systemSettings.key, [TRANSPORT_PROTECTION_SETTING, 'feature_config'])).orderBy(asc(systemSettings.key)).for('share');
  const config = readTransportProtectionConfig(settings.find(row => row.key === TRANSPORT_PROTECTION_SETTING));
  const flags = readNewClientFeatures(settings.find(row => row.key === 'feature_config'));
  const [item] = await tx.select().from(shipmentServiceItems).where(eq(shipmentServiceItems.id, Number(service.id))).for('share');
  if (!flags.transportProtectionServiceEnabled || !config || !item?.isActive || item.name !== service.name || JSON.stringify(config) !== JSON.stringify(service.transportProtection?.config)) throw new TRPCError({ code: 'CONFLICT', message: '運輸保障名稱、比例或賠付標準已更新，請重新預覽' });
}
