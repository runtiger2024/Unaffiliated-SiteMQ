import { TRPCError } from '@trpc/server';
import { asc, inArray } from 'drizzle-orm';
import { shipmentServiceItems } from '../../drizzle/schema';
import { getDb } from '../db';
import { additionalServiceDisplay, additionalServicesNeedSettings, type AdditionalServiceDisplay } from '../../shared/additionalServiceDisplay';
import type { ShipmentAdditionalService } from './transportProtectionService';
import type { WarehouseDb } from './warehouses';

/** Presentation-only lookup: includes disabled items, never overwrites historical JSON or money. */
export async function readShipmentAdditionalServiceDisplays(raws: readonly unknown[]): Promise<AdditionalServiceDisplay[][]> {
  const ids = Array.from(new Set(raws.flatMap(additionalServicesNeedSettings))).map(Number).filter(Number.isSafeInteger);
  let settings: Array<typeof shipmentServiceItems.$inferSelect> = [];
  if (ids.length) {
    const db = await getDb();
    if (db) settings = await db.select().from(shipmentServiceItems).where(inArray(shipmentServiceItems.id, ids)).orderBy(asc(shipmentServiceItems.id));
  }
  return raws.map(raw => additionalServiceDisplay(raw, settings));
}

/** Compare preflight server metadata/price to locked service rows before persistence; no repricing. */
export async function assertLockedAdditionalServiceSnapshots(tx: WarehouseDb, selected: readonly ShipmentAdditionalService[]): Promise<void> {
  const fixed = selected.filter(service => /^[1-9]\d*$/.test(service.id) && !service.transportProtection);
  if (!fixed.length) return;
  const rows = await tx.select().from(shipmentServiceItems).where(inArray(shipmentServiceItems.id, fixed.map(s => Number(s.id)))).orderBy(asc(shipmentServiceItems.id)).for('share');
  for (const service of fixed) {
    const row = rows.find(item => String(item.id) === service.id);
    if (!row || !row.isActive || row.name !== service.name || Number(row.price) !== service.price || (row.description ?? null) !== (service.description ?? null) || (row.remark ?? null) !== (service.remark ?? null)) {
      throw new TRPCError({ code: 'CONFLICT', message: '附加服務價格或提示已變更，請重新預覽' });
    }
  }
}
