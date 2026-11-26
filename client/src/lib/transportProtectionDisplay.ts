import { readTransportProtectionConfig, readTransportProtectionSnapshot, type TransportProtectionConfig } from '@shared/transportProtectionService';

export const PROTECTION_BASIS_TEXT = '只按純基本運費計算；不含低消補差、偏遠、超長超重、其他附加服務、積分折抵或付款費。';
export const protectionRateText = (config: TransportProtectionConfig) => `純基本運費 × ${config.rateBps / 100}%（四捨五入至元）`;
const record = (value: unknown): Record<string, unknown> | null => {
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch { return null; } }
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
};
export function savedProtection(raw: unknown) { return readTransportProtectionSnapshot(record(raw)?.transportProtectionService); }
export function pendingSeaShipment(raw: unknown): boolean {
  const row = record(raw);
  return row?.mode === 'sea_express' && row.settlementVersion === 398 && (row.measurementStatus !== 'measured' || row.requiresFinalPackingMeasurement !== false || typeof row.finalTotal !== 'number' || !Number.isFinite(row.finalTotal));
}
/** Only persisted frozen settlement context; never consult current service config. */
export function savedProtectionTerms(raw: unknown): { name: string; config: TransportProtectionConfig } | null {
  const snapshot = savedProtection(raw); if (snapshot) return snapshot;
  if (!pendingSeaShipment(raw)) return null;
  const context = record(record(raw)?.seaSettlementContext);
  if (!Array.isArray(context?.additionalServiceItems)) return null;
  for (const item of context.additionalServiceItems) {
    const row = record(item), selected = record(row?.transportProtection);
    if (selected?.kind !== 'TRANSPORT_PROTECTION_V1') continue;
    const config = readTransportProtectionConfig(selected.config);
    if (config && String(row?.id) === String(config.serviceItemId) && typeof row?.name === 'string' && row.name.trim()) return { name: row.name, config };
  }
  return null;
}
