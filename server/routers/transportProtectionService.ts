import { transportProtectionConfigSchema } from "../../shared/transportProtectionSchemas";
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { eq, sql } from 'drizzle-orm';
import { adminProcedure, router } from '../_core/trpc';
import { database } from '../services/mallCore';
import { systemSettings, shipmentServiceItems } from '../../drizzle/schema';
import { TRANSPORT_PROTECTION_SETTING, readTransportProtectionConfig, reservedProtectionServiceId } from '../../shared/transportProtectionService';
import { assertTransportProtectionAdmin } from '../services/transportProtectionAdminAccess';
const saveSchema = z.object({
  expectedConfig: transportProtectionConfigSchema.nullable(),
  name: z.string().trim().min(1).max(128), rateBps: z.number().int().min(0).max(10000),
  termsVersion: z.string().trim().min(1).max(64), termsText: z.string().trim().min(1).max(4000),
}).strict();
export const transportProtectionServiceRouter = router({
  adminGet: adminProcedure.query(async ({ ctx }) => {
    const db = await database();
    return db.transaction(async tx => {
      await assertTransportProtectionAdmin(tx, ctx.user.id);
      await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(hashtext(${TRANSPORT_PROTECTION_SETTING}))`);
      const [setting] = await tx.select().from(systemSettings).where(eq(systemSettings.key, TRANSPORT_PROTECTION_SETTING));
      const config = readTransportProtectionConfig(setting);
      const id = reservedProtectionServiceId(setting);
      const item = id ? (await tx.select().from(shipmentServiceItems).where(eq(shipmentServiceItems.id, id)))[0] ?? null : null;
      return { config, serviceItem: item, invalid: !!setting && (!config || !item) };
    });
  }),
  adminSave: adminProcedure.input(saveSchema).mutation(async ({ ctx, input }) => {
    const db = await database();
    return db.transaction(async tx => {
      await assertTransportProtectionAdmin(tx, ctx.user.id);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${TRANSPORT_PROTECTION_SETTING}))`);
      const [setting] = await tx.select().from(systemSettings).where(eq(systemSettings.key, TRANSPORT_PROTECTION_SETTING)).for('update');
      const previous = readTransportProtectionConfig(setting);
      if (setting && !previous || JSON.stringify(previous) !== JSON.stringify(input.expectedConfig)) throw new TRPCError({ code: 'CONFLICT', message: '保障設定已更新或無法確認，請重新讀取後再儲存' });
      if (previous && (previous.rateBps !== input.rateBps || previous.termsText !== input.termsText) && previous.termsVersion === input.termsVersion) throw new TRPCError({ code: 'BAD_REQUEST', message: '比例或賠付標準有變更時，請更新條款版本' });
      let id = previous?.serviceItemId;
      if (!id) {
        const created = await tx.insert(shipmentServiceItems).values({ name: input.name, price: 0, description: '按純基本運費比例計算', remark: input.termsText, isActive: false }).returning({ id: shipmentServiceItems.id });
        if (created.length !== 1) throw new TRPCError({code:"CONFLICT",message:"保障服務新增結果無法確認"});
        id = created[0].id;
      } else {
        const rows = await tx.update(shipmentServiceItems).set({ name: input.name, price: 0, description: '按純基本運費比例計算', remark: input.termsText, updatedAt: new Date() }).where(eq(shipmentServiceItems.id, id)).returning({ id: shipmentServiceItems.id });
        if (rows.length !== 1) throw new TRPCError({ code: 'CONFLICT', message: '原保障服務項目不存在，請聯繫客服' });
      }
      const config = transportProtectionConfigSchema.parse({ version: 1, serviceItemId: id, rateBps: input.rateBps, basis: 'BASIC_FREIGHT', rounding: 'TWD_HALF_UP', termsVersion: input.termsVersion, termsText: input.termsText });
      await tx.insert(systemSettings).values({ key: TRANSPORT_PROTECTION_SETTING, value: config, category: 'features' }).onConflictDoUpdate({ target: systemSettings.key, set: { value: config, updatedAt: new Date() } });
      return { config, createdInactive: previous === null };
    });
  }),
  adminSetActive: adminProcedure.input(z.object({ expectedConfig: transportProtectionConfigSchema, expectedIsActive: z.boolean(), isActive: z.boolean() }).strict()).mutation(async ({ ctx, input }) => {
    const db = await database();
    return db.transaction(async tx => {
      await assertTransportProtectionAdmin(tx, ctx.user.id);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${TRANSPORT_PROTECTION_SETTING}))`);
      const [setting] = await tx.select().from(systemSettings).where(eq(systemSettings.key, TRANSPORT_PROTECTION_SETTING)).for('update');
      const config = readTransportProtectionConfig(setting);
      if (!config || JSON.stringify(config) !== JSON.stringify(input.expectedConfig)) throw new TRPCError({ code: 'CONFLICT', message: '保障設定已更新，請重新讀取' });
      const [item] = await tx.select().from(shipmentServiceItems).where(eq(shipmentServiceItems.id, config.serviceItemId)).for('update');
      if (!item || item.isActive !== input.expectedIsActive) throw new TRPCError({ code: 'CONFLICT', message: '保障服務狀態已更新，請重新讀取' });
      const rows = await tx.update(shipmentServiceItems).set({ isActive: input.isActive, updatedAt: new Date() }).where(eq(shipmentServiceItems.id, config.serviceItemId)).returning({ id: shipmentServiceItems.id });
      if (rows.length !== 1) throw new TRPCError({ code: 'CONFLICT', message: '保障服務更新結果無法確認' });
      return { isActive: input.isActive };
    });
  }),
});
