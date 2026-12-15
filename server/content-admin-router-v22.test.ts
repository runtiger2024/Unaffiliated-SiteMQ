import { beforeEach, expect, it, vi } from 'vitest';
const mem = vi.hoisted(() => ({ role: 'admin', active: true, templates: [] as any[], write: vi.fn(), remove: vi.fn(), log: vi.fn(), grant: [] as string[] }));
vi.mock('./db', async importOriginal => ({ ...(await importOriginal<any>()), getDb: async () => ({}), getUserPermissions: async () => mem.grant, listLinePushTemplates: async () => mem.templates, upsertLinePushTemplate: mem.write, deleteLinePushTemplate: mem.remove, createActivityLog: mem.log }));
vi.mock('./services/adminPermissionMatrix', async importOriginal => ({ ...(await importOriginal<any>()), persistentActor: async (_db: unknown, id: number) => { if (!mem.active) { const { TRPCError } = await import('@trpc/server'); throw new TRPCError({ code: 'FORBIDDEN' }); } return { user: { id, role: mem.role, isActive: true, email: 'synthetic@example.invalid' } }; } }));
import { contentRouter } from './routers/admin/content';
import { router } from './_core/trpc';
import { LINE_NOTIFICATION_EVENTS } from '../shared/lineNotificationEvents';
const root = router({ admin: contentRouter });
const caller = () => root.createCaller({ user: { id: 11, role: 'admin' }, req: { headers: {} }, res: {} } as any);
beforeEach(() => { vi.clearAllMocks(); mem.role = 'admin'; mem.active = true; mem.grant = []; mem.templates = []; });
it('真 router 列現行事件，封存歷史資料不復活或刪除', async () => {
  mem.templates = [{ event: 'agent_application_admin', title: 'historical', body: 'historical' }, { event: 'payment_proof_admin', title: '憑證待審', body: '{{message}}', isEnabled: true }];
  const result = await caller().admin.pushTemplates.list();
  expect(result.map(item => item.event)).toEqual(LINE_NOTIFICATION_EVENTS.map(event => event.key));
  expect(result.find(item => item.event === 'payment_proof_admin')).toMatchObject({ title: '憑證待審' }); expect(mem.write).not.toHaveBeenCalled(); expect(mem.remove).not.toHaveBeenCalled();
});
it('真 router 保存原付款憑證模板且只寫記憶替身與稽核', async () => {
  await expect(caller().admin.pushTemplates.upsert({ event: 'payment_proof_admin', title: '付款憑證待審', body: '{{message}}', isAdminTarget: true, isEnabled: true })).resolves.toEqual({ success: true });
  expect(mem.write).toHaveBeenCalledWith({ event: 'payment_proof_admin', title: '付款憑證待審', body: '{{message}}', isAdminTarget: true, isEnabled: true }); expect(mem.log).toHaveBeenCalledTimes(1);
});
it.each(['agent_application_admin', 'agent_payment_proof_admin', 'agent_subscription_approved', 'furniture_status', 'made_up'])('不提供封存或未知事件 %s 新編輯與刪除', async event => {
  await expect(caller().admin.pushTemplates.upsert({ event, title: '合成', body: '{{message}}' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  await expect(caller().admin.pushTemplates.delete({ event })).rejects.toMatchObject({ code: 'BAD_REQUEST' }); expect(mem.write).not.toHaveBeenCalled(); expect(mem.remove).not.toHaveBeenCalled();
});
it('persisted 降權停用仍拒絕 captured admin session，不拓權', async () => {
  mem.role = 'user'; await expect(caller().admin.pushTemplates.list()).rejects.toMatchObject({ code: 'FORBIDDEN' });
  mem.role = 'admin'; mem.active = false; await expect(caller().admin.pushTemplates.upsert({ event: 'payment_proof_admin', title: '合成', body: '{{message}}' })).rejects.toMatchObject({ code: 'FORBIDDEN' }); expect(mem.write).not.toHaveBeenCalled();
});
