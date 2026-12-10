import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { systemSettings, warehouses } from '../../drizzle/schema';
import { isConfiguredBillingCategory } from './billingCategories';
import { getDb } from '../db';
import { persistentActor } from './adminPermissionMatrix';

/** package_boxes.type remains varchar(32); no schema change in this repair. */
export const packagePricingTypeSchema = z.string().trim().min(1, '請選擇計價類別').max(32, '計價類別代碼最多32字元，請調整後台配置代碼');
export const PENDING_PACKAGE_PRICING = 'pending_review';
export type PackagePricingAuthority = { full: boolean; permissions: readonly string[] };
export function canSelectPackageBillingCategory(actor: PackagePricingAuthority): boolean {
  return actor.full || actor.permissions.includes('packages');
}

/** UI capability only. Every writer rechecks the same actor and scope inside TX. */
export async function canEditBoxBillingCategory(actorId: number, warehouseId: number | null | undefined): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: '暫時無法確認計價權限' });
  try {
    const actor = await persistentActor(db, actorId);
    if (!canSelectPackageBillingCategory(actor)) return false;
    if (!actor.full && (warehouseId == null || !actor.permissions.includes(`warehouse_scope:${warehouseId}`))) return false;
    if (warehouseId != null) {
      const [warehouse] = await db.select().from(warehouses).where(eq(warehouses.id, warehouseId));
      if (!warehouse?.isActive) return false;
    }
    return true;
  } catch (error) {
    if (error instanceof TRPCError && error.code === 'FORBIDDEN') return false;
    throw error;
  }
}

/** Selection is not claim approval, a fee calculation or a payment authorization. */
export function assertPackagePricingSelection(actor: PackagePricingAuthority, rawRateConfig: unknown, type: string): void {
  packagePricingTypeSchema.parse(type);
  if (type === PENDING_PACKAGE_PRICING) return;
  if (!canSelectPackageBillingCategory(actor)) {
    throw new TRPCError({ code: 'FORBIDDEN', message: '需要包裹管理計價權限；一般倉庫量測只能保留未核價，請勿提交計價類別' });
  }
  if (!isConfiguredBillingCategory(rawRateConfig, type)) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: '計價類別不存在或已停用，請重新載入正式費率類別' });
  }
}

/** Read via the caller's transaction after source/warehouse/package locks. The
 * shared row lock protects validation from a simultaneous existing settings edit. */
export async function readPackagePricingConfiguration(tx: any): Promise<unknown> {
  const [rate] = await tx.select().from(systemSettings).where(eq(systemSettings.key, 'rates_config')).for('share');
  return rate?.value;
}
export async function validatePackagePricingType(tx: any, actor: PackagePricingAuthority, type: string): Promise<string> {
  // Reject the permission attempt explicitly even when configuration is unavailable.
  if (type !== PENDING_PACKAGE_PRICING && !canSelectPackageBillingCategory(actor)) {
    assertPackagePricingSelection(actor, undefined, type);
  }
  assertPackagePricingSelection(actor, type === PENDING_PACKAGE_PRICING ? undefined : await readPackagePricingConfiguration(tx), type);
  return type;
}
