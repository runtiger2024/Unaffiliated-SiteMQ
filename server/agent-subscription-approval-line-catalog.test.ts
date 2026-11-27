import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_PUSH_SETTINGS, PUSH_EVENT_LABELS, getLinePushSettings, isLinePushEnabled } from './linePush';
import { createPostgresAgentSubscriptionStore } from './services/agentSubscriptionStore';
import { createDefaultScheduledLineNotificationDispatcher } from './services/scheduledLineNotificationDispatcher';
const mocks = vi.hoisted(() => ({ setting: vi.fn() }));
vi.mock('./db', () => ({ getSettingByKey: mocks.setting, getDb: vi.fn(), getLinePushTemplateByEvent: vi.fn() }));
const event = 'agent_subscription_approved' as const;
describe('customer qualification approval independent LINE catalog and lazy wiring', () => {
  it('customer event default on, explicit false persists and is independent from manager/deposit events', async () => {
    expect(DEFAULT_PUSH_SETTINGS[event]).toBe(true); expect(PUSH_EVENT_LABELS[event]).toContain('星星老闆資格核准');
    mocks.setting.mockResolvedValue({ value: { agent_application_admin: true, agent_payment_proof_admin: true, deposit_approved: true, agent_subscription_approved: false } });
    expect((await getLinePushSettings())[event]).toBe(false); expect(await isLinePushEnabled(event)).toBe(false);
    mocks.setting.mockResolvedValue({ value: { agent_application_admin: false, agent_payment_proof_admin: false, deposit_approved: false } });
    expect(await isLinePushEnabled(event)).toBe(true);
  });
  it('malformed explicit customer override does not truthify', async () => {
    mocks.setting.mockResolvedValue({ value: { agent_subscription_approved: 'true' } }); expect(await isLinePushEnabled(event)).toBe(false);
  });
  it('real manager/customer settings page and template selector include independent item', () => {
    const settings = readFileSync(new URL('../client/src/pages/admin/AdminLineSettings.tsx', import.meta.url), 'utf8');
    const customerGroups = settings.slice(settings.indexOf('const PUSH_EVENT_GROUPS'), settings.indexOf('const ADMIN_PUSH_EVENT_GROUPS'));
    expect(customerGroups).toContain('agent_subscription_approved'); expect(settings).toContain('agent_subscription_approved: true'); expect(settings).toContain('星星老闆資格核准（客戶）');
    const templates = readFileSync(new URL('../client/src/pages/admin/AdminSettings.tsx', import.meta.url), 'utf8');
    expect(templates.slice(templates.indexOf('const LINE_PUSH_EVENT_LABELS'))).toContain('agent_subscription_approved: "星星老闆資格核准（客戶）"');
    const catalog = readFileSync(new URL('./routers/admin/content.ts', import.meta.url), 'utf8'); expect(catalog).toContain('Object.keys(DEFAULT_PUSH_SETTINGS)'); expect(catalog).toContain('body: "{{message}}"');
  });
  it('constructing default business store/dispatcher reads neither configuration nor database/provider', () => {
    const database = vi.fn(async () => null); mocks.setting.mockClear();
    createPostgresAgentSubscriptionStore(database); createDefaultScheduledLineNotificationDispatcher(database);
    expect(database).not.toHaveBeenCalled(); expect(mocks.setting).not.toHaveBeenCalled();
  });
});
