import type { Router, Response } from 'express';
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import { TRPCError } from '@trpc/server';
import { getDb } from '../db';
import { persistentActor } from '../services/adminPermissionMatrix';

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
/** Read-only projection. No reservation, useItem, checkout or financial writes. */
export async function readShipmentCouponInventory(shipmentId: number, actorId: number, database?: Database) {
  const db = database ?? await getDb();
  if (!db) throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: '本人抵用券暫時無法確認' });
  return db.transaction(async tx => {
    await persistentActor(tx, actorId);
    const order = (await tx.execute(sql`SELECT id FROM shipments WHERE id=${shipmentId} AND "userId"=${actorId}`)).rows[0];
    if (!order) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到本人集運單' });
    const rows = (await tx.execute(sql`
      SELECT i.id,i.title,i.kind,i.status,i.benefit,
        EXISTS(SELECT 1 FROM piggy_coin_item_uses u WHERE u.inventory_id=i.id AND u.user_id=${actorId} AND u.order_kind='shipment' AND u.order_id=${shipmentId} AND u.state IN ('REQUESTED','CONSUMED')) AS selected
      FROM piggy_coin_inventory i
      WHERE i.user_id=${actorId} AND i.kind IN ('VOUCHER','SHIPPING_DISCOUNT')
        AND (i.benefit->>'scope' IS NULL OR i.benefit->>'scope'='shipment')
        AND NOT EXISTS(SELECT 1 FROM piggy_coin_item_uses u WHERE u.inventory_id=i.id AND (u.user_id<>${actorId} OR u.order_kind<>'shipment' OR u.order_id<>${shipmentId}) AND u.state IN ('REQUESTED','CONSUMED'))
        AND (i.status='AVAILABLE' OR (i.status='USED' AND i.used_order_kind='shipment' AND i.used_order_id=${shipmentId}))
      ORDER BY i.created_at DESC,i.id LIMIT 100
    `)).rows;
    return { items: rows.map(r => ({ id: r.id, title: r.title, kind: r.kind, status: r.status, selectedForShipment: r.selected === true, benefit: { ...(typeof (r.benefit as any)?.scope === 'string' ? { scope: (r.benefit as any).scope } : {}) } })) };
  });
}
/** Register AFTER the existing authenticated /api/v1 appUser guard. */
export function registerShipmentCouponInventoryAppRoutes(router: Router, helpers: {
  ok: (res: Response, data: unknown) => unknown;
  callerError: (res: Response, error: unknown, fallback: string) => unknown;
}, database?: Database) {
  router.get('/api/v1/shipments/:id/benefit-item/inventory', async (req, res) => {
    res.set('Cache-Control', 'no-store, private');
    const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).safeParse(req.params.id);
    const actorId = (req as any).appUser?.id;
    if (!Number.isSafeInteger(actorId) || actorId <= 0) return res.status(401).json({ data: null, error: { code: 'UNAUTHORIZED', message: '需要本人登入' }, meta: {} });
    if (!id.success || Object.keys(req.query).length) return res.status(400).json({ data: null, error: { code: 'BAD_REQUEST', message: '本人券查詢資料無效' }, meta: {} });
    try { return helpers.ok(res, await readShipmentCouponInventory(id.data, actorId, database)); }
    catch (error) { return helpers.callerError(res, error, '本人抵用券暫時無法確認'); }
  });
}
